import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, Rule } from '@/lib/supabase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  Languages,
  FileSignature,
  Download,
  CheckCircle2,
  AlertCircle,
  FileText,
  Mail,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { getPortugueseRuleTitle, getPortugueseRuleContent } from '@/data/rulesTranslations';
import {
  signAndAcceptContract,
  isValidFullName,
  getLocalContractAgreement,
} from '@/services/contractService';
import type { ContractStudentData } from '@/utils/contractPdfGenerator';

const StudentRules: React.FC = () => {
  const { user, rulesAgreed, updateRulesAgreed } = useAuth();
  const [isUpdating, setIsUpdating] = useState(false);
  const [language, setLanguage] = useState<'en' | 'pt'>('en');

  // Signature Form State
  const [fullName, setFullName] = useState('');
  const [hasConfirmedCheckbox, setHasConfirmedCheckbox] = useState(false);
  const [isDownloadingExisting, setIsDownloadingExisting] = useState(false);

  const isPt = language === 'pt';

  // 1. Fetch Rules
  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['dashboard_rules', 'student'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('dashboard_rules')
        .select('*')
        .eq('role', 'student')
        .order('order_index', { ascending: true });

      if (error) throw error;
      return data as Rule[];
    },
  });

  // 2. Fetch Student Profile (for CPF, course_type, classes_per_week, etc.)
  const { data: studentProfile } = useQuery({
    queryKey: ['student_profile_contract', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .ilike('email', user.email)
        .maybeSingle();

      if (error) {
        console.warn('Could not fetch student record:', error);
        return null;
      }
      return data;
    },
    enabled: !!user?.email,
  });

  // Auto-fill full name from student record if empty
  useEffect(() => {
    if (studentProfile?.student_name && !fullName) {
      setFullName(studentProfile.student_name);
    }
  }, [studentProfile?.student_name, fullName]);

  // Retrieve cached local agreement info if present
  const localAgreement = user?.email ? getLocalContractAgreement(user.email) : null;
  const signedName =
    (studentProfile as any)?.rules_signed_name ||
    localAgreement?.fullName ||
    studentProfile?.student_name ||
    '';
  const signedAt =
    (studentProfile as any)?.rules_agreed_at ||
    localAgreement?.agreedAt ||
    null;

  // Validation
  const isNameValid = isValidFullName(fullName);
  const canSign = isNameValid && hasConfirmedCheckbox && !isUpdating;

  // Handle Terms Acceptance & Contract Signing
  const handleSignContract = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user?.email) return;

    if (!isNameValid) {
      toast.error(
        isPt
          ? 'Por favor, digite seu nome e sobrenome completos para assinar o contrato.'
          : 'Please type your full first and last name to sign the contract.'
      );
      return;
    }

    if (!hasConfirmedCheckbox) {
      toast.error(
        isPt
          ? 'Por favor, marque a caixa confirmando que leu e concorda com todas as regras.'
          : 'Please check the box confirming you read and agree to all rules.'
      );
      return;
    }

    try {
      setIsUpdating(true);

      const result = await signAndAcceptContract({
        studentName: fullName.trim(),
        studentEmail: user.email,
        cpf: studentProfile?.cpf || null,
        courseType: studentProfile?.course_type || null,
        classesPerWeek: studentProfile?.classes_per_week || null,
      });

      // Update auth context state so sidebar warnings vanish immediately
      updateRulesAgreed(true);

      if (result.emailSent) {
        toast.success(
          isPt
            ? 'Contrato assinado com sucesso! O PDF foi baixado e enviado por e-mail para você e para a administração.'
            : 'Contract signed successfully! The PDF was downloaded and emailed to both you and the admin.'
        );
      } else {
        toast.success(
          isPt
            ? 'Contrato assinado com sucesso! O PDF oficial em português foi baixado no seu dispositivo.'
            : 'Contract signed successfully! The official Portuguese PDF contract was downloaded to your device.'
        );
      }
    } catch (error: any) {
      console.error('Error signing contract:', error);
      toast.error(
        error?.message ||
          (isPt
            ? 'Falha ao processar assinatura do contrato. Por favor, tente novamente.'
            : 'Failed to process contract signing. Please try again.')
      );
    } finally {
      setIsUpdating(false);
    }
  };

  // Handle on-demand download of signed contract PDF (always in Portuguese)
  const handleDownloadSignedPdf = async () => {
    if (!user?.email) return;
    try {
      setIsDownloadingExisting(true);
      const { downloadContractPdf } = await import('@/utils/contractPdfGenerator');
      const studentData: ContractStudentData = {
        fullName: signedName || fullName || 'Aluno(a)',
        email: user.email,
        cpf: studentProfile?.cpf || null,
        courseType: studentProfile?.course_type || null,
        classesPerWeek: studentProfile?.classes_per_week || null,
        agreedAt: signedAt || new Date().toISOString(),
      };
      await downloadContractPdf(studentData);
      toast.success(
        isPt
          ? 'Download do contrato em PDF iniciado!'
          : 'Contract PDF download started!'
      );
    } catch (err) {
      console.error('Error generating PDF download:', err);
      toast.error(isPt ? 'Erro ao gerar PDF do contrato.' : 'Error generating contract PDF.');
    } finally {
      setIsDownloadingExisting(false);
    }
  };

  // Preview contract PDF before signing
  const handlePreviewPdf = async () => {
    if (!user?.email) return;
    try {
      const { downloadContractPdf } = await import('@/utils/contractPdfGenerator');
      const studentData: ContractStudentData = {
        fullName: fullName.trim() || studentProfile?.student_name || 'Nome do Aluno',
        email: user.email,
        cpf: studentProfile?.cpf || null,
        courseType: studentProfile?.course_type || null,
        classesPerWeek: studentProfile?.classes_per_week || null,
        agreedAt: new Date().toISOString(),
      };
      await downloadContractPdf(studentData);
      toast.info(
        isPt
          ? 'Visualização do contrato em PDF em português baixada.'
          : 'Preview of contract PDF in Portuguese downloaded.'
      );
    } catch (err) {
      console.error('Error previewing PDF:', err);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-4xl mx-auto pb-12">
      {/* Header with Title and Language Toggle Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold flex items-center gap-2 text-foreground">
            {isPt ? '📋 Regras da Escola & Contrato' : '📋 Class Rules & Contract'}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {isPt
              ? 'Diretrizes oficiais, políticas de cancelamento e compromisso de aulas'
              : 'Official guidelines, cancellation policies, and class commitments'}
          </p>
        </div>

        {/* Language Toggle: English (Default) / Português */}
        <div className="inline-flex items-center gap-1 p-1 bg-muted/80 rounded-xl border border-border/60 self-start sm:self-auto shadow-xs">
          <div className="flex items-center gap-1 pl-2 pr-1 text-muted-foreground hidden xs:flex">
            <Languages className="w-3.5 h-3.5" />
          </div>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            aria-pressed={language === 'en'}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
              language === 'en'
                ? 'bg-background text-foreground shadow-xs border border-border/50'
                : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
            }`}
          >
            <span role="img" aria-label="English">🇺🇸</span>
            <span>English</span>
          </button>
          <button
            type="button"
            onClick={() => setLanguage('pt')}
            aria-pressed={language === 'pt'}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
              language === 'pt'
                ? 'bg-background text-foreground shadow-xs border border-border/50'
                : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
            }`}
          >
            <span role="img" aria-label="Português">🇧🇷</span>
            <span>Português</span>
          </button>
        </div>
      </div>

      {/* STATE A: Pending Acceptance -> Interactive Contract Signature Box */}
      {rulesAgreed === false && rules.length > 0 && !isLoading && (
        <Card className="border-2 border-blue-500/30 bg-gradient-to-br from-blue-50/70 via-background to-indigo-50/40 dark:from-blue-950/20 dark:via-background dark:to-indigo-950/20 shadow-md">
          <CardHeader className="pb-3 border-b border-blue-100 dark:border-blue-900/30">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-blue-600 text-white">
                  <FileSignature className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                    {isPt
                      ? 'Assinatura do Contrato de Prestação de Serviços'
                      : 'Educational Services Contract Signature'}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {isPt
                      ? 'Ao aceitar os termos, um contrato oficial em PDF em português será gerado e enviado por e-mail para você e para a administração.'
                      : 'When accepting the terms, an official contract PDF in Portuguese will be generated and emailed to both you and the admin.'}
                  </p>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-5">
            {/* Explanatory Callout */}
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-blue-100/60 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/40 text-xs sm:text-sm text-foreground/90">
              <Mail className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold text-blue-950 dark:text-blue-200">
                  {isPt
                    ? 'Recebimento de Cópia em PDF no E-mail:'
                    : 'PDF Copy Delivery via Email:'}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {isPt
                    ? `Após digitar seu nome completo e assinar, uma via oficial em PDF será encaminhada para o seu e-mail (${user?.email}) e para a administração da Native English, ficando também disponível para download imediato.`
                    : `After typing your full name and signing, an official Portuguese PDF contract will be delivered to your email (${user?.email}) and to Native English administration, as well as downloaded directly.`}
                </p>
              </div>
            </div>

            {/* Signature Form */}
            <form onSubmit={handleSignContract} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="full-name" className="text-sm font-bold flex items-center justify-between">
                  <span>
                    {isPt
                      ? 'Nome Completo do(a) Aluno(a) (Assinatura Eletrônica)'
                      : "Student's Full Legal Name (Electronic Signature)"}
                    <span className="text-red-500 ml-1">*</span>
                  </span>
                  {fullName && (
                    <span
                      className={`text-[11px] font-medium ${
                        isNameValid ? 'text-green-600' : 'text-amber-600'
                      }`}
                    >
                      {isNameValid
                        ? isPt
                          ? '✓ Nome válido'
                          : '✓ Valid name'
                        : isPt
                        ? 'Digite ao menos nome e sobrenome'
                        : 'Enter first and last name'}
                    </span>
                  )}
                </Label>

                <Input
                  id="full-name"
                  type="text"
                  placeholder={
                    isPt
                      ? 'Ex: João Carlos da Silva'
                      : 'e.g. John Carlos Smith'
                  }
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={isUpdating}
                  className="bg-background border-border/80 text-base h-11"
                  autoComplete="name"
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  {isPt
                    ? 'Seu nome completo digitado constará no contrato oficial em PDF como signatário legal.'
                    : 'Your typed full name will be printed on the official contract PDF as legal signatory.'}
                </p>
              </div>

              {/* Checkbox Confirmation */}
              <div className="flex items-start space-x-3 pt-2">
                <Checkbox
                  id="agree-checkbox"
                  checked={hasConfirmedCheckbox}
                  onCheckedChange={(checked) => setHasConfirmedCheckbox(checked === true)}
                  disabled={isUpdating}
                  className="mt-1"
                />
                <div className="space-y-1">
                  <label
                    htmlFor="agree-checkbox"
                    className="text-sm font-semibold leading-snug text-foreground cursor-pointer"
                  >
                    {isPt
                      ? 'Li, compreendi e concordo integralmente com todas as 10 regras da escola e cláusulas do Contrato de Prestação de Serviços Educacionais.'
                      : 'I have read, understood, and agree to all 10 school rules and clauses of the Educational Services Contract.'}
                  </label>
                  <p className="text-xs text-muted-foreground">
                    {isPt
                      ? 'Declaro estar ciente das políticas de cancelamento com 24h, reposições e prazos contratuais.'
                      : 'I acknowledge the 24-hour cancellation policy, recuperation rules, and contractual terms.'}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={!canSign}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 shadow-sm gap-2"
                >
                  {isUpdating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isPt ? 'Gerando PDF e Registrando Aceite...' : 'Generating PDF & Signing...'}</span>
                    </>
                  ) : (
                    <>
                      <FileSignature className="w-4 h-4" />
                      <span>
                        {isPt
                          ? 'Aceitar Termos e Assinar Contrato (PDF)'
                          : 'Accept Terms & Sign Contract (PDF)'}
                      </span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePreviewPdf}
                  disabled={isUpdating}
                  className="gap-2 text-xs sm:text-sm h-11"
                >
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span>{isPt ? 'Visualizar Modelo (PDF)' : 'Preview Contract (PDF)'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* STATE B: Already Agreed / Signed -> Success & Re-download Box */}
      {rulesAgreed === true && (
        <Card className="border border-green-200 bg-gradient-to-br from-green-50/70 via-background to-emerald-50/40 dark:from-green-950/20 dark:via-background dark:to-emerald-950/20 shadow-xs">
          <CardContent className="pt-6 pb-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-foreground">
                      {isPt
                        ? 'Contrato Assinado e Regras Aceitas'
                        : 'Contract Signed & Rules Accepted'}
                    </h3>
                    <span className="text-xs bg-green-100 dark:bg-green-900/60 text-green-800 dark:text-green-300 font-semibold px-2 py-0.5 rounded-full">
                      {isPt ? 'Homologado ✅' : 'Approved ✅'}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-muted-foreground">
                    {isPt
                      ? `Assinado eletronicamente por ${signedName || user?.email}. Uma via em PDF foi enviada por e-mail para você e para a escola.`
                      : `Electronically signed by ${signedName || user?.email}. A PDF copy was sent to your email and school administration.`}
                  </p>

                  {signedAt && (
                    <p className="text-[11px] text-muted-foreground">
                      {isPt ? 'Data de registro: ' : 'Registered date: '}
                      {new Date(signedAt).toLocaleString(isPt ? 'pt-BR' : 'en-US', {
                        timeZone: 'America/Sao_Paulo',
                      })}
                    </p>
                  )}
                </div>
              </div>

              {/* Button to download the signed contract PDF anytime */}
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadSignedPdf}
                disabled={isDownloadingExisting}
                className="gap-2 shrink-0 border-green-300 hover:bg-green-50 dark:border-green-800 dark:hover:bg-green-950/30 text-green-900 dark:text-green-100 font-semibold self-stretch sm:self-auto"
              >
                {isDownloadingExisting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isPt ? 'Baixando...' : 'Downloading...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>{isPt ? 'Baixar Contrato (PDF)' : 'Download Contract (PDF)'}</span>
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rules Content Card */}
      <Card className="shadow-xs border-border/70">
        <CardHeader className="pb-4 border-b">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg font-bold">
              {isPt ? 'Diretrizes Gerais & Cláusulas' : 'General Guidelines & Clauses'}
            </CardTitle>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-muted text-muted-foreground">
              {rules.length} {isPt ? 'regras' : 'rules'}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          {isLoading ? (
            <div className="text-muted-foreground text-center py-8">
              {isPt ? 'Carregando regras...' : 'Loading rules...'}
            </div>
          ) : rules.length === 0 ? (
            <div className="text-muted-foreground text-center py-8">
              {isPt ? 'Nenhuma regra encontrada.' : 'No rules found.'}
            </div>
          ) : (
            rules.map((rule, index) => {
              const displayTitle = isPt ? getPortugueseRuleTitle(rule) : rule.title;
              const displayContent = isPt ? getPortugueseRuleContent(rule) : rule.content;

              return (
                <div
                  key={rule.id}
                  className="pt-4 first:pt-0 border-t first:border-t-0 border-border/40 space-y-1.5"
                >
                  <h4 className="font-bold text-foreground text-base flex items-baseline gap-1.5">
                    <span className="text-primary font-black text-sm">
                      {index + 1}.
                    </span>
                    <span>{displayTitle}</span>
                  </h4>
                  <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed text-sm pl-4 border-l-2 border-primary/20">
                    {displayContent}
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default StudentRules;
