"use client";

import React, { useEffect, useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  Search,
  Edit3,
  Trash2,
  X,
  Check,
  AlertTriangle,
  RotateCw,
  KeyRound,
  CheckCircle2,
  Mail,
  Copy,
  Database,
  Sparkles,
  Clock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { cn, formatDateBR } from '@/lib/utils';

type UserRole = 'ADMIN' | 'ANALISTA';

interface AppUserItem {
  id: string;
  username: string;
  email?: string;
  organization?: string;
  name: string;
  role: UserRole;
  prdApproved: boolean;
  active: boolean;
  pendingApproval?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface InviteCredentialBanner {
  name: string;
  login: string;
  password: string;
  environment: 'PRD Liberado' | 'Demonstração (Sandbox)';
}

export function UsersAccessTab() {
  const [users, setUsers] = useState<AppUserItem[]>([]);
  const [defaultDemoPassword, setDefaultDemoPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUserItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<AppUserItem | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [inviteBanner, setInviteBanner] = useState<InviteCredentialBanner | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [showModalPassword, setShowModalPassword] = useState(false);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4500);
  };

  const [form, setForm] = useState({
    email: '',
    username: '',
    name: '',
    password: '',
    role: 'ANALISTA' as UserRole,
    prdApproved: false,
    active: true,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/users');
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setFeedback({ type: 'error', text: data.error || 'Erro ao carregar usuários.' });
          return;
        }
        setUsers(data.users || []);
        if (data.defaultDemoPassword) {
          setDefaultDemoPassword(data.defaultDemoPassword);
        }
      } catch {
        if (!cancelled) {
          setFeedback({ type: 'error', text: 'Falha de comunicação ao buscar usuários.' });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const openCreateModal = () => {
    setEditingUser(null);
    setModalError(null);
    setShowModalPassword(false);
    setForm({
      email: '',
      username: '',
      name: '',
      password: defaultDemoPassword,
      role: 'ANALISTA',
      prdApproved: false,
      active: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (u: AppUserItem) => {
    setEditingUser(u);
    setModalError(null);
    setShowModalPassword(false);
    setForm({
      email: u.email || '',
      username: u.username,
      name: u.name,
      password: '',
      role: u.role,
      prdApproved: u.role === 'ADMIN' ? true : Boolean(u.prdApproved),
      active: u.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!form.name.trim()) {
      setModalError('Informe o nome completo.');
      return;
    }
    if (!editingUser && !form.email.trim() && !form.username.trim()) {
      setModalError('Informe o e-mail ou login de acesso.');
      return;
    }
    if (!editingUser && form.password.length < 6) {
      setModalError('Informe uma senha com pelo menos 6 caracteres.');
      return;
    }
    if (editingUser && form.password && form.password.length < 6) {
      setModalError('A nova senha deve possuir ao menos 6 caracteres.');
      return;
    }

    setSaving(true);
    try {
      const method = editingUser ? 'PUT' : 'POST';
      const effectivePrd = form.role === 'ADMIN' ? true : form.prdApproved;
      const payload = editingUser
        ? {
            id: editingUser.id,
            email: form.email.trim(),
            name: form.name.trim(),
            role: form.role,
            prdApproved: effectivePrd,
            active: form.active,
            ...(form.password ? { password: form.password } : {}),
          }
        : {
            email: form.email.trim(),
            username: form.username.trim() || form.email.trim(),
            name: form.name.trim(),
            password: form.password,
            role: form.role,
            prdApproved: effectivePrd,
            active: form.active,
          };

      const res = await fetch('/api/users', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'Não foi possível salvar usuário.');
        return;
      }

      setUsers(data.users || []);
      setModalOpen(false);
      if (!editingUser && data.user) {
        setInviteBanner({
          name: data.user.name,
          login: data.user.email || data.user.username,
          password: form.password,
          environment: effectivePrd ? 'PRD Liberado' : 'Demonstração (Sandbox)',
        });
        setCopiedInvite(false);
      }
      showFeedback('success', editingUser ? 'Usuário atualizado com sucesso!' : 'Novo usuário cadastrado!');
    } catch {
      setModalError('Erro ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovePending = async (u: AppUserItem, prdApproved: boolean) => {
    setProcessingId(u.id);
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: u.id,
          action: 'APPROVE',
          prdApproved,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'Não foi possível liberar o acesso.');
        return;
      }

      setUsers(data.users || []);
      setInviteBanner({
        name: u.name,
        login: u.email || u.username,
        password: data.assignedPassword || defaultDemoPassword,
        environment: prdApproved ? 'PRD Liberado' : 'Demonstração (Sandbox)',
      });
      setCopiedInvite(false);
      showFeedback(
        'success',
        `Acesso ${prdApproved ? 'PRD' : 'Demonstração'} liberado para ${u.name}!`
      );
    } catch {
      showFeedback('error', 'Falha de comunicação ao aprovar acesso.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleTogglePrd = async (u: AppUserItem) => {
    if (u.role === 'ADMIN') return;
    setProcessingId(u.id);
    const nextPrd = !u.prdApproved;
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: u.id,
          prdApproved: nextPrd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'Não foi possível alterar a liberação PRD.');
        return;
      }
      setUsers(data.users || []);
      showFeedback(
        'success',
        nextPrd
          ? `Acesso PRD liberado para ${u.name}.`
          : `${u.name} restrito ao Ambiente de Demonstração.`
      );
    } catch {
      showFeedback('error', 'Erro ao atualizar permissão PRD.');
    } finally {
      setProcessingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deletingUser) return;
    setDeletingLoading(true);
    try {
      const res = await fetch(`/api/users?id=${encodeURIComponent(deletingUser.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'Não foi possível excluir o usuário.');
        setDeletingUser(null);
        return;
      }
      setUsers(data.users || []);
      setDeletingUser(null);
      showFeedback('success', 'Usuário/solicitação removido com sucesso.');
    } catch {
      showFeedback('error', 'Erro ao excluir usuário.');
    } finally {
      setDeletingLoading(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteBanner) return;
    const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/connect` : '/connect';
    const text = [
      `Acesso ao Goverdoc Pro (${inviteBanner.environment})`,
      `Portal: ${portalUrl}`,
      `E-mail / Login: ${inviteBanner.login}`,
      `Senha padrão: ${inviteBanner.password}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 3000);
    } catch {
      showFeedback('error', 'Não foi possível copiar para a área de transferência.');
    }
  };

  const pendingUsers = useMemo(
    () => users.filter((u) => u.pendingApproval),
    [users]
  );

  const managedUsers = useMemo(
    () => users.filter((u) => !u.pendingApproval),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return managedUsers;
    return managedUsers.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.organization || '').toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [managedUsers, search]);

  const stats = useMemo(() => {
    const active = managedUsers.filter((u) => u.active).length;
    const pending = pendingUsers.length;
    const demoOnly = managedUsers.filter((u) => u.role !== 'ADMIN' && !u.prdApproved).length;
    const prdEnabled = managedUsers.filter((u) => u.role === 'ADMIN' || u.prdApproved).length;
    return { active, pending, demoOnly, prdEnabled };
  }, [managedUsers, pendingUsers]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Barra superior da seção */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F2022] tracking-tight">
            Usuários, Solicitações Demo &amp; Liberação PRD
          </h2>
          <p className="text-xs text-[#465B5E] mt-0.5">
            Aprove solicitações de demonstração com senha padrão e controle explicitamente quem pode acessar bases Oracle em produção (PRD).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-full bg-[#0F3D42] hover:bg-[#0B2E33] text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer shrink-0 self-start sm:self-auto shadow-xs transition-colors"
        >
          <UserPlus size={15} />
          <span>Novo Usuário</span>
        </button>
      </div>

      {feedback && (
        <div
          className={cn(
            'p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2.5 animate-in fade-in duration-200',
            feedback.type === 'success' ? 'tone-success' : 'tone-danger'
          )}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Banner de Credenciais Prontas para Envio */}
      {inviteBanner && (
        <div className="bg-[#F2FAF8] border border-[#CBE2DF] rounded-[20px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-[#0F3D42]">
                Credenciais liberadas para {inviteBanner.name}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#CBE2DF] text-[#0F3D42]">
                {inviteBanner.environment}
              </span>
            </div>
            <p className="text-xs font-mono text-[#465B5E] break-all">
              Login: <strong className="text-[#0F2022]">{inviteBanner.login}</strong> · Senha:{' '}
              <strong className="text-[#0F2022]">{inviteBanner.password}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="h-9 px-4 rounded-full bg-[#0F3D42] hover:bg-[#0B2E33] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedInvite ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedInvite ? 'Convite Copiado' : 'Copiar Convite'}</span>
            </button>
            <button
              type="button"
              onClick={() => setInviteBanner(null)}
              className="h-9 w-9 rounded-full bg-white border border-[#DCE7E5] text-[#465B5E] hover:text-[#0F2022] inline-flex items-center justify-center cursor-pointer"
              title="Fechar aviso"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* KPIs Clínicos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C8285]">
              Contas Ativas
            </p>
            <p className="text-3xl font-extrabold text-[#0F2022] mt-1 tabular-nums">
              {stats.active}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#E7F4F3] text-[#0F3D42] flex items-center justify-center border border-[#CBE2DF]">
            <Users size={20} />
          </div>
        </div>

        <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C8285]">
              Aguardando Liberação
            </p>
            <p className="text-3xl font-extrabold text-[#0F2022] mt-1 tabular-nums">
              {stats.pending}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#FDF4E6] text-[#8E5409] flex items-center justify-center border border-[#F1D9B2]">
            <Clock size={20} />
          </div>
        </div>

        <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C8285]">
              Somente Demo (Sandbox)
            </p>
            <p className="text-3xl font-extrabold text-[#0F2022] mt-1 tabular-nums">
              {stats.demoOnly}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#E8F3F5] text-[#13535B] flex items-center justify-center border border-[#C4DFE3]">
            <Sparkles size={20} />
          </div>
        </div>

        <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C8285]">
              Liberados PRD
            </p>
            <p className="text-3xl font-extrabold text-[#0F2022] mt-1 tabular-nums">
              {stats.prdEnabled}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#E7F6F1] text-[#0B6A52] flex items-center justify-center border border-[#BEE4D8]">
            <Database size={20} />
          </div>
        </div>
      </div>

      {/* Fila de Solicitações Pendentes de Demonstração */}
      {pendingUsers.length > 0 && (
        <div className="bg-white border border-[#F1D9B2] rounded-[24px] overflow-hidden shadow-[var(--shadow-sm)]">
          <div className="px-5 py-4 bg-[#FDF8EF] border-b border-[#F1D9B2] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FDF4E6] border border-[#F1D9B2] text-[#8E5409] flex items-center justify-center shrink-0">
                <Clock size={16} />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#0F2022]">
                  Solicitações Pendentes de Demonstração ({pendingUsers.length})
                </h3>
                <p className="text-[11px] text-[#6C8285]">
                  {defaultDemoPassword ? (
                    <>
                      Ao liberar, será aplicada a senha padrão configurada (
                      <span className="font-mono font-bold text-[#0F2022]">{defaultDemoPassword}</span>
                      ).
                    </>
                  ) : (
                    'Ao liberar, será aplicada a senha padrão configurada.'
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-[#E9F0EF]">
            {pendingUsers.map((u) => {
              const isBusy = processingId === u.id;
              return (
                <div
                  key={u.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#F4F7F7]/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#FDF4E6] border border-[#F1D9B2] text-[#8E5409] flex items-center justify-center font-extrabold text-xs shrink-0">
                      {u.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-[#0F2022]">{u.name}</span>
                        {u.organization && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF4F4] text-[#465B5E] border border-[#DCE7E5]">
                            {u.organization}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#465B5E] flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Mail size={11} />
                          {u.email || u.username}
                        </span>
                        <span>•</span>
                        <span>Solicitado em {formatDateBR(u.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleApprovePending(u, false)}
                      className="h-9 px-4 rounded-full bg-[#0F3D42] hover:bg-[#0B2E33] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check size={13} />
                      <span>Liberar Demo</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleApprovePending(u, true)}
                      className="h-9 px-3.5 rounded-full bg-white hover:bg-[#E7F6F1] border border-[#BEE4D8] text-[#0B6A52] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Database size={13} />
                      <span>Liberar com PRD</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeletingUser(u)}
                      className="h-9 px-3 rounded-full bg-white hover:bg-rose-50 border border-[#DCE7E5] hover:border-rose-200 text-[#6C8285] hover:text-rose-600 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabela Principal */}
      <div className="bg-white border border-[#DCE7E5] rounded-[24px] overflow-hidden shadow-[var(--shadow-sm)]">
        <div className="p-4 sm:p-5 border-b border-[#E9F0EF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6C8285]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar por nome, e-mail, login ou perfil..."
              className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-full pl-9 pr-4 text-xs text-[#0F2022] placeholder:text-[#6C8285] focus:outline-none focus:border-[#0F3D42]"
            />
          </div>

          <span className="text-[11px] font-medium text-[#6C8285]">
            {filteredUsers.length} {filteredUsers.length === 1 ? 'usuário exibido' : 'usuários exibidos'}
          </span>
        </div>

        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2.5 text-xs text-[#6C8285]">
            <RotateCw size={16} className="animate-spin text-[#0F3D42]" />
            <span>Carregando controle de usuários...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E9F0EF] text-[10px] font-bold uppercase tracking-wider text-[#6C8285] bg-[#F4F7F7]">
                  <th className="py-3.5 px-5">Usuário / E-mail</th>
                  <th className="py-3.5 px-4">Perfil</th>
                  <th className="py-3.5 px-4">Ambiente</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Atualizado em</th>
                  <th className="py-3.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9F0EF] text-xs">
                {filteredUsers.map((u) => {
                  const hasPrd = u.role === 'ADMIN' || u.prdApproved;
                  const isBusy = processingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#F4F7F7]/60 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#E7F4F3] border border-[#CBE2DF] text-[#0F3D42] flex items-center justify-center font-extrabold text-xs shrink-0">
                            {u.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F2022] truncate">{u.name}</div>
                            <div className="text-[11px] font-mono text-[#6C8285] truncate">
                              {u.email ? `${u.email}${u.username !== u.email ? ` (@${u.username})` : ''}` : `@${u.username}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border',
                            u.role === 'ADMIN'
                              ? 'bg-[#E7F4F3] border-[#CBE2DF] text-[#0F3D42]'
                              : 'tone-info'
                          )}
                        >
                          {u.role === 'ADMIN' ? <ShieldCheck size={11} /> : <Shield size={11} />}
                          {u.role === 'ADMIN' ? 'Administrador' : 'Analista'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border',
                            hasPrd ? 'tone-success' : 'tone-warning'
                          )}
                        >
                          {hasPrd ? <Database size={11} /> : <Sparkles size={11} />}
                          {hasPrd ? 'PRD Liberado' : 'Somente Demo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={cn(
                            'inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border',
                            u.active ? 'tone-success' : 'tone-danger'
                          )}
                        >
                          {u.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[11px] font-mono text-[#6C8285]">
                        {formatDateBR(u.updatedAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.role !== 'ADMIN' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePrd(u)}
                              className={cn(
                                'h-8 px-3 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50',
                                u.prdApproved
                                  ? 'bg-[#FDF4E6] border-[#F1D9B2] text-[#8E5409] hover:bg-[#FCEBD0]'
                                  : 'bg-[#E7F6F1] border-[#BEE4D8] text-[#0B6A52] hover:bg-[#D5EFE7]'
                              )}
                              title={u.prdApproved ? 'Restringir ao Ambiente Demo' : 'Liberar acesso às bases PRD'}
                            >
                              <Database size={11} />
                              <span>{u.prdApproved ? 'Revogar PRD' : 'Liberar PRD'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="h-8 px-3 rounded-full bg-white border border-[#DCE7E5] text-[11px] font-semibold text-[#465B5E] hover:text-[#0F2022] hover:border-[#B6CBC8] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 size={12} />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingUser(u)}
                            className="h-8 w-8 rounded-full bg-white border border-[#DCE7E5] text-[#6C8285] hover:text-rose-600 hover:border-rose-300 inline-flex items-center justify-center cursor-pointer"
                            title="Excluir usuário"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Criar / Editar Usuário */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2E33]/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white border border-[#DCE7E5] rounded-[28px] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#E9F0EF] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#0F3D42] text-white flex items-center justify-center">
                  <KeyRound size={18} />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0F2022]">
                    {editingUser ? `Editar Usuário` : 'Cadastrar Novo Usuário'}
                  </h2>
                  <p className="text-[11px] text-[#6C8285]">
                    Defina e-mail, senha inicial e se a conta está liberada para PRD ou somente Demonstração.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#F4F7F7] border border-[#DCE7E5] flex items-center justify-center text-[#6C8285] hover:text-[#0F2022] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl tone-danger border text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="ex: Dra. Maria Clara Silva"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3.5 text-xs text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                    E-mail Institucional {!editingUser && '*'}
                  </label>
                  <input
                    type="email"
                    required={!editingUser && !form.username.trim()}
                    placeholder="maria.silva@hospital.org.br"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value.toLowerCase() }))}
                    className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3.5 text-xs font-mono text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                  />
                </div>

                {!editingUser && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                      Login curto <span className="font-normal text-[#6C8285]">(opcional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="usa o e-mail se vazio"
                      value={form.username}
                      onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase() }))}
                      className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3.5 text-xs font-mono text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                    {editingUser ? 'Nova Senha (em branco para manter)' : 'Senha Inicial *'}
                  </label>
                  {defaultDemoPassword && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, password: defaultDemoPassword }))}
                      className="text-[10px] font-bold text-[#0F3D42] hover:underline cursor-pointer"
                    >
                      Usar senha padrão ({defaultDemoPassword})
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showModalPassword ? 'text' : 'password'}
                    required={!editingUser}
                    placeholder="Mínimo de 8 caracteres, com letra e número"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3.5 pr-10 text-xs font-mono text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowModalPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6C8285] hover:text-[#0F2022] cursor-pointer"
                  >
                    {showModalPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                    Perfil de Acesso
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setForm((f) => ({
                        ...f,
                        role: nextRole,
                        prdApproved: nextRole === 'ADMIN' ? true : f.prdApproved,
                      }));
                    }}
                    className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3 text-xs font-semibold text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                  >
                    <option value="ANALISTA">Analista (Uso / Demo)</option>
                    <option value="ADMIN">Administrador (Total)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E]">
                    Status da Conta
                  </label>
                  <select
                    value={form.active ? 'ATIVO' : 'INATIVO'}
                    onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === 'ATIVO' }))}
                    className="w-full h-10 bg-[#F4F7F7] border border-[#DCE7E5] rounded-xl px-3 text-xs font-semibold text-[#0F2022] focus:outline-none focus:border-[#0F3D42]"
                  >
                    <option value="ATIVO">Ativo</option>
                    <option value="INATIVO">Inativo (Bloqueado)</option>
                  </select>
                </div>
              </div>

              {/* Controle Explícito de Ambiente: Demo vs PRD */}
              <div className="space-y-2 pt-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#465B5E] block">
                  Liberação de Ambiente
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={form.role === 'ADMIN'}
                    onClick={() => setForm((f) => ({ ...f, prdApproved: false }))}
                    className={cn(
                      'p-3 rounded-2xl border text-left transition-all cursor-pointer disabled:opacity-50',
                      !form.prdApproved && form.role !== 'ADMIN'
                        ? 'bg-[#FDF8EF] border-[#E7B56A] ring-1 ring-[#E7B56A]'
                        : 'bg-[#F4F7F7] border-[#DCE7E5] hover:border-[#B6CBC8]'
                    )}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0F2022]">
                      <Sparkles size={14} className="text-[#8E5409]" />
                      <span>Somente Demonstração</span>
                    </div>
                    <p className="text-[11px] text-[#6C8285] mt-1 leading-snug">
                      Entra direto no Sandbox fictício. Sem acesso ao Oracle real.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, prdApproved: true }))}
                    className={cn(
                      'p-3 rounded-2xl border text-left transition-all cursor-pointer',
                      form.prdApproved || form.role === 'ADMIN'
                        ? 'bg-[#E7F6F1] border-[#0F8B6D] ring-1 ring-[#0F8B6D]'
                        : 'bg-[#F4F7F7] border-[#DCE7E5] hover:border-[#B6CBC8]'
                    )}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0F2022]">
                      <Database size={14} className="text-[#0B6A52]" />
                      <span>PRD Liberado (Oracle)</span>
                    </div>
                    <p className="text-[11px] text-[#6C8285] mt-1 leading-snug">
                      Autoriza seleção das conexões hospitalares de produção.
                    </p>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#E9F0EF]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 px-4 rounded-full bg-white border border-[#DCE7E5] text-xs font-bold text-[#465B5E] hover:text-[#0F2022] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-full bg-[#0F3D42] hover:bg-[#0B2E33] text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <RotateCw size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{saving ? 'Salvando...' : 'Salvar Usuário'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmação Exclusão */}
      {deletingUser && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2E33]/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingUser(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#DCE7E5] rounded-[24px] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl tone-danger border flex items-center justify-center shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#0F2022]">
                  Excluir {deletingUser.pendingApproval ? 'solicitação' : 'usuário'} &quot;{deletingUser.name}&quot;?
                </h3>
                <p className="text-xs text-[#465B5E] mt-1 leading-relaxed">
                  A conta <span className="font-mono font-bold">{deletingUser.email || `@${deletingUser.username}`}</span> perderá acesso ao portal. Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="h-9 px-4 rounded-full bg-white border border-[#DCE7E5] text-xs font-bold text-[#465B5E] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deletingLoading}
                className="h-9 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {deletingLoading ? 'Excluindo...' : 'Confirmar Exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
