import type { Metadata } from 'next';

export const SITE_CONFIG = {
  name: 'Goverdoc Pro',
  shortName: 'Goverdoc',
  description: 'Plataforma de Governança, Auditoria e Conformidade de Documentos Clínicos',
  locale: 'pt_BR',
  robots: {
    index: false,
    follow: false,
  } as const,
} as const;

export interface RouteMetaEntry {
  title: string;
  description: string;
  section: string;
}

export const ROUTE_META: Record<string, RouteMetaEntry> = {
  '/dashboard': {
    title: 'Visão Geral',
    description: 'Painel executivo de governança clínica, volume documental e SLA de assinaturas.',
    section: 'Governança Clínica',
  },
  '/documentos': {
    title: 'Catálogo de Documentos',
    description: 'Inventário, status de uso, versões e campos dos documentos clínicos.',
    section: 'Catálogo',
  },
  '/perfis-clinicos': {
    title: 'Perfis Clínicos',
    description: 'Mapeamento de perfis assistenciais e permissões de preenchimento.',
    section: 'Perfis Clínicos',
  },
  '/migracao': {
    title: 'Governança de Migração',
    description: 'Acompanhamento de migração e padronização de documentos Editor V2 para V3.',
    section: 'Migração',
  },
  '/linhagem': {
    title: 'Linhagem Global',
    description: 'Rastreamento de origem SQL, tabelas Oracle e dependências de documentos.',
    section: 'Linhagem',
  },
  '/hospitais': {
    title: 'Hospitais & Unidades',
    description: 'Adesão documental e indicadores de produção por unidade hospitalar.',
    section: 'Unidades',
  },
  '/similaridade': {
    title: 'Auditoria de Similaridade',
    description: 'Detecção de duplicidades e comparação estrutural entre modelos clínicos.',
    section: 'Similaridade',
  },
  '/dependencias-bi': {
    title: 'Dependências BI & Indicadores',
    description: 'Impacto de alterações documentais em painéis e indicadores estratégicos.',
    section: 'Dependências BI',
  },
  '/configuracoes': {
    title: 'Central de Configurações',
    description: 'Administração de conexões Oracle, motores SQL e controle de acesso.',
    section: 'Configurações',
  },
  '/configuracoes/consultas': {
    title: 'Motores SQL',
    description: 'Gerenciamento das consultas SQL de telemetria e auditoria Oracle.',
    section: 'Configurações',
  },
  '/configuracoes/conexoes': {
    title: 'Conexões Oracle',
    description: 'Configuração de instâncias e pools de conexão com o banco Oracle MV.',
    section: 'Configurações',
  },
  '/configuracoes/usuarios': {
    title: 'Usuários & Controle de Acesso',
    description: 'Administração de usuários, perfis e permissões RBAC da plataforma.',
    section: 'Configurações',
  },
  '/connect': {
    title: 'Conectar Base Oracle',
    description: 'Seleção de instância Oracle e autenticação na plataforma Goverdoc Pro.',
    section: 'Acesso',
  },
};

export function getRouteMeta(pathname: string): RouteMetaEntry {
  if (!pathname || pathname === '/') {
    return {
      title: 'Seleção de Ambiente',
      description: SITE_CONFIG.description,
      section: 'Início',
    };
  }

  const exact = ROUTE_META[pathname];
  if (exact) return exact;

  // Dynamic routes such as /documentos/[id]/campos or /documentos/[id]/versoes
  if (pathname.startsWith('/documentos/') && pathname.includes('/campos')) {
    return {
      title: 'Campos do Documento',
      description: 'Inspeção de estrutura, metadados e campos vinculados ao documento clínico.',
      section: 'Catálogo',
    };
  }
  if (pathname.startsWith('/documentos/') && pathname.includes('/versoes')) {
    return {
      title: 'Comparador de Versões',
      description: 'Análise semântica e diff entre versões do documento clínico.',
      section: 'Catálogo',
    };
  }

  const matchedPrefix = Object.keys(ROUTE_META)
    .sort((a, b) => b.length - a.length)
    .find((route) => pathname.startsWith(`${route}/`));

  if (matchedPrefix) {
    return ROUTE_META[matchedPrefix];
  }

  return {
    title: 'Governança Clínica',
    description: SITE_CONFIG.description,
    section: 'Goverdoc Pro',
  };
}

export function buildMetadata(routeKey?: string): Metadata {
  const entry = routeKey ? getRouteMeta(routeKey) : null;
  const fullTitle = entry ? `${entry.title} | ${SITE_CONFIG.name}` : `${SITE_CONFIG.name} — Governança Clínica`;

  return {
    title: fullTitle,
    description: entry?.description || SITE_CONFIG.description,
    robots: SITE_CONFIG.robots,
    icons: {
      icon: '/brand/goverdoc-icon.png',
    },
  };
}
