"use client";

import { useState, Suspense } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Database,
  ShieldCheck,
  Server,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Layers,
  ChevronDown,
  Search,
  Check,
  Lock,
  Zap,
  Plus,
  X,
  Sparkles,
  User,
  UserPlus,
  Mail,
  Building2,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useUI } from '@/context/UIContext';
import { formatDatabaseError, FriendlyErrorInfo } from '@/lib/error-formatter';

interface ConnectionItem {
  id: string;
  name: string;
  user: string;
  host: string;
  isDemo?: boolean;
}

interface AuthenticatedUser {
  id: string;
  username: string;
  email?: string;
  name: string;
  role: 'ADMIN' | 'ANALISTA';
  prdApproved?: boolean;
  mustChangePassword?: boolean;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {
      error: `Erro HTTP ${res.status}: resposta inesperada do servidor.`,
      technicalDetails: text.slice(0, 300),
    };
  }
}

function ConnectPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setDocVersion, clearCache, setActiveConnInfo } = useUI();
  const redirectTarget = searchParams.get('redirect') || '/dashboard';

  // Etapa horizontal: 'login' (Slide 1) <-> 'connect' (Slide 2)
  const [step, setStep] = useState<'login' | 'connect' | 'change-password'>('login');
  const [requestMode, setRequestMode] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccessBanner, setLoginSuccessBanner] = useState(false);
  const [directDemoRedirect, setDirectDemoRedirect] = useState(false);
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);

  // Troca obrigatória de senha no primeiro login (senha temporária de seed
  // ou atribuída pelo administrador). Sem a troca, o login não emite sessão.
  const [changeCurrent, setChangeCurrent] = useState('');
  const [changeNew, setChangeNew] = useState('');
  const [changeConfirm, setChangeConfirm] = useState('');
  const [changeError, setChangeError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);

  // Solicitação de acesso para demonstração (Nome + E-mail)
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqOrg, setReqOrg] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqSuccess, setReqSuccess] = useState<string | null>(null);

  // Etapa 2: Seleção de instância Oracle e motor Editor 3.0 / 2.0
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [selectedConnId, setSelectedConnId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedVersion, setSelectedVersion] = useState<'V3' | 'V2'>('V3');
  const [connecting, setConnecting] = useState(false);
  const [connectionSuccess, setConnectionSuccess] = useState(false);
  const [errorInfo, setErrorInfo] = useState<FriendlyErrorInfo | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creatingConn, setCreatingConn] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newConnForm, setNewConnForm] = useState({
    name: '',
    user: '',
    password: '',
    connectString: '',
  });

  const handleLogin = async (
    e?: React.FormEvent,
    override?: { username: string; password: string }
  ) => {
    e?.preventDefault();
    setLoginError(null);

    const username = override?.username ?? loginUsername.trim();
    const password = override?.password ?? loginPassword;

    if (!username || !password) {
      setLoginError('Informe seu e-mail ou usuário e a senha para continuar.');
      return;
    }

    setAuthenticating(true);
    try {
      const res = await fetch('/api/auth/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'LOGIN',
          username,
          password,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.success) {
        setLoginError(
          typeof data.error === 'string' ? data.error : 'E-mail/usuário ou senha inválidos.'
        );
        return;
      }

      const user = data.user as AuthenticatedUser;
      setAuthUser(user);
      setErrorInfo(null);

      // Senha temporária (seed ou atribuída pelo administrador): a troca é
      // obrigatória antes de qualquer sessão. A senha atual já digitada é
      // reaproveitada como "senha atual" do formulário de troca.
      if (data.mustChangePassword) {
        setChangeCurrent(password);
        setChangeNew('');
        setChangeConfirm('');
        setChangeError(null);
        setStep('change-password');
        return;
      }

      // Usuário cadastrado somente para Demonstração entra direto no Dashboard Sandbox
      if (data.directDemo) {
        setDirectDemoRedirect(true);
        setLoginSuccessBanner(true);
        clearCache();
        setActiveConnInfo(null);
        setDocVersion('V3');
        setTimeout(() => {
          router.push(redirectTarget);
          router.refresh();
        }, 420);
        return;
      }

      const list = Array.isArray(data.connections) ? (data.connections as ConnectionItem[]) : [];
      const defaultId =
        typeof data.defaultActiveId === 'string' ? data.defaultActiveId : list[0]?.id || '';
      setConnections(list);
      setSelectedConnId(defaultId);
      setDirectDemoRedirect(false);
      setLoginSuccessBanner(true);

      setTimeout(() => {
        setStep('connect');
        setLoginSuccessBanner(false);
      }, 320);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao validar credenciais.';
      setLoginError(message);
    } finally {
      setAuthenticating(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeError(null);

    if (!changeCurrent || !changeNew) {
      setChangeError('Informe a senha atual e a nova senha.');
      return;
    }
    if (changeNew.length < 8 || !/[a-zA-Z]/.test(changeNew) || !/\d/.test(changeNew)) {
      setChangeError('A nova senha deve ter ao menos 8 caracteres, com letra e número.');
      return;
    }
    if (changeNew === changeCurrent) {
      setChangeError('A nova senha deve ser diferente da senha atual.');
      return;
    }
    if (changeNew !== changeConfirm) {
      setChangeError('A confirmação não coincide com a nova senha.');
      return;
    }

    setChanging(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          currentPassword: changeCurrent,
          newPassword: changeNew,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.success) {
        setChangeError(
          typeof data.error === 'string' ? data.error : 'Não foi possível trocar a senha.'
        );
        return;
      }

      // Senha trocada: entra automaticamente com a nova senha.
      setLoginPassword(changeNew);
      setChangeNew('');
      setChangeConfirm('');
      setStep('login');
      await handleLogin(undefined, { username: loginUsername.trim(), password: changeNew });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao trocar a senha.';
      setChangeError(message);
    } finally {
      setChanging(false);
    }
  };

  const handleRequestDemoAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError(null);
    setReqSuccess(null);

    if (reqName.trim().length < 2 || !reqEmail.trim()) {
      setReqError('Informe seu nome completo e um endereço de e-mail válido.');
      return;
    }

    setReqSubmitting(true);
    try {
      const res = await fetch('/api/auth/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REQUEST_DEMO_ACCESS',
          name: reqName.trim(),
          email: reqEmail.trim(),
          organization: reqOrg.trim(),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.success) {
        setReqError(
          typeof data.error === 'string'
            ? data.error
            : 'Não foi possível enviar sua solicitação.'
        );
        return;
      }

      setReqSuccess(
        typeof data.message === 'string'
          ? data.message
          : 'Solicitação recebida! Assim que o administrador aprovar seu acesso, utilize seu e-mail e a senha padrão informada.'
      );
      setReqName('');
      setReqEmail('');
      setReqOrg('');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao enviar solicitação.';
      setReqError(message);
    } finally {
      setReqSubmitting(false);
    }
  };

  const handleSwitchUser = () => {
    clearCache();
    setActiveConnInfo(null);
    setStep('login');
    setAuthUser(null);
    setConnections([]);
    setSelectedConnId('');
    setShowCreateForm(false);
    setCreateError(null);
    setErrorInfo(null);
    setConnectionSuccess(false);
    setLoginSuccessBanner(false);
    setDirectDemoRedirect(false);
  };

  const handleCreateConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (
      !newConnForm.name.trim() ||
      !newConnForm.user.trim() ||
      !newConnForm.password ||
      !newConnForm.connectString.trim()
    ) {
      setCreateError('Preencha Nome, Usuário, Senha e Connect String para salvar.');
      return;
    }

    setCreatingConn(true);
    try {
      const res = await fetch('/api/auth/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_CONNECTION',
          authUsername: loginUsername.trim(),
          authPassword: loginPassword,
          ...newConnForm,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        setCreateError(
          typeof data.error === 'string' ? data.error : 'Não foi possível cadastrar a conexão.'
        );
        return;
      }

      const created = data.connection as ConnectionItem;
      setConnections((prev) => {
        const real = prev.filter((c) => !c.isDemo);
        const demos = prev.filter((c) => c.isDemo);
        return [...real, created, ...demos];
      });
      setSelectedConnId(created.id);
      setNewConnForm({ name: '', user: '', password: '', connectString: '' });
      setShowCreateForm(false);
      setErrorInfo(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro de comunicação ao salvar a conexão.';
      setCreateError(message);
    } finally {
      setCreatingConn(false);
    }
  };

  const handleConnect = async () => {
    if (!selectedConnId || !authUser) return;

    setConnecting(true);
    setErrorInfo(null);
    setConnectionSuccess(false);

    try {
      const res = await fetch('/api/auth/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionId: selectedConnId,
          version: selectedVersion,
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });

      const data = await parseJsonSafe(res);

      if (!res.ok || !data.success) {
        if (res.status === 401) {
          setStep('login');
          setLoginError(
            typeof data.error === 'string'
              ? data.error
              : 'Sessão expirada. Faça login novamente.'
          );
          setConnecting(false);
          return;
        }
        const friendly =
          (data.friendlyError as FriendlyErrorInfo | undefined) || formatDatabaseError(data.error);
        setErrorInfo(friendly);
        setConnecting(false);
        return;
      }

      setConnectionSuccess(true);
      setDocVersion(selectedVersion);
      clearCache();
      setActiveConnInfo(null);

      setTimeout(() => {
        router.push(redirectTarget);
        router.refresh();
      }, 650);
    } catch (err: unknown) {
      setErrorInfo(formatDatabaseError(err));
      setConnecting(false);
    }
  };

  const filteredConnections = connections.filter((conn) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      conn.name.toLowerCase().includes(q) ||
      conn.user.toLowerCase().includes(q) ||
      conn.host.toLowerCase().includes(q)
    );
  });

  const isAdmin = authUser?.role === 'ADMIN';

  return (
    <div className="min-h-screen bg-[#F4F7F7] text-[#0F2022] flex flex-col items-center justify-center p-4 sm:p-6 md:p-10 relative overflow-x-hidden">
      {/* Container Split Assimétrico Clinical Light */}
      <div className="w-full max-w-5xl my-auto">
        <div className="w-full bg-white rounded-[28px] border border-[#DCE7E5] shadow-[var(--shadow-lg)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Coluna Esquerda: Painel Institucional & Segurança (Clinical Petroleum Teal) */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#0B2E33] via-[#0F3D42] to-[#13535B] text-white p-7 sm:p-9 flex flex-col justify-between gap-7">
            <div className="space-y-6">
              {/* Lockup Oficial da Marca */}
              <div className="inline-flex items-center px-3.5 py-2 rounded-2xl bg-white shadow-sm">
                <Image
                  src="/brand/goverdoc-logo.png"
                  alt="Goverdoc Pro — Governança Clínica"
                  width={208}
                  height={54}
                  priority
                  className="h-10 w-auto object-contain"
                />
              </div>

              <div className="space-y-2.5">
                <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight leading-tight text-white font-[family-name:var(--font-manrope)]">
                  Governança Clínica de Prontuários MV com Segurança Read-Only.
                </h1>
                <p className="text-[13px] text-[#C8E4E3] leading-relaxed">
                  Auditoria estrutural, linhagem SQL e controle de versões nos motores Editor 3.0 (HTML5) e 2.0 (Flex) com acesso segmentado entre Demonstração e PRD.
                </p>
              </div>

              {/* 3 Pilares Executivos */}
              <div className="space-y-2.5">
                <div className="bg-white/[0.08] border border-white/15 rounded-2xl p-3.5 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/15 text-[#7CE5C5] flex items-center justify-center shrink-0">
                    <Zap size={15} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Isolamento por Sessão &amp; Read-Only</p>
                    <p className="text-[11px] text-[#BFE0DF] leading-snug mt-0.5">
                      Handshake validado com pools Oracle isolados e bloqueio estrito contra escrita.
                    </p>
                  </div>
                </div>

                <div className="bg-white/[0.08] border border-white/15 rounded-2xl p-3.5 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/15 text-[#7CE5C5] flex items-center justify-center shrink-0">
                    <Lock size={15} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">AES-256-GCM &amp; Sessão HMAC</p>
                    <p className="text-[11px] text-[#BFE0DF] leading-snug mt-0.5">
                      Credenciais cifradas em disco com cookies HttpOnly e revogação instantânea por perfil.
                    </p>
                  </div>
                </div>

                <div className="bg-white/[0.08] border border-white/15 rounded-2xl p-3.5 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/15 text-[#F6CA83] flex items-center justify-center shrink-0">
                    <Layers size={15} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">Sandbox Demo &amp; Liberação PRD</p>
                    <p className="text-[11px] text-[#BFE0DF] leading-snug mt-0.5">
                      Demonstrações independentes aprovadas pelo administrador sem expor dados assistenciais.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-white/15 pt-4 flex items-center justify-between gap-2 text-[11px] text-[#9CC7C6] font-medium">
              <span>MV Editor 3.0 · Editor 2.0</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#C8E4E3]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                LGPD Ready
              </span>
            </div>
          </div>

          {/* Coluna Direita: Autenticação, Solicitação Demo & Seleção de Base Oracle */}
          <div className="lg:col-span-7 bg-white flex flex-col">
            {/* Indicador de Etapas */}
            <div className="px-6 sm:px-8 pt-5 pb-3.5 border-b border-[#E9F0EF] flex items-center justify-between gap-3">
              {requestMode && step === 'login' ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border bg-[#E8F3F5] border-[#C4DFE3] text-[#0F3D42]">
                    <UserPlus size={12} />
                    <span>Solicitação de Acesso Sandbox</span>
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-all',
                      step === 'connect'
                        ? 'tone-success border'
                        : 'bg-[#0F3D42] border-[#0F3D42] text-white'
                    )}
                  >
                    {step === 'connect' ? <Check size={11} strokeWidth={3} /> : <span>01</span>}
                    <span>Identificação</span>
                  </span>
                  <span className="w-5 h-[1px] bg-[#DCE7E5]" />
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-all',
                      step === 'connect'
                        ? 'bg-[#0F3D42] border-[#0F3D42] text-white'
                        : 'bg-[#F4F7F7] border-[#DCE7E5] text-[#6C8285]'
                    )}
                  >
                    <span>02</span>
                    <span>Ambiente Oracle</span>
                  </span>
                </div>
              )}

              {step === 'connect' && authUser && (
                <button
                  type="button"
                  onClick={handleSwitchUser}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#465B5E] hover:text-[#0F2022] cursor-pointer transition-colors"
                >
                  <ArrowLeft size={12} />
                  <span>Trocar usuário</span>
                </button>
              )}
            </div>

            {/* Trilha Horizontal com Deslizamento Suave */}
            <div className="overflow-hidden flex-1 flex flex-col justify-center">
              <div
                className={cn(
                  'flex w-[200%] items-start transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  step === 'connect' ? '-translate-x-1/2' : 'translate-x-0'
                )}
              >
                {/* ================== SLIDE 1: LOGIN OU SOLICITAÇÃO DEMO ================== */}
                <div
                  aria-hidden={step !== 'login' && step !== 'change-password'}
                  className={cn(
                    'w-1/2 shrink-0 p-6 sm:p-8 transition-opacity duration-300',
                    step !== 'login' && step !== 'change-password' && 'opacity-0 pointer-events-none select-none'
                  )}
                >
                  {step === 'change-password' ? (
                    <form onSubmit={handleChangePassword} className="space-y-5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F3D42]">
                          <KeyRound size={13} />
                          <span>Troca de senha obrigatória</span>
                        </div>
                        <h2 className="text-xl font-extrabold text-[#0F2022] tracking-tight font-[family-name:var(--font-manrope)]">
                          Defina sua senha definitiva
                        </h2>
                        <p className="text-xs text-[#465B5E] leading-relaxed">
                          Sua senha atual é temporária (criada pelo administrador ou na
                          implantação inicial) e precisa ser trocada antes do primeiro
                          acesso. A nova senha deve ter ao menos 8 caracteres, com letra
                          e número.
                        </p>
                      </div>

                      <div className="space-y-3.5">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Senha atual (temporária)
                          </label>
                          <div className="relative">
                            <Lock
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="password"
                              autoComplete="current-password"
                              placeholder="Senha temporária"
                              value={changeCurrent}
                              onChange={(e) => {
                                setChangeCurrent(e.target.value);
                                setChangeError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Nova senha
                          </label>
                          <div className="relative">
                            <KeyRound
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="password"
                              autoComplete="new-password"
                              placeholder="Ao menos 8 caracteres, com letra e número"
                              value={changeNew}
                              onChange={(e) => {
                                setChangeNew(e.target.value);
                                setChangeError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Confirmar nova senha
                          </label>
                          <div className="relative">
                            <ShieldCheck
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="password"
                              autoComplete="new-password"
                              placeholder="Repita a nova senha"
                              value={changeConfirm}
                              onChange={(e) => {
                                setChangeConfirm(e.target.value);
                                setChangeError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      {changeError && (
                        <div className="p-3.5 rounded-xl tone-danger border text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
                          <AlertTriangle size={16} className="shrink-0" />
                          <span className="font-medium">{changeError}</span>
                        </div>
                      )}

                      <Button
                        type="submit"
                        disabled={changing}
                        className="w-full h-11 rounded-xl bg-[#0F3D42] hover:bg-[#0B2E33] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs disabled:opacity-60"
                      >
                        {changing ? (
                          <>
                            <RotateCw size={15} className="animate-spin" />
                            <span>Trocando senha...</span>
                          </>
                        ) : (
                          <>
                            <span>Trocar senha e entrar</span>
                            <ArrowRight size={15} />
                          </>
                        )}
                      </Button>

                      <button
                        type="button"
                        onClick={() => {
                          setChangeError(null);
                          setStep('login');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#465B5E] hover:text-[#0F2022] cursor-pointer transition-colors"
                      >
                        <ArrowLeft size={12} />
                        <span>Voltar ao login</span>
                      </button>
                    </form>
                  ) : !requestMode ? (
                    <form onSubmit={handleLogin} className="space-y-5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F3D42]">
                          <KeyRound size={13} />
                          <span>Acesso ao Portal</span>
                        </div>
                        <h2 className="text-xl font-extrabold text-[#0F2022] tracking-tight font-[family-name:var(--font-manrope)]">
                          Entre com suas credenciais
                        </h2>
                        <p className="text-xs text-[#465B5E] leading-relaxed">
                          Contas de demonstração entram diretamente no Sandbox. O acesso às bases de produção (PRD) exige liberação explícita do administrador.
                        </p>
                      </div>

                      <div className="space-y-3.5">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            E-mail ou Usuário
                          </label>
                          <div className="relative">
                            <User
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="text"
                              autoComplete="username"
                              placeholder="nome@hospital.com ou admin"
                              value={loginUsername}
                              onChange={(e) => {
                                setLoginUsername(e.target.value);
                                setLoginError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Senha
                          </label>
                          <div className="relative">
                            <Lock
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="current-password"
                              placeholder="Digite sua senha de acesso"
                              value={loginPassword}
                              onChange={(e) => {
                                setLoginPassword(e.target.value);
                                setLoginError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-11 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6C8285] hover:text-[#0F2022] p-1 cursor-pointer"
                              title={showPassword ? 'Ocultar senha' : 'Visualizar senha'}
                            >
                              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {loginError && (
                        <div className="p-3.5 rounded-xl tone-danger border text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
                          <AlertTriangle size={16} className="shrink-0" />
                          <span className="font-medium">{loginError}</span>
                        </div>
                      )}

                      {loginSuccessBanner && (
                        <div className="p-3.5 rounded-xl tone-success border text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
                          <CheckCircle2 size={16} className="shrink-0" />
                          <span className="font-bold">
                            {directDemoRedirect
                              ? 'Acesso Demo confirmado! Entrando no Dashboard Sandbox...'
                              : 'Login confirmado! Carregando ambientes liberados...'}
                          </span>
                        </div>
                      )}

                      <Button
                        type="submit"
                        disabled={authenticating || loginSuccessBanner}
                        className="w-full h-11 rounded-xl bg-[#0F3D42] hover:bg-[#0B2E33] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs disabled:opacity-60"
                      >
                        {authenticating ? (
                          <>
                            <RotateCw size={15} className="animate-spin" />
                            <span>Validando Credenciais...</span>
                          </>
                        ) : (
                          <>
                            <span>Entrar no Portal</span>
                            <ArrowRight size={15} />
                          </>
                        )}
                      </Button>

                      {/* Solicitação de Demonstração Controlada */}
                      <div className="pt-1 space-y-3">
                        <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-wider text-[#6C8285]">
                          <span className="h-[1px] flex-1 bg-[#E9F0EF]" />
                          <span>avaliação assistida</span>
                          <span className="h-[1px] flex-1 bg-[#E9F0EF]" />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setRequestMode(true);
                            setLoginError(null);
                            setReqError(null);
                            setReqSuccess(null);
                          }}
                          disabled={authenticating || loginSuccessBanner}
                          className="w-full p-3.5 rounded-2xl bg-[#F4F7F7] hover:bg-[#EAF3F2] border border-[#DCE7E5] hover:border-[#B6CBC8] text-left transition-all flex items-center justify-between gap-3 cursor-pointer group disabled:opacity-60"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-white border border-[#CBE2DF] text-[#0F3D42] flex items-center justify-center shrink-0 shadow-2xs">
                              <UserPlus size={16} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-extrabold text-[#0F2022]">
                                  Solicitar acesso à demonstração
                                </span>
                                <span className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border tone-info">
                                  LIBERAÇÃO DO ADMIN
                                </span>
                              </div>
                              <p className="text-[11px] text-[#465B5E] truncate mt-0.5">
                                Informe nome e e-mail para liberar sua conta no ambiente Sandbox
                              </p>
                            </div>
                          </div>

                          <ArrowRight
                            size={15}
                            className="shrink-0 text-[#6C8285] group-hover:text-[#0F3D42] group-hover:translate-x-0.5 transition-all"
                          />
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleRequestDemoAccess} className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F3D42]">
                            <UserPlus size={13} />
                            <span>Solicitar Demonstração</span>
                          </div>
                          <h2 className="text-xl font-extrabold text-[#0F2022] tracking-tight font-[family-name:var(--font-manrope)]">
                            Solicite seu acesso ao Sandbox
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRequestMode(false);
                            setReqError(null);
                            setReqSuccess(null);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#465B5E] hover:text-[#0F2022] cursor-pointer transition-colors shrink-0"
                        >
                          <ArrowLeft size={12} />
                          <span>Voltar ao login</span>
                        </button>
                      </div>

                      <p className="text-xs text-[#465B5E] leading-relaxed">
                        Informe seu nome e e-mail institucional. O administrador irá liberar sua conta com a senha padrão para você explorar todos os painéis com dados fictícios.
                      </p>

                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Nome completo *
                          </label>
                          <div className="relative">
                            <User
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="text"
                              required
                              placeholder="Ex: Dra. Mariana Costa"
                              value={reqName}
                              onChange={(e) => {
                                setReqName(e.target.value);
                                setReqError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            E-mail *
                          </label>
                          <div className="relative">
                            <Mail
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="email"
                              required
                              placeholder="mariana.costa@hospital.org.br"
                              value={reqEmail}
                              onChange={(e) => {
                                setReqEmail(e.target.value);
                                setReqError(null);
                              }}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                            Hospital / Instituição <span className="font-normal text-[#6C8285]">(opcional)</span>
                          </label>
                          <div className="relative">
                            <Building2
                              size={15}
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none"
                            />
                            <input
                              type="text"
                              placeholder="Ex: Hospital Santa Catarina"
                              value={reqOrg}
                              onChange={(e) => setReqOrg(e.target.value)}
                              className="w-full h-11 bg-[#F8FAFA] border border-[#DCE7E5] rounded-xl pl-10 pr-4 text-sm text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] focus:ring-2 focus:ring-[#0F3D42]/12 transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      {reqError && (
                        <div className="p-3.5 rounded-xl tone-danger border text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
                          <AlertTriangle size={16} className="shrink-0" />
                          <span className="font-medium">{reqError}</span>
                        </div>
                      )}

                      {reqSuccess && (
                        <div className="p-3.5 rounded-xl tone-success border text-xs space-y-2 animate-in fade-in duration-200">
                          <div className="flex items-start gap-2.5">
                            <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                            <span className="font-semibold leading-relaxed">{reqSuccess}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setRequestMode(false);
                              setReqSuccess(null);
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold underline cursor-pointer"
                          >
                            <ArrowLeft size={12} />
                            <span>Ir para a tela de login</span>
                          </button>
                        </div>
                      )}

                      <Button
                        type="submit"
                        disabled={reqSubmitting}
                        className="w-full h-11 rounded-xl bg-[#0F3D42] hover:bg-[#0B2E33] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs disabled:opacity-60"
                      >
                        {reqSubmitting ? (
                          <>
                            <RotateCw size={15} className="animate-spin" />
                            <span>Enviando Solicitação...</span>
                          </>
                        ) : (
                          <>
                            <span>Enviar Solicitação de Acesso</span>
                            <ArrowRight size={15} />
                          </>
                        )}
                      </Button>
                    </form>
                  )}
                </div>

                {/* ================== SLIDE 2: CONEXÃO ORACLE / SANDBOX ================== */}
                <div
                  aria-hidden={step !== 'connect'}
                  className={cn(
                    'w-1/2 shrink-0 p-6 sm:p-8 transition-opacity duration-300',
                    step !== 'connect' && 'opacity-0 pointer-events-none select-none'
                  )}
                >
                  {/* Crachá do Usuário Autenticado */}
                  {authUser && (
                    <div className="mb-5 p-3 rounded-2xl bg-[#F4F7F7] border border-[#DCE7E5] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-[#0F3D42] text-white flex items-center justify-center font-extrabold text-xs shrink-0">
                          {authUser.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F2022] truncate">{authUser.name}</div>
                          <div className="text-[10px] font-mono text-[#6C8285] truncate">
                            {authUser.email || `@${authUser.username}`}
                          </div>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border shrink-0',
                          isAdmin
                            ? 'bg-[#E7F4F3] border-[#CBE2DF] text-[#0F3D42]'
                            : 'tone-success'
                        )}
                      >
                        {isAdmin ? 'Administrador' : 'PRD Liberado'}
                      </span>
                    </div>
                  )}

                  {/* Sessão 1: Seleção de Conexão Oracle */}
                  <div className="space-y-3 mb-5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="text-xs font-bold uppercase tracking-wider text-[#0F2022] flex items-center gap-2">
                        <Database size={15} className="text-[#0F3D42]" />
                        1. Ambiente de Dados (Oracle)
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-[#6C8285]">
                          {connections.filter((c) => !c.isDemo).length}{' '}
                          {connections.filter((c) => !c.isDemo).length === 1 ? 'base real' : 'bases reais'}
                        </span>
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              setShowCreateForm((v) => !v);
                              setCreateError(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white border border-[#DCE7E5] hover:border-[#0F3D42] text-[#0F3D42] cursor-pointer transition-all"
                          >
                            {showCreateForm ? <X size={11} /> : <Plus size={11} />}
                            <span>{showCreateForm ? 'Cancelar' : 'Nova Conexão'}</span>
                          </button>
                        ) : (
                          <span className="text-[10px] font-medium text-[#6C8285] flex items-center gap-1">
                            <Lock size={10} /> Somente leitura
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Formulário Inline de Criação de Conexão (Exclusivo ADMIN) */}
                    {isAdmin && showCreateForm && (
                      <form
                        onSubmit={handleCreateConnection}
                        className="p-3.5 rounded-2xl bg-[#F4F7F7] border border-[#CBE2DF] space-y-2.5 animate-in fade-in duration-200"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F2022]">
                            Cadastrar Instância Oracle
                          </span>
                          <span className="text-[10px] text-[#6C8285]">AES-256-GCM</span>
                        </div>

                        {createError && (
                          <div className="p-2 rounded-xl tone-danger border text-[11px] font-medium">
                            {createError}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Nome (ex: PRODUÇÃO)"
                            value={newConnForm.name}
                            onChange={(e) => setNewConnForm((f) => ({ ...f, name: e.target.value }))}
                            className="w-full bg-white border border-[#DCE7E5] rounded-xl px-3 py-1.5 text-xs text-[#0F2022] placeholder:text-[#8CA0A3] focus:outline-none focus:border-[#0F3D42]"
                          />
                          <input
                            type="text"
                            placeholder="Usuário (ex: GOVERDOC_RO)"
                            value={newConnForm.user}
                            onChange={(e) => setNewConnForm((f) => ({ ...f, user: e.target.value }))}
                            className="w-full bg-white border border-[#DCE7E5] rounded-xl px-3 py-1.5 text-xs font-mono text-[#0F2022] placeholder:text-[#8CA0A3] focus:outline-none focus:border-[#0F3D42]"
                          />
                          <input
                            type="password"
                            placeholder="Senha Oracle"
                            value={newConnForm.password}
                            onChange={(e) => setNewConnForm((f) => ({ ...f, password: e.target.value }))}
                            className="w-full bg-white border border-[#DCE7E5] rounded-xl px-3 py-1.5 text-xs text-[#0F2022] placeholder:text-[#8CA0A3] focus:outline-none focus:border-[#0F3D42]"
                          />
                          <input
                            type="text"
                            placeholder="host:1521/servico"
                            value={newConnForm.connectString}
                            onChange={(e) => setNewConnForm((f) => ({ ...f, connectString: e.target.value }))}
                            className="w-full bg-white border border-[#DCE7E5] rounded-xl px-3 py-1.5 text-xs font-mono text-[#0F2022] placeholder:text-[#8CA0A3] focus:outline-none focus:border-[#0F3D42]"
                          />
                        </div>

                        <div className="flex justify-end gap-2 pt-0.5">
                          <button
                            type="submit"
                            disabled={creatingConn}
                            className="px-4 py-1.5 rounded-full bg-[#0F3D42] hover:bg-[#0B2E33] text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {creatingConn ? <RotateCw size={12} className="animate-spin" /> : <Check size={12} />}
                            <span>{creatingConn ? 'Salvando...' : 'Salvar Conexão'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Barra de Pesquisa Rápida */}
                    {connections.length > 2 && (
                      <div className="relative">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285] pointer-events-none" />
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Pesquisar por nome, host ou usuário..."
                          className="w-full bg-[#F8FAFA] border border-[#DCE7E5] rounded-full pl-9 pr-8 py-2 text-xs text-[#0F2022] placeholder:text-[#8CA0A3] focus:bg-white focus:outline-none focus:border-[#0F3D42] transition-all"
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[#6C8285] hover:text-[#0F2022] px-1 py-0.5 rounded transition-colors cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}

                    {connections.length === 0 ? (
                      <div className="p-4 tone-warning border rounded-2xl text-xs flex items-center gap-2.5">
                        <AlertTriangle size={16} className="shrink-0" />
                        <span>Nenhuma conexão cadastrada no sistema.</span>
                      </div>
                    ) : (
                      <div className="max-h-52 overflow-y-auto space-y-2 pr-1 select-none scrollbar-thin">
                        {filteredConnections.map((conn) => {
                          const isSelected = selectedConnId === conn.id;
                          return (
                            <button
                              key={conn.id}
                              type="button"
                              onClick={() => {
                                setSelectedConnId(conn.id);
                                setErrorInfo(null);
                              }}
                              className={cn(
                                'w-full p-3 rounded-2xl border text-left transition-all flex items-center justify-between cursor-pointer group',
                                isSelected
                                  ? 'bg-[#E7F4F3]/75 border-[#0F3D42] ring-1 ring-[#0F3D42]/20 text-[#0F2022] shadow-2xs'
                                  : 'bg-[#F8FAFA] border-[#DCE7E5] hover:border-[#B6CBC8] hover:bg-[#F4F7F7] text-[#465B5E]'
                              )}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={cn(
                                    'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors',
                                    isSelected
                                      ? 'bg-[#0F3D42] text-white'
                                      : 'bg-white border border-[#DCE7E5] text-[#6C8285] group-hover:text-[#0F3D42]'
                                  )}
                                >
                                  {conn.isDemo ? <Sparkles size={16} /> : <Server size={16} />}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={cn(
                                        'text-xs font-bold truncate',
                                        isSelected ? 'text-[#0F2022]' : 'text-[#465B5E]'
                                      )}
                                    >
                                      {conn.name}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full font-mono font-bold text-[#0F3D42] bg-white border border-[#DCE7E5]">
                                      {conn.user}
                                    </span>
                                    {conn.isDemo && (
                                      <span className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border tone-info">
                                        SANDBOX
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-[#6C8285] font-mono truncate mt-0.5" title={conn.host}>
                                    {conn.host}
                                  </p>
                                </div>
                              </div>

                              <div className="shrink-0 ml-3">
                                {isSelected ? (
                                  <div className="w-5 h-5 rounded-full bg-[#0F8B6D] flex items-center justify-center text-white shadow-2xs">
                                    <Check size={12} strokeWidth={3} />
                                  </div>
                                ) : (
                                  <div className="w-4 h-4 rounded-full border border-[#B6CBC8] group-hover:border-[#0F3D42]" />
                                )}
                              </div>
                            </button>
                          );
                        })}

                        {searchTerm && filteredConnections.length === 0 && (
                          <div className="p-4 text-center text-xs text-[#6C8285] bg-[#F8FAFA] rounded-2xl border border-dashed border-[#DCE7E5]">
                            Nenhuma conexão encontrada para &quot;{searchTerm}&quot;.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Sessão 2: Seleção de Motor de Documentos */}
                  <div className="space-y-3 mb-5">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#0F2022] flex items-center gap-2">
                      <Layers size={15} className="text-[#0F3D42]" />
                      2. Motor de Documentos Clínicos
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Motor V3 */}
                      <button
                        type="button"
                        onClick={() => setSelectedVersion('V3')}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all relative flex flex-col justify-between cursor-pointer',
                          selectedVersion === 'V3'
                            ? 'bg-[#E7F4F3]/75 border-[#0F3D42] ring-1 ring-[#0F3D42]/20 shadow-2xs'
                            : 'bg-[#F8FAFA] border-[#DCE7E5] hover:border-[#B6CBC8] hover:bg-[#F4F7F7]'
                        )}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0F2022]">V3 // HTML5</span>
                            <Badge className="text-[9px] px-1.5 py-0">Atual</Badge>
                          </div>
                          {selectedVersion === 'V3' && <CheckCircle2 size={15} className="text-[#0F8B6D] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-[#465B5E] leading-snug">
                          Editor clínico moderno, layout responsivo e assinatura digital.
                        </p>
                      </button>

                      {/* Motor V2 */}
                      <button
                        type="button"
                        onClick={() => setSelectedVersion('V2')}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all relative flex flex-col justify-between cursor-pointer',
                          selectedVersion === 'V2'
                            ? 'bg-[#FDF4E6]/85 border-[#C87D1A] ring-1 ring-[#C87D1A]/25 shadow-2xs'
                            : 'bg-[#F8FAFA] border-[#DCE7E5] hover:border-[#B6CBC8] hover:bg-[#F4F7F7]'
                        )}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0F2022]">V2 // FLEX</span>
                            <Badge variant="warning" className="text-[9px] px-1.5 py-0">
                              Legado
                            </Badge>
                          </div>
                          {selectedVersion === 'V2' && <CheckCircle2 size={15} className="text-[#C87D1A] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-[#465B5E] leading-snug">
                          Documentação legada para histórico e controle de migração.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Feedback de Erro Amigável */}
                  {errorInfo && (
                    <div className="mb-5 p-4 rounded-2xl tone-danger border text-xs animate-in fade-in duration-200">
                      <div className="flex items-start gap-3">
                        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                        <div className="space-y-1 flex-1">
                          <h5 className="font-bold">{errorInfo.title}</h5>
                          <p className="opacity-90 leading-relaxed">{errorInfo.message}</p>
                          <p className="font-semibold">{errorInfo.actionSuggestion}</p>
                        </div>
                      </div>

                      {errorInfo.technicalDetails && (
                        <div className="mt-3 pt-3 border-t border-[var(--tone-danger-border)]">
                          <button
                            type="button"
                            onClick={() => setShowTechDetails((prev) => !prev)}
                            className="flex items-center gap-1 text-[11px] font-semibold hover:underline transition-colors cursor-pointer"
                          >
                            <ChevronDown className={cn('w-3 h-3 transition-transform', showTechDetails && 'rotate-180')} />
                            <span>{showTechDetails ? 'Ocultar detalhes técnicos' : 'Ver detalhe técnico do banco'}</span>
                          </button>

                          {showTechDetails && (
                            <div className="mt-2 p-2.5 bg-[#FDF4F4] border border-[#F3C7C5] text-[#A12B29] rounded-xl font-mono text-[10px] break-all select-all">
                              {errorInfo.technicalDetails}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Feedback de Sucesso */}
                  {connectionSuccess && (
                    <div className="mb-5 p-4 rounded-2xl tone-success border text-xs flex items-center gap-3 animate-in fade-in duration-200">
                      <CheckCircle2 size={18} className="shrink-0" />
                      <div>
                        <p className="font-bold">Conexão validada com sucesso!</p>
                        <p className="opacity-90">Inicializando ambiente e redirecionando...</p>
                      </div>
                    </div>
                  )}

                  {/* Botão de Conectar */}
                  <Button
                    type="button"
                    onClick={handleConnect}
                    disabled={connecting || connectionSuccess || !selectedConnId || connections.length === 0}
                    className="w-full h-11 rounded-xl bg-[#0F3D42] hover:bg-[#0B2E33] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs disabled:opacity-50"
                  >
                    {connecting ? (
                      <>
                        <RotateCw size={15} className="animate-spin" />
                        <span>Testando Conexão com Oracle...</span>
                      </>
                    ) : connectionSuccess ? (
                      <>
                        <CheckCircle2 size={15} />
                        <span>Ambiente Conectado</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={16} />
                        <span>
                          {connections.find((c) => c.id === selectedConnId)?.isDemo
                            ? 'Entrar no Modo Demonstração'
                            : 'Validar e Entrar no Sistema'}
                        </span>
                        <ArrowRight size={15} />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
            {/* Rodapé LGPD: política, termos e contato do encarregado */}
            <div className="px-6 sm:px-8 py-3.5 border-t border-[#E9F0EF] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6C8285]">
              <span className="font-medium">Goverdoc Pro · Governança de documentos clínicos</span>
              <span className="flex items-center gap-3">
                <a
                  href="/privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0F3D42] hover:underline"
                >
                  Política de Privacidade
                </a>
                <a
                  href="/termos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0F3D42] hover:underline"
                >
                  Termos de Uso
                </a>
                <a
                  href="mailto:privacidade@wguedes.com.br"
                  className="font-semibold text-[#0F3D42] hover:underline"
                >
                  Encarregado (DPO)
                </a>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ConnectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F7F7] text-[#6C8285] flex items-center justify-center text-xs">
          Carregando portal de conexão...
        </div>
      }
    >
      <ConnectPageContent />
    </Suspense>
  );
}
