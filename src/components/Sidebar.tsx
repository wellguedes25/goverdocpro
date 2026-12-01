"use client";

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid,
  FileText,
  ArrowLeftRight,
  GitFork,
  Building2,
  Activity,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Sparkles,
  Layers,
  BarChart3,
  Stethoscope,
  ShieldCheck,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { cn } from '@/lib/utils';
import { useEffect, useRef, useState } from 'react';

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const mainMenuItems = [
  { href: '/dashboard', label: 'Visão Geral', icon: LayoutGrid },
  { href: '/documentos', label: 'Catálogo', icon: FileText },
  { href: '/perfis-clinicos', label: 'Perfis Clínicos', icon: Stethoscope },
  { href: '/migracao', label: 'Migração', icon: ArrowLeftRight },
  { href: '/linhagem', label: 'Linhagem', icon: GitFork },
  { href: '/hospitais', label: 'Unidades', icon: Building2 },
  { href: '/similaridade', label: 'Similaridade', icon: Activity },
  { href: '/dependencias-bi', label: 'Dependências BI', icon: BarChart3 },
];

const infraMenuItems = [
  { href: '/configuracoes', label: 'Configurações', icon: Settings },
];

const COMPACT_ROUTES = ['/linhagem', '/migracao'];

export default function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { sidebarOpen, setSidebarOpen, docVersion, setDocVersion } = useUI();
  const lastPathnameRef = useRef<string | null>(null);
  const [userRole, setUserRole] = useState<'ADMIN' | 'ANALISTA' | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/session')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (mounted && d?.session?.role) {
          setUserRole(d.session.role);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pathname]);

  // Auto-recolhe para rail fino ao entrar em telas horizontais densas (/linhagem e /migracao)
  useEffect(() => {
    if (lastPathnameRef.current === pathname) return;
    lastPathnameRef.current = pathname;

    const shouldCollapse = COMPACT_ROUTES.some((route) => pathname.startsWith(route));
    if (shouldCollapse) {
      setSidebarOpen(false);
    }
  }, [pathname, setSidebarOpen]);

  const activeVersion = docVersion || 'V3';

  const renderExpandedContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full justify-between py-4 px-3.5 select-none overflow-y-auto scrollbar-thin">
      <div className="space-y-5">
        {/* Branding Header */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link
            href="/"
            onClick={() => isMobile && onCloseMobile?.()}
            className="flex items-center gap-2.5 min-w-0 group"
            title="Voltar à Seleção de Editor (V2 / V3)"
          >
            <Image
              src="/brand/goverdoc-icon.png"
              alt="Goverdoc Pro"
              width={32}
              height={32}
              className="w-8 h-8 rounded-[10px] object-contain ring-1 ring-[#DCE7E5] bg-[#F4F7F7] group-hover:scale-105 transition-transform shrink-0"
            />
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-[15.5px] font-bold tracking-tight text-[#0F2022] font-[family-name:var(--font-manrope)]">
                Goverdoc
              </span>
              <span className="text-[9.5px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded-md bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]">
                PRO
              </span>
            </div>
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="w-8 h-8 rounded-lg border border-[#DCE7E5] bg-[#F4F7F7] hover:bg-[#E7F0EF] flex items-center justify-center text-[#465B5E] hover:text-[#0F2022] cursor-pointer"
              title="Fechar menu"
            >
              <X size={15} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="w-8 h-8 rounded-lg border border-transparent hover:border-[#DCE7E5] hover:bg-[#F4F7F7] flex items-center justify-center text-[#6C8285] hover:text-[#0F2022] cursor-pointer shrink-0"
              title="Recolher barra lateral (⌘B)"
            >
              <PanelLeftClose size={15} />
            </button>
          )}
        </div>

        {/* Seletor Compacto de Ambiente (Editor 3.0 / Editor 2.0) */}
        <div className="space-y-1.5">
          <div className="px-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-[#6C8285]">
            <span>Motor Clínico</span>
            <span className="font-mono text-[10px] text-[#0F4C52]">{activeVersion}</span>
          </div>
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F7F7] border border-[#DCE7E5]"
            role="group"
            aria-label="Selecionar versão do editor"
          >
            <button
              type="button"
              onClick={() => setDocVersion('V3')}
              className={cn(
                "flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-all",
                activeVersion === 'V3'
                  ? "bg-[#0F3D42] text-white shadow-xs"
                  : "text-[#465B5E] hover:text-[#0F2022] hover:bg-white/70"
              )}
              title="Editor 3.0 (HTML5 · Motor Atual)"
            >
              <Sparkles size={13} strokeWidth={2.1} />
              <span>Editor 3.0</span>
            </button>

            <button
              type="button"
              onClick={() => setDocVersion('V2')}
              className={cn(
                "flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-all",
                activeVersion === 'V2'
                  ? "bg-[#C87D1A] text-white shadow-xs"
                  : "text-[#465B5E] hover:text-[#0F2022] hover:bg-white/70"
              )}
              title="Editor 2.0 (Flex · Legado MV)"
            >
              <Layers size={13} strokeWidth={2.1} />
              <span>Editor 2.0</span>
            </button>
          </div>
        </div>

        {/* Navegação Principal */}
        <div className="space-y-1.5">
          <div className="px-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#6C8285]">
            Governança
          </div>
          <nav className="space-y-0.5" aria-label="Menu principal">
            {mainMenuItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => isMobile && onCloseMobile?.()}
                  className={cn(
                    "relative flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all group",
                    isActive
                      ? "bg-[#E7F4F3] text-[#0D3D42] font-semibold"
                      : "text-[#465B5E] hover:text-[#0F2022] hover:bg-[#F4F7F7] font-medium"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#0F3D42]"
                    />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      size={16}
                      strokeWidth={isActive ? 2.2 : 1.75}
                      className={cn(
                        "shrink-0 transition-colors",
                        isActive ? "text-[#0F3D42]" : "text-[#6C8285] group-hover:text-[#0F3D42]"
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Rodapé — Infraestrutura (ADMIN) + Selo Clínico */}
      <div className="pt-4 mt-4 border-t border-[#E9F0EF] space-y-2">
        {userRole === 'ADMIN' && infraMenuItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => isMobile && onCloseMobile?.()}
              className={cn(
                "relative flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all group",
                isActive
                  ? "bg-[#E7F4F3] text-[#0D3D42] font-semibold"
                  : "text-[#465B5E] hover:text-[#0F2022] hover:bg-[#F4F7F7] font-medium"
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#0F3D42]"
                />
              )}
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  size={15}
                  strokeWidth={isActive ? 2.1 : 1.8}
                  className={cn(
                    "shrink-0",
                    isActive ? "text-[#0F3D42]" : "text-[#6C8285] group-hover:text-[#0F3D42]"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </span>
            </Link>
          );
        })}

        <div className="px-3 py-2 rounded-xl bg-[#F4F7F7] border border-[#E9F0EF] flex items-center justify-between text-[11px] text-[#465B5E]">
          <span className="flex items-center gap-2 font-medium">
            <ShieldCheck size={14} className="text-[#0F8B6D] shrink-0" />
            <span>Auditoria MV</span>
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#6C8285]">⌘B</span>
        </div>
      </div>
    </div>
  );

  // Modo Rail Compacto (para /linhagem e /migracao ou recolhimento manual)
  const renderDockContent = () => (
    <div className="flex flex-col items-center justify-between h-full py-4 px-2 select-none">
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          title="Expandir barra lateral (⌘B)"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-[#465B5E] hover:text-[#0F3D42] hover:bg-[#F4F7F7] cursor-pointer mb-2 border border-transparent hover:border-[#DCE7E5]"
        >
          <PanelLeftOpen size={17} strokeWidth={1.85} />
        </button>

        {mainMenuItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== '/dashboard' && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={cn(
                "relative w-10 h-10 rounded-xl flex items-center justify-center transition-all",
                isActive
                  ? "bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]"
                  : "text-[#465B5E] hover:text-[#0F2022] hover:bg-[#F4F7F7]"
              )}
            >
              <Icon size={17} strokeWidth={isActive ? 2.2 : 1.75} />
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#0F3D42]"
                />
              )}
            </Link>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-1.5 pt-3 border-t border-[#E9F0EF]">
        {userRole === 'ADMIN' && infraMenuItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={cn(
                "relative w-10 h-10 rounded-xl flex items-center justify-center transition-all",
                isActive
                  ? "bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]"
                  : "text-[#465B5E] hover:text-[#0F2022] hover:bg-[#F4F7F7]"
              )}
            >
              <Icon size={16} strokeWidth={1.8} />
            </Link>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Docked White Clinical Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex shrink-0 print:hidden sticky top-0 h-screen z-40 flex-col bg-white border-r border-[#DCE7E5] sylva-spring",
          sidebarOpen ? "w-[244px]" : "w-[68px]"
        )}
      >
        {sidebarOpen ? renderExpandedContent(false) : renderDockContent()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0B2E33]/40 backdrop-blur-xs flex"
          onClick={onCloseMobile}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-white border-r border-[#DCE7E5] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderExpandedContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
