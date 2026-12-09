/**
 * Testes de src/lib/users.ts — política de senha e troca obrigatória (P1-4).
 *
 * Os testes apontam USERS_FILE para um arquivo temporário, para nunca tocar
 * no arquivo real (data/users.json).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authenticateUser,
  changeUserPassword,
  createUser,
  getDefaultDemoPassword,
  getUsers,
  validateStrongPassword,
} from '@/lib/users';

let tmpDir = '';

beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'goverdoc-users-'));
  process.env.USERS_FILE = join(tmpDir, 'users.json');
});

afterAll(() => {
  delete process.env.USERS_FILE;
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('P1-4: seed do admin e troca obrigatória de senha', () => {
  it('semeia admin com mustChangePassword e sem a senha conhecida', () => {
    const admin = getUsers().find((u) => u.username === 'admin');
    expect(admin).toBeDefined();
    expect(admin!.role).toBe('ADMIN');
    expect(admin!.mustChangePassword).toBe(true);
    // A senha semeada NÃO é a conhecida: login com admin123 falha.
    expect(authenticateUser('admin', 'admin123')).toBeNull();
  });

  it('validateStrongPassword rejeita triviais, curtas e sem letra ou dígito', () => {
    for (const weak of [
      'admin123',
      'abc123',
      'abcdefgh',
      '12345678',
      'password1',
      'Goverdo',
    ]) {
      expect(() => validateStrongPassword(weak)).toThrow();
    }
    expect(() => validateStrongPassword('SenhaForte123')).not.toThrow();
  });

  it('getDefaultDemoPassword não devolve o literal conhecido', () => {
    const pwd = getDefaultDemoPassword();
    expect(pwd).not.toBe('Goverdoc@Demo2026');
    expect(pwd.length).toBeGreaterThanOrEqual(8);
  });

  it('changeUserPassword valida senha atual e limpa a flag', () => {
    const created = createUser({
      username: 'analista.teste',
      name: 'Analista Teste',
      role: 'ANALISTA',
      password: 'Temporaria123',
    });
    expect(created.mustChangePassword).toBe(true);

    expect(() =>
      changeUserPassword(created.id, 'SenhaErrada123', 'NovaSenha123')
    ).toThrow('A senha atual informada está incorreta.');
    expect(() => changeUserPassword(created.id, 'Temporaria123', 'fraca')).toThrow();

    const changed = changeUserPassword(created.id, 'Temporaria123', 'NovaSenha123');
    expect(changed.mustChangePassword).toBe(false);
    expect(authenticateUser('analista.teste', 'NovaSenha123')).not.toBeNull();
    expect(authenticateUser('analista.teste', 'Temporaria123')).toBeNull();
  });
});
