import { NextResponse } from 'next/server';
import { getData, INITIAL_DATA } from '@/lib/storage';
import { executeQuery } from '@/lib/oracle';
import { normalizePeriodFilter } from '@/lib/period';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');
  const version = searchParams.get('version') || 'V2';
  const force = searchParams.get('force') === 'true';
  const period = normalizePeriodFilter({
    days: searchParams.get('days'),
    startDate: searchParams.get('startDate'),
    endDate: searchParams.get('endDate'),
  });
  
  const data = await getData();
  const { connection: activeConn } = resolveSessionConnection(auth.session, data);
  
  if (!activeConn) {
    return NextResponse.json({ 
      error: 'Nenhuma conexão ativa encontrada para esta sessão.' 
    }, { status: 400 });
  }

  try {
    const analyticQueriesBase = version === 'V3' ? (data.analyticQueriesV3 || data.analyticQueries) : data.analyticQueries;
    const analyticQueries = analyticQueriesBase || INITIAL_DATA.analyticQueries;
    const enabledQueries = data.enabledQueries || {};
    
    if (!analyticQueries) {
      return NextResponse.json({ error: 'Configuração de queries analíticas não encontrada' }, { status: 500 });
    }

    const safeExecute = async (conn: any, sql: string, queryKey?: string, fallbackRows: any[] = []): Promise<any> => {
      // Se a query estiver desativada, não executa
      if (queryKey && enabledQueries[queryKey] === false) {
        return fallbackRows;
      }

      if (!sql || sql.trim() === '' || sql === 'SELECT * FROM DUAL') {
        return fallbackRows;
      }
      return executeQuery(conn, sql, {}, { ttlSeconds: 900, forceRefresh: force, period });
    };

    // Consultas individuais para economizar recursos e permitir refresh granular
    if (type) {
      let result: any;
      switch (type) {
        case 'top10': result = await safeExecute(activeConn, analyticQueries.top10, 'top10'); break;
        case 'idle': result = await safeExecute(activeConn, analyticQueries.idle, 'idle'); break;
        case 'catalogTotals': result = await safeExecute(activeConn, analyticQueries.catalogTotals, 'catalogTotals', [{ TOTAL_TEMPLATES: null }]); break;
        case 'volume3m': 
          const volRes = await safeExecute(activeConn, analyticQueries.volume3m, 'volume3m', [{ TOTAL: 0 }]) as any[];
          result = (Array.isArray(volRes) && volRes[0]) ? (volRes[0][Object.keys(volRes[0])[0]] ?? 0) : 0;
          break;
        case 'unitAdherence': result = await safeExecute(activeConn, analyticQueries.unitAdherence, 'unitAdherence'); break;
        case 'unitInactivity': result = await safeExecute(activeConn, analyticQueries.unitInactivity, 'unitInactivity'); break;
        case 'volumeTurno': result = await safeExecute(activeConn, analyticQueries.volumeTurno, 'volumeTurno'); break;
        case 'slaAssinatura': result = await safeExecute(activeConn, analyticQueries.slaAssinatura, 'slaAssinatura'); break;
        default: return NextResponse.json({ error: 'Tipo inválido' }, { status: 400 });
      }
      return NextResponse.json({ [type]: result });
    }

    // Execução total (comportamento original)
    const [top10Res, idleRes, catalogTotalsRes, volume3mRes, adherenceRes, inactivityRes, turnoRes, slaRes] = await Promise.all([
      safeExecute(activeConn, analyticQueries.top10, 'top10'),
      safeExecute(activeConn, analyticQueries.idle, 'idle'),
      safeExecute(activeConn, analyticQueries.catalogTotals, 'catalogTotals', [{ TOTAL_TEMPLATES: null }]),
      safeExecute(activeConn, analyticQueries.volume3m, 'volume3m', [{ TOTAL: 0 }]),
      safeExecute(activeConn, analyticQueries.unitAdherence, 'unitAdherence'),
      safeExecute(activeConn, analyticQueries.unitInactivity, 'unitInactivity'),
      safeExecute(activeConn, analyticQueries.volumeTurno, 'volumeTurno'),
      safeExecute(activeConn, analyticQueries.slaAssinatura, 'slaAssinatura')
    ]);

    return NextResponse.json({
      top10: top10Res || [],
      idle: idleRes || [],
      catalogTotals: (Array.isArray(catalogTotalsRes) && catalogTotalsRes[0]) ? catalogTotalsRes[0] : { TOTAL_TEMPLATES: null },
      volume3m: (Array.isArray(volume3mRes) && volume3mRes[0]) ? ((volume3mRes as any[])[0][Object.keys((volume3mRes as any[])[0])[0]] ?? 0) : 0,
      unitAdherence: adherenceRes || [],
      unitInactivity: inactivityRes || [],
      volumeTurno: turnoRes || [],
      slaAssinatura: (Array.isArray(slaRes) && slaRes[0]) ? slaRes[0] : (slaRes || {}),
    });
  } catch (error: any) {
    console.error('Erro ao buscar Analytics do Dashboard:', error);
    return NextResponse.json({ 
      error: error.message || 'Erro ao processar análises',
    }, { status: 500 });
  }
}
