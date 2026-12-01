import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type UserRole = 'ADMIN' | 'ANALISTA';

export interface AppUser {
  id: string;
  username: string;
  email?: string;
  organization?: string;
  name: string;
  role: UserRole;
  prdApproved: boolean;
  active: boolean;
  pendingApproval?: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicAppUser = Omit<AppUser, 'passwordHash'>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getDefaultDemoPassword(): string {
  return process.env.DEFAULT_DEMO_PASSWORD?.trim() || 'Goverdoc@Demo2026';
}

function getUsersFilePath(): string {
  return path.join(process.cwd(), 'data', 'users.json');
}

function ensureDataDir() {
  const dir = path.dirname(getUsersFilePath());
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

function buildSeedUsers(): AppUser[] {
  const now = new Date().toISOString();
  const envAdminPass = process.env.DEFAULT_ADMIN_PASSWORD?.trim();
  if (!envAdminPass && process.env.NODE_ENV === 'production') {
    console.warn(
      '[Users] DEFAULT_ADMIN_PASSWORD não configurada; usuário admin inicial criado com senha padrão. Altere imediatamente após o primeiro login.'
    );
  }
  const adminPassword = envAdminPass || 'admin123';
  const users: AppUser[] = [
    {
      id: 'usr-admin-seed',
      username: 'admin',
      email: 'admin@goverdoc.local',
      name: 'Administrador Goverdoc',
      role: 'ADMIN',
      prdApproved: true,
      active: true,
      passwordHash: hashPassword(adminPassword),
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Conta demo padrão semeada apenas fora de produção para evitar credenciais conhecidas em PRD
  if (process.env.NODE_ENV !== 'production') {
    users.push({
      id: 'usr-analista-seed',
      username: 'analista',
      email: 'demo@goverdoc.local',
      name: 'Analista Demonstração',
      role: 'ANALISTA',
      prdApproved: false,
      active: true,
      passwordHash: hashPassword(getDefaultDemoPassword()),
      createdAt: now,
      updatedAt: now,
    });
  }

  return users;
}

function normalizeUserRecord(user: AppUser): AppUser {
  const role: UserRole = user.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA';
  return {
    ...user,
    role,
    email: user.email ? String(user.email).trim().toLowerCase() : undefined,
    organization: user.organization ? String(user.organization).trim() : undefined,
    prdApproved: role === 'ADMIN' ? true : Boolean(user.prdApproved),
    active: user.active !== undefined ? Boolean(user.active) : true,
    pendingApproval: Boolean(user.pendingApproval),
  };
}

function saveUsers(users: AppUser[]) {
  ensureDataDir();
  const filePath = getUsersFilePath();
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

export function getUsers(): AppUser[] {
  ensureDataDir();
  const filePath = getUsersFilePath();

  if (!fs.existsSync(filePath)) {
    const seed = buildSeedUsers();
    saveUsers(seed);
    return seed;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    if (!raw) {
      const seed = buildSeedUsers();
      saveUsers(seed);
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const seed = buildSeedUsers();
      saveUsers(seed);
      return seed;
    }
    return (parsed as AppUser[]).map(normalizeUserRecord);
  } catch (err) {
    console.error('[Users] Erro ao ler users.json:', err);
    return buildSeedUsers();
  }
}

export function toPublicUser(user: AppUser): PublicAppUser {
  const n = normalizeUserRecord(user);
  return {
    id: n.id,
    username: n.username,
    ...(n.email ? { email: n.email } : {}),
    ...(n.organization ? { organization: n.organization } : {}),
    name: n.name,
    role: n.role,
    prdApproved: n.prdApproved,
    active: n.active,
    ...(n.pendingApproval ? { pendingApproval: true } : {}),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

export function getPublicUsers(): PublicAppUser[] {
  return getUsers().map(toPublicUser);
}

export function getUserById(id: string): AppUser | null {
  if (!id) return null;
  const found = getUsers().find((u) => u.id === id);
  return found ? normalizeUserRecord(found) : null;
}

export function authenticateUser(identifier: string, password: string): PublicAppUser | null {
  const normalized = String(identifier || '').trim().toLowerCase();
  if (!normalized || !password) return null;

  const users = getUsers();
  const found = users.find(
    (u) =>
      u.username.toLowerCase() === normalized ||
      (u.email && u.email.toLowerCase() === normalized)
  );
  if (!found || !found.active || found.pendingApproval) return null;

  if (!verifyPassword(password, found.passwordHash)) {
    return null;
  }

  return toPublicUser(found);
}

export function createDemoAccessRequest(input: {
  name: string;
  email: string;
  organization?: string;
}): { created: boolean; user?: PublicAppUser } {
  const name = String(input.name || '').trim().slice(0, 100);
  const email = String(input.email || '').trim().toLowerCase();
  const organization = input.organization ? String(input.organization).trim().slice(0, 100) : '';

  if (name.length < 2) {
    throw new Error('Informe seu nome completo (mínimo 2 caracteres).');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new Error('Informe um endereço de e-mail corporativo válido.');
  }

  const users = getUsers();
  const existing = users.find(
    (u) =>
      u.username.toLowerCase() === email ||
      (u.email && u.email.toLowerCase() === email)
  );
  if (existing) {
    // Evita enumeracao de contas ou alteracao indevida em usuario existente
    return { created: false };
  }

  const now = new Date().toISOString();
  const created: AppUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    username: email,
    email,
    ...(organization ? { organization } : {}),
    name,
    role: 'ANALISTA',
    prdApproved: false,
    active: false,
    pendingApproval: true,
    passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
    createdAt: now,
    updatedAt: now,
  };

  saveUsers([...users, created]);
  return { created: true, user: toPublicUser(created) };
}

export function approvePendingUser(
  id: string,
  options: { prdApproved?: boolean; password?: string } = {}
): { user: PublicAppUser; assignedPassword: string } {
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) {
    throw new Error('Solicitação de usuário não encontrada.');
  }

  const assignedPassword = options.password?.trim() || getDefaultDemoPassword();
  if (assignedPassword.length < 6) {
    throw new Error('A senha atribuída deve possuir ao menos 6 caracteres.');
  }

  const current = users[idx];
  const updated: AppUser = {
    ...current,
    role: current.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA',
    prdApproved: current.role === 'ADMIN' ? true : Boolean(options.prdApproved),
    active: true,
    pendingApproval: false,
    passwordHash: hashPassword(assignedPassword),
    updatedAt: new Date().toISOString(),
  };

  const nextList = [...users];
  nextList[idx] = updated;
  saveUsers(nextList);
  return { user: toPublicUser(updated), assignedPassword };
}

export function createUser(input: {
  username?: string;
  email?: string;
  name: string;
  password: string;
  role: UserRole;
  prdApproved?: boolean;
  active?: boolean;
}): PublicAppUser {
  const emailRaw = input.email !== undefined ? String(input.email).trim().toLowerCase() : '';
  const usernameRaw = input.username !== undefined ? String(input.username).trim().toLowerCase() : '';
  const username = usernameRaw || emailRaw;
  const name = String(input.name || '').trim();
  const password = String(input.password || '');
  const role: UserRole = input.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA';
  const prdApproved = role === 'ADMIN' ? true : Boolean(input.prdApproved);

  if (emailRaw && !EMAIL_REGEX.test(emailRaw)) {
    throw new Error('Informe um endereço de e-mail válido.');
  }
  if (!username || username.length < 3) {
    throw new Error('Informe um e-mail válido ou login com ao menos 3 caracteres.');
  }
  if (!/^[a-z0-9._@+-]+$/.test(username)) {
    throw new Error('O login deve conter apenas letras minúsculas, números ou os caracteres . _ @ + -');
  }
  if (!name) {
    throw new Error('O nome completo é obrigatório.');
  }
  if (!password || password.length < 6) {
    throw new Error('A senha deve possuir ao menos 6 caracteres.');
  }

  const users = getUsers();
  if (users.some((u) => u.username.toLowerCase() === username || (u.email && u.email.toLowerCase() === username))) {
    throw new Error(`Já existe um usuário cadastrado com o login "${username}".`);
  }
  if (emailRaw && users.some((u) => (u.email && u.email.toLowerCase() === emailRaw) || u.username.toLowerCase() === emailRaw)) {
    throw new Error(`Já existe um usuário cadastrado com o e-mail "${emailRaw}".`);
  }

  const now = new Date().toISOString();
  const created: AppUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    username,
    ...(emailRaw ? { email: emailRaw } : {}),
    name,
    role,
    prdApproved,
    active: input.active !== undefined ? Boolean(input.active) : true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };

  saveUsers([...users, created]);
  return toPublicUser(created);
}

export function updateUser(
  id: string,
  input: {
    email?: string;
    name?: string;
    role?: UserRole;
    prdApproved?: boolean;
    active?: boolean;
    password?: string;
  }
): PublicAppUser {
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) {
    throw new Error('Usuário não encontrado.');
  }

  const current = users[idx];
  const nextRole: UserRole = input.role ? (input.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA') : current.role;
  const nextActive = input.active !== undefined ? Boolean(input.active) : current.active;
  const nextPrdApproved =
    nextRole === 'ADMIN'
      ? true
      : input.prdApproved !== undefined
        ? Boolean(input.prdApproved)
        : current.prdApproved;

  let nextEmail = current.email;
  if (input.email !== undefined) {
    const emailClean = String(input.email).trim().toLowerCase();
    if (emailClean && !EMAIL_REGEX.test(emailClean)) {
      throw new Error('Informe um endereço de e-mail válido.');
    }
    if (
      emailClean &&
      users.some(
        (u) =>
          u.id !== id &&
          ((u.email && u.email.toLowerCase() === emailClean) || u.username.toLowerCase() === emailClean)
      )
    ) {
      throw new Error(`Já existe outro usuário utilizando o e-mail "${emailClean}".`);
    }
    nextEmail = emailClean || undefined;
  }

  // Impedir remoção/desativação do último administrador ativo
  if (current.role === 'ADMIN' && (nextRole !== 'ADMIN' || !nextActive)) {
    const remainingActiveAdmins = users.filter(
      (u) => u.id !== id && u.role === 'ADMIN' && u.active
    ).length;
    if (remainingActiveAdmins === 0) {
      throw new Error('Não é possível rebaixar ou desativar o único administrador ativo do sistema.');
    }
  }

  if (input.password && input.password.length > 0 && input.password.length < 6) {
    throw new Error('A nova senha deve possuir ao menos 6 caracteres.');
  }

  const updated: AppUser = {
    ...current,
    email: nextEmail,
    name: input.name !== undefined ? String(input.name).trim() || current.name : current.name,
    role: nextRole,
    prdApproved: nextPrdApproved,
    active: nextActive,
    pendingApproval: nextActive ? false : current.pendingApproval,
    passwordHash: input.password && input.password.length >= 6 ? hashPassword(input.password) : current.passwordHash,
    updatedAt: new Date().toISOString(),
  };

  const nextList = [...users];
  nextList[idx] = updated;
  saveUsers(nextList);
  return toPublicUser(updated);
}

export function deleteUser(id: string, requesterUserId?: string): void {
  if (requesterUserId && id === requesterUserId) {
    throw new Error('Você não pode excluir o usuário que está atualmente conectado.');
  }

  const users = getUsers();
  const target = users.find((u) => u.id === id);
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }

  if (target.role === 'ADMIN' && target.active) {
    const otherActiveAdmins = users.filter(
      (u) => u.id !== id && u.role === 'ADMIN' && u.active
    ).length;
    if (otherActiveAdmins === 0) {
      throw new Error('Não é possível excluir o único administrador ativo do sistema.');
    }
  }

  const nextList = users.filter((u) => u.id !== id);
  saveUsers(nextList);
}
