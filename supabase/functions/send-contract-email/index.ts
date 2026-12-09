// Supabase Edge Function: send-contract-email
// Dispatches the signed Educational Services Contract PDF to both Student and Admins

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const payload = await req.json();
    const {
      studentName,
      studentEmail,
      adminEmails = [],
      pdfBase64,
      pdfFileName = 'Contrato_Native_English.pdf',
      agreedAt,
    } = payload;

    if (!studentEmail) {
      return new Response(
        JSON.stringify({ error: 'Missing studentEmail in request payload' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!pdfBase64) {
      return new Response(
        JSON.stringify({ error: 'Missing pdfBase64 in request payload' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Clean base64 string if data URI prefix is present
    const cleanBase64 = pdfBase64.includes('base64,')
      ? pdfBase64.split('base64,')[1].trim()
      : pdfBase64.trim();

    const resendApiKey = Deno.env.get('RESEND_API_KEY') || Deno.env.get('RESEND_KEY');
    const senderEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'Native English <onboarding@resend.dev>';

    // Prepare recipients list for admin
    const cleanAdminEmails = Array.isArray(adminEmails)
      ? adminEmails.map((e: string) => String(e).trim()).filter((e: string) => e.includes('@'))
      : [];

    if (!resendApiKey) {
      console.warn('RESEND_API_KEY is not configured in Supabase Secrets.');
      return new Response(
        JSON.stringify({
          success: false,
          warning: 'RESEND_API_KEY secret is not set in Supabase. Contract signed and PDF generated, but email sending is pending configuration.',
          studentEmail,
          adminEmails: cleanAdminEmails,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const safeName = studentName || 'Aluno(a)';
    const safeDate = agreedAt || new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

    // HTML Email for the Student (in Portuguese)
    const studentHtml = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Contrato de Prestação de Serviços - Native English</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; color: #1e293b;">
  <div style="max-width: 600px; margin: 30px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); border: 1px solid #e2e8f0;">
    <div style="background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); padding: 32px 24px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 24px; letter-spacing: 1px; font-weight: 800;">NATIVE ENGLISH</h1>
      <p style="color: #bfdbfe; margin: 6px 0 0 0; font-size: 13px; font-weight: 500;">Contrato de Prestação de Serviços Educacionais</p>
    </div>

    <div style="padding: 32px 24px;">
      <p style="font-size: 16px; line-height: 1.6; margin-top: 0;">
        Olá, <strong>${safeName}</strong>!
      </p>

      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        Confirmamos com sucesso o recebimento e o registro da sua assinatura eletrônica aos <strong>Termos e Regras da Escola</strong>.
      </p>

      <div style="background-color: #f8fafc; border-left: 4px solid #2563eb; padding: 16px; border-radius: 6px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: 700; color: #1e3a8a;">
          📄 Detalhes do Aceite Digital:
        </p>
        <p style="margin: 0 0 4px 0; font-size: 13px; color: #475569;">
          <strong>Signatário:</strong> ${safeName}
        </p>
        <p style="margin: 0 0 4px 0; font-size: 13px; color: #475569;">
          <strong>E-mail:</strong> ${studentEmail}
        </p>
        <p style="margin: 0; font-size: 13px; color: #475569;">
          <strong>Data e Hora:</strong> ${safeDate}
        </p>
      </div>

      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        Em anexo a esta mensagem, você encontra a sua <strong>cópia completa em formato PDF</strong> contendo todas as 10 cláusulas e regulamentos contratuais, bem como o termo de validação de assinatura.
      </p>

      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        Recomendamos guardar este arquivo em seus registros. Seja muito bem-vindo(a) e estamos à disposição para apoiar você em toda a sua jornada de fluência!
      </p>

      <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; line-height: 1.5;">
        <p style="margin: 0;">
          Atenciosamente,<br>
          <strong>Equipe Native English</strong><br>
          <em>Ensino de Inglês e Conversação Personalizada</em>
        </p>
      </div>
    </div>
  </div>
</body>
</html>
    `;

    // HTML Email for the Admins (in Portuguese)
    const adminHtml = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Novo Contrato Assinado - Native English</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; color: #1e293b;">
  <div style="max-width: 600px; margin: 30px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); border: 1px solid #e2e8f0;">
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%); padding: 28px 24px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 22px; letter-spacing: 0.5px; font-weight: 800;">ADMINISTRAÇÃO NATIVE ENGLISH</h1>
      <p style="color: #93c5fd; margin: 6px 0 0 0; font-size: 13px;">Notificação de Novo Contrato Assinado</p>
    </div>

    <div style="padding: 28px 24px;">
      <p style="font-size: 15px; line-height: 1.6; margin-top: 0;">
        Olá, Administração!
      </p>

      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        O(a) aluno(a) <strong>${safeName}</strong> acaba de formalizar o aceite dos termos e assinar eletronicamente o Contrato de Prestação de Serviços Educacionais no portal.
      </p>

      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="padding: 6px 0; color: #64748b; width: 140px;"><strong>Nome Completo:</strong></td>
            <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${safeName}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;"><strong>E-mail do Aluno:</strong></td>
            <td style="padding: 6px 0; color: #0f172a;">${studentEmail}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;"><strong>Data/Hora do Aceite:</strong></td>
            <td style="padding: 6px 0; color: #0f172a;">${safeDate}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;"><strong>Status dos Termos:</strong></td>
            <td style="padding: 6px 0; color: #16a34a; font-weight: 700;">Concordado / Assinado ✅</td>
          </tr>
        </table>
      </div>

      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        A via oficial do contrato assinado em PDF está <strong>anexada a este e-mail</strong> para arquivamento e registro administrativo da instituição.
      </p>

      <div style="margin-top: 24px; font-size: 12px; color: #64748b;">
        Este e-mail foi gerado automaticamente pela plataforma Native English.
      </div>
    </div>
  </div>
</body>
</html>
    `;

    const emailPromises: Promise<any>[] = [];

    // 1. Send Email to Student
    emailPromises.push(
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: senderEmail,
          to: [studentEmail],
          subject: 'Contrato de Prestação de Serviços Educacionais - Native English',
          html: studentHtml,
          attachments: [
            {
              filename: pdfFileName,
              content: cleanBase64,
            },
          ],
        }),
      }).then(async (r) => ({
        recipient: 'student',
        ok: r.ok,
        status: r.status,
        data: await r.json().catch(() => null),
      }))
    );

    // 2. Send Email to Admins (if any)
    if (cleanAdminEmails.length > 0) {
      emailPromises.push(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: senderEmail,
            to: cleanAdminEmails,
            subject: `[Novo Contrato Assinado] Aluno(a): ${safeName}`,
            html: adminHtml,
            attachments: [
              {
                filename: pdfFileName,
                content: cleanBase64,
              },
            ],
          }),
        }).then(async (r) => ({
          recipient: 'admin',
          ok: r.ok,
          status: r.status,
          data: await r.json().catch(() => null),
        }))
      );
    }

    const results = await Promise.all(emailPromises);

    const studentResult = results.find((r) => r.recipient === 'student');
    const adminResult = results.find((r) => r.recipient === 'admin');

    return new Response(
      JSON.stringify({
        success: true,
        studentEmailSent: studentResult?.ok ?? false,
        adminEmailSent: adminResult?.ok ?? false,
        results,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('send-contract-email error:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Internal server error sending contract email' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
