import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guard';
import { queryAuditLogs } from '@/lib/audit-log';

export const dynamic = 'force-dynamic';

/**
 * Consulta ao log de auditoria (LGPD). Restrita a ADMIN: os eventos registram
 * quem revelou texto clínico, quando e com qual motivo, e não devem ser
 * visíveis a analistas comuns.
 *
 * Filtros (query string): action, actorId, resourceRef, from, to, limit
 * (máx. 200), offset.
 */
export async function GET(request: Request) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(request.url);
  const limitRaw = Number(url.searchParams.get('limit') ?? '50');
  const offsetRaw = Number(url.searchParams.get('offset') ?? '0');

  try {
    const { entries, total } = await queryAuditLogs({
      action: url.searchParams.get('action') || undefined,
      actorId: url.searchParams.get('actorId') || undefined,
      resourceRef: url.searchParams.get('resourceRef') || undefined,
      from: url.searchParams.get('from') || undefined,
      to: url.searchParams.get('to') || undefined,
      limit: Number.isFinite(limitRaw) ? limitRaw : 50,
      offset: Number.isFinite(offsetRaw) ? offsetRaw : 0,
    });

    return NextResponse.json({
      entries,
      total,
      limit: Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 50)),
      offset: Math.max(0, Number.isFinite(offsetRaw) ? offsetRaw : 0),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao consultar o log de auditoria.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
