import { NextResponse } from 'next/server';
import { executeQuery } from '@/lib/oracle';
import { getData } from '@/lib/storage';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const data = await getData();
  const { connection } = resolveSessionConnection(auth.session, data);

  if (!connection) {
    return NextResponse.json({ error: 'Nenhuma conexão ativa selecionada.' }, { status: 400 });
  }

  try {
    const sql = `SELECT CD_MULTI_EMPRESA, DS_MULTI_EMPRESA AS NM_FANTASIA FROM DBAMV.MULTI_EMPRESAS WHERE SN_ATIVO = 'S' ORDER BY CD_MULTI_EMPRESA`;
    const rows = await executeQuery(connection, sql, {});
    return NextResponse.json({ rows });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao listar empresas.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
