import { NextResponse } from 'next/server';
import { changeUserPassword, getUsers } from '@/lib/users';
import { checkRateLimit, clearRateLimit, getClientIp, recordRateLimitHit } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const CHANGE_MAX_ATTEMPTS = 10;
const RATE_WINDOW_MS = 15 * 60 * 1000;

/**
 * Troca a senha do próprio usuário sem sessão ativa. Usado pelo fluxo de
 * troca obrigatória no primeiro login (flag `mustChangePassword`): o usuário
 * prova a senha atual e define uma senha forte; só depois o login emite sessão.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const ip = getClientIp(request);
    const identifier = String(body.username || '').trim().toLowerCase();
    const rateKey = `${ip}:${identifier || 'anon'}`;
    const rateCheck = checkRateLimit('change-password', rateKey, CHANGE_MAX_ATTEMPTS);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Muitas tentativas de troca de senha. Tente novamente em ${Math.ceil(
            rateCheck.retryAfterSeconds / 60
          )} minuto(s).`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!identifier || !currentPassword || !newPassword) {
      return NextResponse.json(
        { error: 'Informe o usuário, a senha atual e a nova senha.' },
        { status: 400 }
      );
    }

    const found = getUsers().find(
      (u) =>
        u.username.toLowerCase() === identifier ||
        (u.email && u.email.toLowerCase() === identifier)
    );
    if (!found || !found.active || found.pendingApproval) {
      recordRateLimitHit('change-password', rateKey, RATE_WINDOW_MS);
      return NextResponse.json(
        { error: 'Usuário não encontrado ou conta inativa.' },
        { status: 401 }
      );
    }

    try {
      const user = changeUserPassword(found.id, currentPassword, newPassword);
      clearRateLimit('change-password', rateKey);
      return NextResponse.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          name: user.name,
          role: user.role,
          prdApproved: user.prdApproved,
        },
      });
    } catch (validationErr: unknown) {
      recordRateLimitHit('change-password', rateKey, RATE_WINDOW_MS);
      const msg =
        validationErr instanceof Error
          ? validationErr.message
          : 'Não foi possível trocar a senha.';
      // Senha atual incorreta e senha fraca retornam 400/401 sem distinguir
      // o motivo para não vazar informação de enumeração.
      const status = msg === 'A senha atual informada está incorreta.' ? 401 : 400;
      return NextResponse.json({ error: msg }, { status });
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao trocar a senha.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
