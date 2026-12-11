import { NextResponse } from 'next/server';
import { getData, type DbConnection } from '@/lib/storage';
import { executeQuery, type OracleRow } from '@/lib/oracle';
import { getPeriodCacheKey, normalizePeriodFilter } from '@/lib/period';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

// Cache simples em memória para evitar sobrecarga no Oracle em requisições paralelas
declare global {
  var dashboardCache: Map<string, unknown> | undefined;
}

interface DashboardCacheEntry {
  timestamp: number;
  data: unknown;
}

function getDashboardCache(): Map<string, unknown> {
  if (!globalThis.dashboardCache) {
    globalThis.dashboardCache = new Map();
  }
  return globalThis.dashboardCache;
}

function isDashboardCacheEntry(value: unknown): value is DashboardCacheEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    'timestamp' in value &&
    typeof (value as { timestamp: unknown }).timestamp === 'number' &&
    'data' in value
  );
}

type DashboardStatsResponse =
  | { totalRaw: string; assinadosRaw: string; assinadosPercent: string }
  | { prod24h: string }
  | { total: string }
  | { value: unknown }
  | {
      total: string;
      prod24h: string;
      assinadosRaw: string;
      totalRaw: string;
      assinadosPercent: string;
      status: string;
    };

/** Extrai `message` de um erro desconhecido sem assumir que é instância de Error. */
function getErrorMessage(error: unknown): unknown {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return (error as { message: unknown }).message;
  }
  return undefined;
}

getDashboardCache();

const CACHE_TTL = 60 * 1000; // 1 minuto

export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'all';
  const force = searchParams.get('force') === 'true';
  const version = searchParams.get('version') || 'V2';
  const period = normalizePeriodFilter({
    days: searchParams.get('days'),
    startDate: searchParams.get('startDate'),
    endDate: searchParams.get('endDate'),
  });

  const data = await getData();
  const { connection: activeConn, isDemo } = resolveSessionConnection(auth.session, data);

  if (!activeConn) {
    return NextResponse.json({
      error: 'Nenhuma conexão ativa encontrada para esta sessão.'
    }, { status: 400 });
  }

  const cacheKey = `${activeConn.id}_${type}_${version}_${getPeriodCacheKey(period)}`;

  // Verifica cache (se não for force refresh)
  if (!force) {
    const cached = getDashboardCache().get(cacheKey);
    if (isDashboardCacheEntry(cached) && (Date.now() - cached.timestamp < CACHE_TTL)) {
      return NextResponse.json(cached.data);
    }
  }

  try {
    const kpiQueries = version === 'V3' ? (data.kpiQueriesV3 || data.kpiQueries) : data.kpiQueries;
    const enabledQueries = data.enabledQueries || {};

    const safeExecute = async (conn: DbConnection, sql: string, queryKey?: string): Promise<OracleRow[]> => {
      if (queryKey && enabledQueries[queryKey] === false) {
        return [{ TOTAL: 0 }];
      }
      if (!sql || sql.trim() === '') {
        return [{ TOTAL: 0 }];
      }
      return executeQuery(conn, sql, {}, { ttlSeconds: 300, forceRefresh: force, period });
    };

    const getCol = (row: OracleRow | undefined, colName: string): unknown => {
      if (!row) return 0;
      const key = Object.keys(row).find(k => k.replace(/"/g, '').toUpperCase() === colName.toUpperCase());
      return key ? row[key] : 0;
    };

    let responseData: DashboardStatsResponse;

    if (type !== 'all') {
      if (type === 'assinados') {
        const [totalRes, assinadosRes] = await Promise.all([
          safeExecute(activeConn, kpiQueries.total, 'total'),
          safeExecute(activeConn, kpiQueries.assinados, 'assinados')
        ]);
        const total = Number(getCol(totalRes?.[0], 'TOTAL_GERAL_PREENCHIDO') || getCol(totalRes?.[0], 'TOTAL_GERAL') || 0);
        const assinadoVal = Number(getCol(assinadosRes?.[0], 'QTD_ASSINADO') || 0);
        const percent = total > 0 ? ((assinadoVal / total) * 100).toFixed(1) : '0.0';
        
        responseData = { 
          totalRaw: Number(total).toLocaleString('pt-BR'),
          assinadosRaw: Number(assinadoVal).toLocaleString('pt-BR'),
          assinadosPercent: percent + '%'
        };
      } else if (type === 'prod24h') {
        const res = await safeExecute(activeConn, kpiQueries.prod24h, 'prod24h');
        const totalGeral = Number(getCol(res?.[0], 'TOTAL_GERAL') || 0);
        responseData = { prod24h: Number(totalGeral).toLocaleString('pt-BR') };
      } else if (type === 'total') {
        const res = await safeExecute(activeConn, kpiQueries.total, 'total');
        const value = Number(getCol(res?.[0], 'TOTAL_GERAL_PREENCHIDO') || 0);
        responseData = { total: Number(value).toLocaleString('pt-BR') };
      } else {
        const customCard = !isDemo
          ? (data.customCards || []).find(c => String(c.id) === String(type))
          : undefined;
        if (customCard) {
          const res = await safeExecute(activeConn, customCard.query, type);
          const value = res?.[0]?.[Object.keys(res[0])[0]] || 0;
          responseData = { value };
        } else {
          return NextResponse.json({ error: 'Tipo inválido' }, { status: 400 });
        }
      }
    } else {
      const [totalRes, prod24hRes, assinadosRes] = await Promise.all([
        safeExecute(activeConn, kpiQueries.total, 'total'),
        safeExecute(activeConn, kpiQueries.prod24h, 'prod24h'),
        safeExecute(activeConn, kpiQueries.assinados, 'assinados')
      ]);

      const total = Number(getCol(totalRes?.[0], 'TOTAL_GERAL_PREENCHIDO') || 0);
      const prod24h = Number(getCol(prod24hRes?.[0], 'TOTAL_GERAL') || 0);
      const assinadosVal = Number(getCol(assinadosRes?.[0], 'QTD_ASSINADO') || 0);
      const assinaturaPercent = total > 0 ? ((assinadosVal / total) * 100).toFixed(1) : '0.0';

      responseData = {
        total: Number(total).toLocaleString('pt-BR'),
        prod24h: Number(prod24h).toLocaleString('pt-BR'),
        assinadosRaw: Number(assinadosVal).toLocaleString('pt-BR'),
        totalRaw: Number(total).toLocaleString('pt-BR'),
        assinadosPercent: `${assinaturaPercent}%`,
        status: 'Online'
      };
    }

    // Salva no cache
    getDashboardCache().set(cacheKey, {
      timestamp: Date.now(),
      data: responseData
    });

    return NextResponse.json(responseData);
  } catch (error) {
    console.error('Erro ao buscar KPIs:', error);
    return NextResponse.json({ error: getErrorMessage(error) || 'Erro no processamento' }, { status: 500 });
  }
}
