import { supabase } from '@/lib/supabase';
import type {
  ContractPdfResult,
  ContractStudentData,
} from '@/utils/contractPdfGenerator';

export interface SignContractPayload {
  studentName: string;
  studentEmail: string;
  cpf?: string | null;
  courseType?: string | null;
  classesPerWeek?: number | null;
}

export interface SignContractResult {
  success: boolean;
  emailSent: boolean;
  emailWarning?: string;
  pdfResult: ContractPdfResult;
}

const STORAGE_PREFIX = 'native_english_contract_';

/**
 * Validates whether the typed string qualifies as a full legal name.
 * Requires at least 2 distinct words with at least 2 characters each.
 */
export function isValidFullName(name: string): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  const words = trimmed.split(/\s+/).filter((w) => w.length >= 2);
  return words.length >= 2 && trimmed.length >= 5;
}

/**
 * Retrieves the cached contract agreement info for a student if previously agreed.
 */
export function getLocalContractAgreement(email: string): {
  fullName: string;
  email: string;
  agreedAt: string;
} | null {
  if (!email || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${email.toLowerCase()}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Saves contract agreement info in localStorage for instant access.
 */
export function saveLocalContractAgreement(email: string, fullName: string, agreedAt: string) {
  if (!email || typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${email.toLowerCase()}`,
      JSON.stringify({
        fullName,
        email: email.toLowerCase(),
        agreedAt,
      })
    );
  } catch (err) {
    console.warn('Could not save contract to localStorage:', err);
  }
}

/**
 * Core function that handles:
 * 1. Validating the student's full name.
 * 2. Generating the official Portuguese Contract PDF.
 * 3. Updating the student's `rules_agreed` (and metadata) in Supabase.
 * 4. Notifying administrators via the in-app `messages` table.
 * 5. Sending the PDF copy via email to both student and admin(s).
 * 6. Automatically triggering the browser download of the contract.
 */
export async function signAndAcceptContract(
  payload: SignContractPayload
): Promise<SignContractResult> {
  const { studentName, studentEmail, cpf, courseType, classesPerWeek } = payload;

  if (!isValidFullName(studentName)) {
    throw new Error('Por favor, digite seu nome completo (ao menos nome e sobrenome).');
  }

  if (!studentEmail) {
    throw new Error('E-mail do aluno não identificado.');
  }

  const nowIso = new Date().toISOString();

  // 1. Generate the official Portuguese PDF
  const studentData: ContractStudentData = {
    fullName: studentName.trim(),
    email: studentEmail.trim().toLowerCase(),
    cpf: cpf || null,
    courseType: courseType || 'Native English Regular',
    classesPerWeek: classesPerWeek || 1,
    agreedAt: nowIso,
  };

  const { generateContractPdf } = await import('@/utils/contractPdfGenerator');
  const pdfResult = await generateContractPdf(studentData);

  // 2. Fetch admin emails from 'admins' table
  let adminEmails: string[] = [];
  try {
    const { data: admins } = await supabase.from('admins').select('id, name, email');
    if (admins && admins.length > 0) {
      adminEmails = admins
        .map((a) => a.email)
        .filter((e) => typeof e === 'string' && e.includes('@'));
    }
  } catch (err) {
    console.warn('Could not query admins table:', err);
  }

  if (adminEmails.length === 0) {
    // Default fallback admin email if none retrieved
    adminEmails = ['nicolasnunescampos@gmail.com'];
  }

  // 3. Update student record in Supabase
  try {
    const { error: fullUpdateErr } = await supabase
      .from('students')
      .update({
        rules_agreed: true,
        rules_signed_name: studentName.trim(),
        rules_agreed_at: nowIso,
      })
      .ilike('email', studentEmail);

    if (fullUpdateErr) {
      // If rules_signed_name column does not exist yet in DB, fallback to updating rules_agreed only
      console.warn('Falling back to rules_agreed update only:', fullUpdateErr.message);
      const { error: fallbackErr } = await supabase
        .from('students')
        .update({ rules_agreed: true })
        .ilike('email', studentEmail);

      if (fallbackErr) throw fallbackErr;
    }
  } catch (dbErr: any) {
    console.error('Failed to update student rules in database:', dbErr);
    throw new Error(`Falha ao registrar consentimento no banco de dados: ${dbErr?.message || 'Erro desconhecido'}`);
  }

  // 4. Save local cache for fast offline / reload display
  saveLocalContractAgreement(studentEmail, studentName.trim(), nowIso);

  // 5. Send notification to administrators via the internal messages table
  try {
    const { data: admins } = await supabase.from('admins').select('id');
    const { data: authUser } = await supabase.auth.getUser();
    const senderId = authUser?.user?.id;

    if (admins && admins.length > 0 && senderId) {
      const formattedDate = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const msgContent = `📄 [Contrato Assinado]: O(a) aluno(a) "${studentName.trim()}" (${studentEmail}) formalizou o aceite das regras da escola e assinou o Contrato de Prestação de Serviços em ${formattedDate}. O arquivo PDF oficial foi gerado e registrado no sistema.`;

      const adminMessages = admins.map((admin) => ({
        sender_id: senderId,
        receiver_id: admin.id,
        content: msgContent,
        is_read: false,
      }));

      await supabase.from('messages').insert(adminMessages);
    }
  } catch (msgErr) {
    console.warn('Could not insert in-app admin alert message:', msgErr);
  }

  // 6. Email Dispatch
  let emailSent = false;
  let emailWarning: string | undefined;

  try {
    // Attempt dispatch via Supabase Edge Function
    const edgeFunctionResponse = await supabase.functions.invoke('send-contract-email', {
      body: {
        studentName: studentName.trim(),
        studentEmail: studentEmail.trim().toLowerCase(),
        adminEmails,
        pdfBase64: pdfResult.base64,
        pdfFileName: pdfResult.fileName,
        agreedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
      },
    });

    if (edgeFunctionResponse.data?.success) {
      emailSent = true;
    } else if (edgeFunctionResponse.data?.warning) {
      emailWarning = edgeFunctionResponse.data.warning;
    } else if (edgeFunctionResponse.error) {
      console.warn('Edge function returned error:', edgeFunctionResponse.error);
      emailWarning = edgeFunctionResponse.error.message;
    }
  } catch (edgeErr: any) {
    console.warn('Could not invoke send-contract-email edge function:', edgeErr);
    emailWarning = edgeErr?.message;
  }

  // Fallback: If edge function wasn't available, check if client has VITE_RESEND_API_KEY
  if (!emailSent) {
    const clientResendKey = (import.meta as any).env?.VITE_RESEND_API_KEY;
    if (clientResendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${clientResendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Native English <onboarding@resend.dev>',
            to: [studentEmail],
            bcc: adminEmails,
            subject: `Contrato de Prestação de Serviços Educacionais - Native English - ${studentName}`,
            html: `
              <p>Olá, <strong>${studentName}</strong>!</p>
              <p>Confirmamos o aceite dos termos e a assinatura do seu Contrato de Prestação de Serviços Educacionais da Native English.</p>
              <p>Em anexo você encontra a sua cópia oficial em PDF.</p>
              <p>Atenciosamente,<br>Equipe Native English</p>
            `,
            attachments: [
              {
                filename: pdfResult.fileName,
                content: pdfResult.base64,
              },
            ],
          }),
        });

        if (res.ok) {
          emailSent = true;
          emailWarning = undefined;
        }
      } catch (clientEmailErr: any) {
        console.warn('Client direct Resend attempt failed:', clientEmailErr);
      }
    }
  }

  // 7. Auto-download the PDF to student's device immediately
  try {
    pdfResult.doc.save(pdfResult.fileName);
  } catch (downloadErr) {
    console.warn('Could not auto-trigger browser download:', downloadErr);
  }

  return {
    success: true,
    emailSent,
    emailWarning,
    pdfResult,
  };
}
