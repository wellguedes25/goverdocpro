import { NextResponse } from 'next/server';
import { getPoolStatus } from '@/lib/oracle';
import { getData } from '@/lib/storage';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const storage = await getData();
    const { connection: activeConn, isDemo } = resolveSessionConnection(auth.session, storage);

    const poolStatus = isDemo
      ? { active: true, alias: 'DEMO_SANDBOX_VIRTUAL', poolMin: 1, poolMax: 1 }
      : activeConn
        ? getPoolStatus(activeConn.id)
        : { active: false };

    return NextResponse.json({
      pool: poolStatus,
      connection: activeConn
        ? { name: activeConn.name, id: activeConn.id, isDemo }
        : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao verificar saúde da conexão.';
    return NextResponse.json(
      { pool: { active: false }, error: message },
      { status: 500 }
    );
  }
}
