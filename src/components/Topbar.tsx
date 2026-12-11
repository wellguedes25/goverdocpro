"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  LogOut,
  Menu,
  FileText,
  Sparkles,
  Layers,
  Database,
  UserCheck,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { cn } from '@/lib/utils';

interface TopbarProps {
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
}

type OracleStatus = 'unknown' | 'active' | 'inactive' | 'error';

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard': 'Visão Geral',
  '/documentos': 'Catálogo de Documentos',
  '/perfis-clinicos': 'Perfis Clínicos',
  '/migracao': 'Governança de Migração',
  '/linhagem': 'Linhagem Global',
  '/hospitais': 'Hospitais & Unidades',
  '/similaridade': 'Auditoria Similaridade',
  '/dependencias-bi': 'Dependências BI & Indicadores',
  '/configuracoes': 'Central de Configurações',
  '/configuracoes/consultas': 'Motores SQL',
  '/configuracoes/conexoes': 'Conexões Oracle',
  '/configuracoes/usuarios': 'Usuários & Controle de Acesso',
};

export function Topbar({ onOpenMobileMenu, onOpenSearch }: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebarOpen, docVersion, setDocVersion, clearCache, setActiveConnInfo } = useUI();
  const [oracleStatus, setOracleStatus] = useState<OracleStatus>('unknown');
  const [sessionConnName, setSessionConnName] = useState<string>('');
  const [sessionUser, setSessionUser] = useState<{
    name: string;
    username: string;
    role: 'ADMIN' | 'ANALISTA';
  } | null>(null);

  const activeVersion = docVersion || 'V3';

  const currentLabel =
    Object.entries(ROUTE_LABELS).find(([route]) => pathname === route || pathname.startsWith(`${route}/`))?.[1] ||
    'Visão Geral';

  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/session')
      .then((r) => r.json())
      .then((d) => {
        if (!mounted) return;
        if (d.session?.connectionName) {
          setSessionConnName(d.session.connectionName);
        }
        if (d.session?.username) {
          setSessionUser({
            name: d.session.userName || d.session.username,
            username: d.session.username,
            role: d.session.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA',
          });
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [pathname]);

  useEffect(() => {
    let mounted = true;
    async function checkHealth() {
      try {
        const res = await fetch('/api/oracle/health');
        if (!res.ok) {
          if (mounted) setOracleStatus('error');
          return;
        }
        const data = await res.json();
        if (mounted) {
          setOracleStatus(data.pool?.active ? 'active' : 'inactive');
        }
      } catch {
        if (mounted) setOracleStatus('error');
      }
    }
    checkHealth();
    const interval = setInterval(checkHealth, 30_000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const handleDisconnect = async () => {
    try {
      await fetch('/api/auth/disconnect', { method: 'POST' });
    } catch {}
    clearCache();
    // Sem reload completo: limpa também a conexão ativa em memória
    // (antes resetada pelo reload) para não vazar escopo de cache da sessão anterior.
    setActiveConnInfo(null);
    router.push('/connect');
  };

  const statusConfig: Record<OracleStatus, { dot: string; title: string; ring: string }> = {
    unknown:  { dot: 'bg-[#94A5A7] animate-pulse', title: 'Verificando Oracle...', ring: 'border-[#DCE7E5]' },
    active:   { dot: 'bg-[#0F8B6D]', title: 'Oracle Online', ring: 'border-[#BEE4D8] bg-[#F4FBF8]' },
    inactive: { dot: 'bg-[#C87D1A]', title: 'Oracle Inativo', ring: 'border-[#F1D9B2] bg-[#FDF8EF]' },
    error:    { dot: 'bg-[#C83E3B]', title: 'Erro de Conexão Oracle', ring: 'border-[#F3C7C5] bg-[#FDF4F4]' },
  };
  const status = statusConfig[oracleStatus];

  return (
    <header className="sticky top-0 z-30 h-16 px-4 md:px-7 lg:px-8 flex items-center justify-between gap-3 print:hidden bg-white/95 backdrop-blur-sm border-b border-[#DCE7E5] transition-colors">
      {/* Esquerda: Menu Mobile + Switcher Compacto (quando rail recolhido) + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden w-9 h-9 rounded-xl border border-[#DCE7E5] bg-[#F4F7F7] hover:bg-[#E7F0EF] flex items-center justify-center text-[#0F2022] cursor-pointer shrink-0"
          title="Abrir menu de navegação"
        >
          <Menu size={17} />
        </button>

        {!sidebarOpen && (
          <div className="hidden lg:inline-flex items-center gap-1 p-1 rounded-full bg-[#F4F7F7] border border-[#DCE7E5] shrink-0">
            <button
              type="button"
              onClick={() => setDocVersion('V3')}
              title="Editor 3.0 (HTML5)"
              className={cn(
                "w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer",
                activeVersion === 'V3'
                  ? "bg-[#0F3D42] text-white shadow-xs"
                  : "text-[#6C8285] hover:text-[#0F2022]"
              )}
            >
              <Sparkles size={13} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => setDocVersion('V2')}
              title="Editor 2.0 (Flex)"
              className={cn(
                "w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer",
                activeVersion === 'V2'
                  ? "bg-[#C87D1A] text-white shadow-xs"
                  : "text-[#6C8285] hover:text-[#0F2022]"
              )}
            >
              <Layers size={13} strokeWidth={2.2} />
            </button>
          </div>
        )}

        {/* Breadcrumb Editorial Limpo */}
        <div className="flex items-center gap-2 text-[13px] min-w-0 truncate">
          <span className="font-medium text-[#6C8285] truncate">
            Editor {activeVersion === 'V3' ? '3.0' : '2.0'}
          </span>
          <span className="text-[#B6C5C7]">/</span>
          <span className="font-semibold text-[#0F2022] truncate">
            {currentLabel}
          </span>
        </div>
      </div>

      {/* Direita: Busca Global ⌘K + Catálogo + Usuário + Status Oracle + Logout */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          title="Buscar documentos, tags, SQL... (⌘K)"
          className="flex items-center justify-center sm:justify-between gap-3 w-9 sm:w-64 lg:w-72 h-9 px-0 sm:px-3.5 rounded-full bg-[#F4F7F7] hover:bg-[#ECF2F2] border border-[#DCE7E5] hover:border-[#C5D6D3] text-left text-[12.5px] text-[#6C8285] hover:text-[#0F2022] cursor-pointer group shrink-0"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search size={14} className="text-[#6C8285] group-hover:text-[#0F3D42] shrink-0" />
            <span className="hidden sm:inline truncate">Buscar documentos, tags, SQL...</span>
          </span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white border border-[#DCE7E5] text-[10px] font-mono font-semibold text-[#465B5E] shrink-0">
            ⌘K
          </kbd>
        </button>

        {/* Atalho para o Catálogo: navega para /documentos (não cria nada —
            por isso o ícone é de documento, e não "+" de novo item). */}
        <Link
          href="/documentos"
          title="Abrir o Catálogo de Documentos"
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#0F3D42] hover:bg-[#155259] text-white text-[12.5px] font-semibold tracking-tight shadow-xs shrink-0"
        >
          <FileText size={14} strokeWidth={2.4} />
          <span className="hidden sm:inline">Catálogo</span>
        </Link>

        {/* Usuário Logado & Perfil */}
        {sessionUser && (
          sessionUser.role === 'ADMIN' ? (
            <Link
              href="/configuracoes?tab=usuarios"
              title={`Gerenciar usuários (${sessionUser.name} • ADMIN)`}
              className="hidden xl:inline-flex items-center gap-2 h-9 px-3 rounded-full bg-[#F4F7F7] hover:bg-[#ECF2F2] border border-[#DCE7E5] text-[11.5px] font-medium text-[#465B5E]"
            >
              <UserCheck size={13} className="text-[#0F3D42] shrink-0" />
              <span className="truncate max-w-[110px] font-semibold text-[#0F2022]">
                {sessionUser.name}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]">
                ADMIN
              </span>
            </Link>
          ) : (
            <div
              title={`${sessionUser.name} • ANALISTA`}
              className="hidden xl:inline-flex items-center gap-2 h-9 px-3 rounded-full bg-[#F4F7F7] border border-[#DCE7E5] text-[11.5px] font-medium text-[#465B5E]"
            >
              <UserCheck size={13} className="text-[#6C8285] shrink-0" />
              <span className="truncate max-w-[110px] font-semibold text-[#0F2022]">
                {sessionUser.name}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border tone-info">
                ANALISTA
              </span>
            </div>
          )
        )}

        {/* Indicador Oracle / Instância */}
        {sessionUser?.role === 'ADMIN' ? (
          <Link
            href="/configuracoes?tab=conexoes"
            title={sessionConnName ? `${status.title} — ${sessionConnName}` : status.title}
            className={cn(
              "relative h-9 px-3 rounded-full border flex items-center gap-2 text-[11.5px] font-medium text-[#3B4F52] hover:border-[#C5D6D3]",
              status.ring
            )}
          >
            <span className={cn("w-2 h-2 rounded-full shrink-0", status.dot)} />
            <Database size={13} className="hidden md:inline text-[#6C8285]" />
            <span className="hidden md:inline font-mono text-[11px] max-w-[110px] truncate">
              {sessionConnName || (oracleStatus === 'active' ? 'Oracle MV' : 'DB')}
            </span>
          </Link>
        ) : (
          <div
            title={sessionConnName ? `${status.title} — ${sessionConnName}` : status.title}
            className={cn(
              "relative h-9 px-3 rounded-full border flex items-center gap-2 text-[11.5px] font-medium text-[#3B4F52]",
              status.ring
            )}
          >
            <span className={cn("w-2 h-2 rounded-full shrink-0", status.dot)} />
            <Database size={13} className="hidden md:inline text-[#6C8285]" />
            <span className="hidden md:inline font-mono text-[11px] max-w-[110px] truncate">
              {sessionConnName || (oracleStatus === 'active' ? 'Oracle MV' : 'DB')}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleDisconnect}
          title="Desconectar ou Trocar Base de Dados"
          className="h-9 w-9 rounded-full bg-[#F4F7F7] hover:bg-[#FCECEB] border border-[#DCE7E5] hover:border-[#F3C7C5] flex items-center justify-center text-[#465B5E] hover:text-[#A12B29] cursor-pointer"
        >
          <LogOut size={14} />
        </button>
      </div>
    </header>
  );
}
