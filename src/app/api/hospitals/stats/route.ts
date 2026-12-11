import { NextResponse } from 'next/server';
import { getData } from '@/lib/storage';
import { executeQuery } from '@/lib/oracle';
import { normalizePeriodFilter } from '@/lib/period';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

/** Extrai `message` de um erro desconhecido sem assumir que é instância de Error. */
function getErrorMessage(error: unknown): unknown {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return (error as { message: unknown }).message;
  }
  return undefined;
}

export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const hospitalId = searchParams.get('id');
  const force = searchParams.get('force') === 'true';
  const version = (searchParams.get('version') || 'V2').toUpperCase();
  const isV3 = version === 'V3';
  const period = normalizePeriodFilter({
    days: searchParams.get('days'),
    startDate: searchParams.get('startDate'),
    endDate: searchParams.get('endDate'),
  });

  if (!hospitalId) {
    return NextResponse.json({ error: 'Hospital ID is required' }, { status: 400 });
  }

  const data = await getData();
  const { connection: activeConn } = resolveSessionConnection(auth.session, data);

  if (!activeConn) {
    return NextResponse.json({ 
      error: 'Nenhuma conexao ativa encontrada para esta sessao.' 
    }, { status: 400 });
  }

  try {
    const rawQueries = isV3 && data.hospitalQueriesV3
      ? data.hospitalQueriesV3
      : data.hospitalQueries;

    let kpisQuery = rawQueries?.kpis || '';
    let detailQuery = rawQueries?.detailTable || '';
    let top5Query = rawQueries?.top5 || '';
    let totalQuery = (isV3 && data.kpiQueriesV3?.total)
      ? data.kpiQueriesV3.total
      : data.kpiQueries?.total;

    // Se for V3 e nao houver queries explicitas, aplica transformacoes de schema e tipos
    if (isV3 && !data.hospitalQueriesV3) {
      kpisQuery = kpisQuery.replace(/DBAMV\.EDITOR_DOCUMENTO/gi, 'EDITOR.EDITOR_DOCUMENTO');
      detailQuery = detailQuery
        .replace(/DBAMV\.EDITOR_DOCUMENTO/gi, 'EDITOR.EDITOR_DOCUMENTO')
        .replace(/DBAMV\.EDITOR_VERSAO_DOCUMENTO WHERE SN_ATIVO = 'S'/gi, "EDITOR.EDITOR_VERSAO_DOCUMENTO WHERE SN_PUBLICADO = 1");
      top5Query = top5Query.replace(/DBAMV\.EDITOR_DOCUMENTO/gi, 'EDITOR.EDITOR_DOCUMENTO');
    }

    // Protecao contra ORA-01722: PEC.CD_DOCUMENTO pode conter valores nao numericos no Oracle
    const fixTypes = (sql: string) => {
      return sql
        .replace(/ED\.CD_DOCUMENTO\s*=\s*PEC\.CD_DOCUMENTO/gi, 'TO_CHAR(ED.CD_DOCUMENTO) = TO_CHAR(PEC.CD_DOCUMENTO)')
        .replace(/PEC\.CD_DOCUMENTO\s*=\s*ED\.CD_DOCUMENTO/gi, 'TO_CHAR(PEC.CD_DOCUMENTO) = TO_CHAR(ED.CD_DOCUMENTO)')
        .replace(/V\.CD_DOCUMENTO\s*=\s*ED\.CD_DOCUMENTO/gi, 'TO_CHAR(V.CD_DOCUMENTO) = TO_CHAR(ED.CD_DOCUMENTO)')
        .replace(/SN_PUBLICADO\s*=\s*'S'/gi, 'SN_PUBLICADO = 1');
    };

    kpisQuery = fixTypes(kpisQuery);
    detailQuery = fixTypes(detailQuery);
    top5Query = fixTypes(top5Query);
    if (totalQuery) totalQuery = fixTypes(totalQuery);

    const numericHospitalId = isNaN(Number(hospitalId)) ? hospitalId : Number(hospitalId);

    // totalQuery ausente vira '' e cai no mesmo erro read-only que undefined gerava em executeQuery
    const [kpisRes, detailRes, top5Res, globalRes] = await Promise.all([
      executeQuery(activeConn, kpisQuery, { ID: numericHospitalId }, { ttlSeconds: 600, forceRefresh: force, period }),
      executeQuery(activeConn, detailQuery, { ID: numericHospitalId }, { ttlSeconds: 600, forceRefresh: force, period }),
      executeQuery(activeConn, top5Query, { ID: numericHospitalId }, { ttlSeconds: 600, forceRefresh: force, period }),
      executeQuery(activeConn, totalQuery ?? '', {}, { ttlSeconds: 600, forceRefresh: force, period })
    ]);

    const result = {
      kpis: kpisRes[0] || {},
      details: detailRes || [],
      top5: top5Res || [],
      globalTotal: globalRes[0]?.TOTAL_GERAL_PREENCHIDO || 0,
      versionApplied: isV3 ? 'V3' : 'V2'
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching hospital stats:', error);
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}