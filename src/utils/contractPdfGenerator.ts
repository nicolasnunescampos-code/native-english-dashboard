import type { jsPDF as JsPdfType } from 'jspdf';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export interface ContractStudentData {
  fullName: string;
  email: string;
  cpf?: string | null;
  courseType?: string | null;
  classesPerWeek?: number | null;
  agreedAt?: string | Date | null;
}

export interface ContractPdfResult {
  doc: JsPdfType;
  blob: Blob;
  base64: string; // pure base64 without data: prefix
  dataUri: string;
  fileName: string;
}

export interface ContractClause {
  number: number;
  title: string;
  paragraphs: string[];
}

export const CONTRACT_CLAUSES_PT: ContractClause[] = [
  {
    number: 1,
    title: 'Do Cancelamento de Aulas',
    paragraphs: [
      'Se o(a) aluno(a) não puder comparecer a uma aula agendada, deverá comunicar com pelo menos 24 (vinte e quatro) horas de antecedência formal.',
      'Sem o devido aviso prévio de 24 horas, a aula será considerada ministrada e faturada integralmente, não havendo direito a reagendamento, reposição ou reembolso. Essa política visa garantir o respeito à agenda dos docentes e viabilizar a disponibilização do horário para outros estudantes.',
    ],
  },
  {
    number: 2,
    title: 'Do Compromisso de Horário e Feriados',
    paragraphs: [
      'A escola busca manter dias e horários fixos sempre que possível, com vistas à regularidade pedagógica e à adaptação à rotina do(a) aluno(a).',
      'Caso uma aula coincida com feriado oficial, o(a) aluno(a) poderá solicitar o reagendamento por mensagem na plataforma ou canal oficial de atendimento, remarcando-a para outro horário em comum acordo.',
    ],
  },
  {
    number: 3,
    title: 'Do Pagamento da Mensalidade',
    paragraphs: [
      'O pagamento da mensalidade dos serviços educacionais deverá ser efetuado impreterivelmente até o dia 10 (dez) do mês subsequente às aulas realizadas, ou na data de vencimento específica ajustada em seu plano.',
      'O atraso no pagamento poderá ensejar a suspensão temporária dos agendamentos de aulas até a regularização financeira.',
    ],
  },
  {
    number: 4,
    title: 'Do Recesso de Fim de Ano (Dezembro/Janeiro)',
    paragraphs: [
      'No período compreendido entre os dias 23 de dezembro e 02 de janeiro, a escola estará em recesso de final de ano por 5 (cinco) dias úteis.',
      'As aulas regulares que coincidirem com este período de recesso poderão ser repostas durante o mês de janeiro, sem cobrança de taxa ou custo adicional ao contratante.',
    ],
  },
  {
    number: 5,
    title: 'Da Frequência e Programação de Aulas',
    paragraphs: [
      'A escola agendará o dia e o horário das aulas com base nas preferências informadas pelo(a) aluno(a) no ato da matrícula e disponibilidade de grade.',
      'A programação das aulas da semana subsequente será publicada na plataforma do aluno toda sexta-feira à noite. É de inteira responsabilidade do(a) aluno(a) acessar o portal e verificar seus horários.',
      'Caso o horário agendado seja incompatível, o(a) aluno(a) deverá contatar a escola de imediato para verificação de ajustes e remanejamentos, observada a disponibilidade de vagas.',
    ],
  },
  {
    number: 6,
    title: 'Da Confirmação Semanal de Horário',
    paragraphs: [
      'A escola publicará a grade definitiva da semana seguinte no painel do aluno até as 20h00 de toda sexta-feira.',
      'O contratante compromete-se a acompanhar seu painel periodicamente a fim de manter-se atualizado quanto a eventuais comunicados e confirmações da coordenação.',
    ],
  },
  {
    number: 7,
    title: 'Da Estrutura Pedagógica das Aulas',
    paragraphs: [
      'Embora grande parte das aulas ocorra em formato individual (particular), a escola não garante o formato estritamente individual em caráter exclusivo. Ocasionalmente, o(a) aluno(a) poderá ter aula compartilhada com mais 1 (um) estudante do mesmo nível linguístico.',
      'Esta formatação pedagógica preserva a interação direta com o professor e proporciona ambiente colaborativo rico em conversação, debate e desenvolvimento mútuo de fluência.',
    ],
  },
  {
    number: 8,
    title: 'Da Tolerância de Entrada (10 Minutos)',
    paragraphs: [
      'O(a) aluno(a) dispõe de uma tolerância máxima de 10 (dez) minutos após o horário previsto para ingresso na sala virtual.',
      'Decorrido o prazo de 10 minutos sem a presença do aluno, a aula será dada por encerrada e considerada como ministrada, sem direito a reposição, crédito ou restituição de valores. Recomenda-se pontualidade para o pleno aproveitamento da aula.',
    ],
  },
  {
    number: 9,
    title: 'Da Política de Reposição de Aulas',
    paragraphs: [
      'Aulas canceladas tempestivamente (com no mínimo 24 horas de antecedência) poderão ser repostas como aulas extras nas semanas subsequentes, sujeitas à disponibilidade mútua de horário entre aluno e corpo docente.',
      'As reposições não alteram a grade regular e somente poderão ser usufruídas enquanto o(a) contratante mantiver matrícula ativa. Em caso de rescisão ou cancelamento do curso, eventuais aulas de reposição pendentes expirarão de pleno direito.',
    ],
  },
  {
    number: 10,
    title: 'Da Rescisão e Cancelamento Antecipado',
    paragraphs: [
      'O(a) aluno(a) poderá solicitar o cancelamento e encerramento do contrato a qualquer momento após cumprir o período mínimo de 6 (seis) meses de aulas, sem aplicação de qualquer multa rescisória.',
      'Em caso de rescisão antes do cumprimento do prazo mínimo de 6 (seis) meses, não haverá devolução dos valores já quitados, sendo devida multa rescisória compensatória equivalente a 25% (vinte e cinco por cento) do valor das mensalidades remanescentes para completar o período mínimo contratual de seis meses.',
    ],
  },
];

/**
 * Generates a verification hash based on the student's info and timestamp.
 */
function generateVerificationCode(name: string, email: string, dateStr: string): string {
  const seed = `${name.trim().toLowerCase()}_${email.trim().toLowerCase()}_${dateStr}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const hex = Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
  return `NE-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/**
 * Ultra-robust loader for jsPDF that handles all Vite dev-server cache / 504 scenarios:
 * 1. Checks if window.jspdf is already available.
 * 2. Attempts direct ES module import from 'jspdf/dist/jspdf.es.min.js' (bypasses Vite optimizeDeps).
 * 3. Injects /login/jspdf.umd.min.js as a static script tag fallback.
 * 4. Falls back to standard import('jspdf').
 */
async function loadJsPdf(): Promise<any> {
  // 1. If already on window, use it
  if (typeof window !== 'undefined' && (window as any).jspdf) {
    const w = (window as any).jspdf;
    return w.jsPDF || w.default || w;
  }

  // 2. Try direct ES module import from dist
  try {
    const mod = await import('jspdf/dist/jspdf.es.min.js');
    const ctor = (mod as any).jsPDF || (mod as any).default || mod;
    if (ctor) return ctor;
  } catch (err) {
    console.warn('Direct ES module import of jspdf failed, falling back to script loader:', err);
  }

  // 3. Fallback: Dynamically inject the pre-bundled UMD script from public/
  if (typeof document !== 'undefined') {
    try {
      await new Promise<void>((resolve, reject) => {
        const existing = document.querySelector('script[src*="jspdf.umd.min.js"]');
        if (existing) {
          if ((window as any).jspdf) return resolve();
          existing.addEventListener('load', () => resolve());
          existing.addEventListener('error', () => reject(new Error('Failed to load jspdf script')));
          return;
        }

        const script = document.createElement('script');
        const basePath = (import.meta as any).env?.BASE_URL || '/login/';
        const cleanBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
        script.src = `${cleanBase}jspdf.umd.min.js`;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load jspdf script from ' + script.src));
        document.head.appendChild(script);
      });

      if (typeof window !== 'undefined' && (window as any).jspdf) {
        const w = (window as any).jspdf;
        return w.jsPDF || w.default || w;
      }
    } catch (scriptErr) {
      console.warn('Script tag injection of jspdf failed:', scriptErr);
    }
  }

  // 4. Try default package import as last resort
  const fallbackMod = await import('jspdf');
  return (fallbackMod as any).jsPDF || (fallbackMod as any).default || fallbackMod;
}

/**
 * Creates a formatted, legally compliant Educational Services Contract PDF in Portuguese.
 * Uses loadJsPdf to ensure fault-tolerant loading across all environments.
 */
export async function generateContractPdf(data: ContractStudentData): Promise<ContractPdfResult> {
  const JsPdfClass = await loadJsPdf();

  const doc = new JsPdfClass({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  const bottomMargin = 22;

  let currentY = margin;

  // Format date in Portuguese
  const agreementDate = data.agreedAt ? new Date(data.agreedAt) : new Date();
  const formattedDateTime = format(agreementDate, "dd/MM/yyyy 'às' HH:mm:ss", { locale: ptBR });
  const verificationCode = generateVerificationCode(data.fullName, data.email, agreementDate.toISOString());

  function checkPageBreak(neededHeight: number): boolean {
    if (currentY + neededHeight > pageHeight - bottomMargin) {
      doc.addPage();
      currentY = margin + 4;
      return true;
    }
    return false;
  }

  // ==========================================
  // PAGE 1: HEADER & TITLE
  // ==========================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 58, 138); // Navy
  doc.text('NATIVE ENGLISH', pageWidth / 2, currentY, { align: 'center' });
  currentY += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139); // Muted
  doc.text('CURSOS DE IDIOMAS & CONVERSAÇÃO • ENSINO PERSONALIZADO', pageWidth / 2, currentY, { align: 'center' });
  currentY += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(37, 99, 235); // Royal Blue
  doc.text('CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS E REGULAMENTO INTERNO', pageWidth / 2, currentY, { align: 'center' });
  currentY += 5;

  // Decorative dual line
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.6);
  doc.line(margin, currentY, pageWidth - margin, currentY);
  currentY += 6;

  // ==========================================
  // BOX: IDENTIFICAÇÃO DAS PARTES
  // ==========================================
  const boxX = margin;
  const boxY = currentY;
  const boxHeight = 40;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.roundedRect(boxX, boxY, contentWidth, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 58, 138);
  doc.text('QUALIFICAÇÃO DAS PARTES CONTRATANTES', boxX + 4, boxY + 6);

  // Left column: CONTRATADA
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('CONTRATADA (Escola):', boxX + 4, boxY + 13);
  doc.setFont('helvetica', 'normal');
  doc.text('Native English Ensino de Idiomas Ltda.', boxX + 4, boxY + 18);
  doc.text('Plataforma Digital de Aulas Online', boxX + 4, boxY + 23);
  doc.text('Coordenação Pedagógica e Administrativa', boxX + 4, boxY + 28);

  // Right column: CONTRATANTE
  const colRightX = boxX + contentWidth / 2 + 2;
  doc.setFont('helvetica', 'bold');
  doc.text('CONTRATANTE (Aluno(a)):', colRightX, boxY + 13);
  doc.setFont('helvetica', 'normal');
  const cleanName = data.fullName.trim() || 'Aluno(a)';
  doc.text(`Nome: ${cleanName}`, colRightX, boxY + 18);
  doc.text(`E-mail: ${data.email}`, colRightX, boxY + 23);
  const cpfDisplay = data.cpf && data.cpf.trim() !== '' ? data.cpf : 'Conforme cadastro digital';
  const courseDisplay = data.courseType || 'Native English Regular';
  const freqDisplay = `${data.classesPerWeek || 1} aula(s)/sem.`;
  doc.text(`CPF: ${cpfDisplay} | Frequência: ${freqDisplay}`, colRightX, boxY + 28);
  doc.text(`Curso: ${courseDisplay}`, colRightX, boxY + 33);

  currentY += boxHeight + 7;

  // ==========================================
  // PREÂMBULO
  // ==========================================
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const preamble =
    'Pelo presente instrumento particular de prestação de serviços educacionais, as partes acima devidamente qualificadas têm entre si, justo e acordado, o cumprimento integral e recíproco das normas regulamentares, diretrizes acadêmicas e cláusulas a seguir expressas:';
  const preambleLines = doc.splitTextToSize(preamble, contentWidth);
  doc.text(preambleLines, margin, currentY);
  currentY += preambleLines.length * 4.2 + 5;

  // ==========================================
  // CLÁUSULAS CONTRATUAIS
  // ==========================================
  for (const clause of CONTRACT_CLAUSES_PT) {
    checkPageBreak(22);

    // Clause Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138); // Navy
    doc.text(`Cláusula ${clause.number}ª – ${clause.title}`, margin, currentY);
    currentY += 4.5;

    // Clause Paragraphs
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(31, 41, 55);

    for (const p of clause.paragraphs) {
      const pLines = doc.splitTextToSize(p, contentWidth - 4);
      checkPageBreak(pLines.length * 3.8 + 3);
      doc.text(pLines, margin + 4, currentY);
      currentY += pLines.length * 3.8 + 2.5;
    }

    currentY += 2;
  }

  // ==========================================
  // TERMO DE ACEITE E ASSINATURA ELETRÔNICA
  // ==========================================
  checkPageBreak(65);

  currentY += 4;
  const sigBoxY = currentY;
  const sigBoxHeight = 56;

  doc.setFillColor(240, 253, 244); // Soft Emerald/Green tint
  doc.setDrawColor(34, 197, 94); // Emerald border
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, sigBoxY, contentWidth, sigBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(21, 128, 61); // Dark green
  doc.text('TERMO DE ACEITE E ASSINATURA ELETRÔNICA', margin + 5, sigBoxY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(31, 41, 55);
  const sigDeclaration =
    'Declaro para os devidos fins legais que li, compreendi e concordo integralmente com todas as cláusulas e condições deste Contrato de Prestação de Serviços Educacionais e Regulamento da Native English. A digitação do meu nome completo abaixo formaliza a minha expressa assinatura eletrônica e aceite irrevogável.';
  const sigLines = doc.splitTextToSize(sigDeclaration, contentWidth - 10);
  doc.text(sigLines, margin + 5, sigBoxY + 12);

  const sigDividerY = sigBoxY + 12 + sigLines.length * 3.6 + 3;
  doc.setDrawColor(187, 247, 208);
  doc.setLineWidth(0.3);
  doc.line(margin + 5, sigDividerY, pageWidth - margin - 5, sigDividerY);

  // Student Signature Details (Left Column)
  const sigDetailsY = sigDividerY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Assinado por: ${cleanName}`, margin + 5, sigDetailsY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`E-mail autenticado: ${data.email}`, margin + 5, sigDetailsY + 4.5);
  doc.text(`Data e hora do aceite: ${formattedDateTime} (Horário de Brasília)`, margin + 5, sigDetailsY + 9);
  doc.text(`Código de Verificação: ${verificationCode}`, margin + 5, sigDetailsY + 13.5);

  // School Signature Details (Right Column)
  const schoolSigX = margin + contentWidth / 2 + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Native English Cursos de Idiomas', schoolSigX, sigDetailsY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Direção Administrativa & Pedagógica', schoolSigX, sigDetailsY + 4.5);
  doc.text('Status: Matrícula e Contrato Homologados', schoolSigX, sigDetailsY + 9);
  doc.text('Emissão: Portal Digital Native English', schoolSigX, sigDetailsY + 13.5);

  currentY = sigBoxY + sigBoxHeight + 6;

  // ==========================================
  // FOOTERS ON ALL PAGES
  // ==========================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);

    const footerLeft = `Native English • Contrato de Prestação de Serviços Educacionais • Autenticação: ${verificationCode}`;
    doc.text(footerLeft, margin, pageHeight - 7.5);

    const footerRight = `Página ${i} de ${totalPages}`;
    doc.text(footerRight, pageWidth - margin, pageHeight - 7.5, { align: 'right' });
  }

  // Create clean safe file name
  const sanitizedName = cleanName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 40);

  const fileName = `Contrato_Native_English_${sanitizedName}.pdf`;
  const blob = doc.output('blob');
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';

  return {
    doc,
    blob,
    base64,
    dataUri,
    fileName,
  };
}

/**
 * Convenience helper to download the contract PDF in the browser.
 */
export async function downloadContractPdf(data: ContractStudentData): Promise<string> {
  const result = await generateContractPdf(data);
  result.doc.save(result.fileName);
  return result.fileName;
}
