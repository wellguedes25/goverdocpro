/**
 * Informações legais e de privacidade do Goverdoc Pro (LGPD, Lei 13.709/2018).
 *
 * Os valores podem ser sobrescritos por variáveis de ambiente
 * (NEXT_PUBLIC_LGPD_*). Os padrões são os da implantação de referência;
 * ajuste-os no ambiente de cada hospital antes de publicar as páginas.
 */
export const LEGAL_INFO = {
  companyName: 'Goverdoc Pro',
  /** Nome do controlador dos dados (hospital/operadora que implanta o portal). */
  controllerName:
    process.env.NEXT_PUBLIC_LGPD_CONTROLLER_NAME || 'Hospital contratante (controlador)',
  dpoName: process.env.NEXT_PUBLIC_LGPD_DPO_NAME || 'Encarregado de Dados (DPO)',
  dpoEmail: process.env.NEXT_PUBLIC_LGPD_DPO_EMAIL || 'privacidade@wguedes.com.br',
  /** Data da última revisão dos textos legais (dd/mm/aaaa). */
  lastUpdated: process.env.NEXT_PUBLIC_LGPD_LAST_UPDATED || '09/12/2026',
} as const;
