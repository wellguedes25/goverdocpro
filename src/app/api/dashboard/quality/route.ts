import { NextResponse } from 'next/server';
import { getData } from '@/lib/storage';
import { executeQuery, type OracleRow } from '@/lib/oracle';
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

const getGlobalSlaQuery = (version: string) => {
  const schema = version === 'V3' ? 'EDITOR.EDITOR_DOCUMENTO' : 'DBAMV.EDITOR_DOCUMENTO';
  const joinCondition = version === 'V3'
    ? 'TO_CHAR(ED.CD_DOCUMENTO) = TO_CHAR(PEC.CD_DOCUMENTO)'
    : 'ED.CD_DOCUMENTO = PEC.CD_DOCUMENTO';

  return `
  SELECT 
      CASE 
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 2 THEN '0-2h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 6 THEN '2-6h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 12 THEN '6-12h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 24 THEN '12-24h'
          ELSE 'Mais de 24h'
      END AS FAIXA_SLA,
      COUNT(1) AS TOTAL
  FROM 
      DBAMV.PW_DOCUMENTO_CLINICO PDC
  JOIN 
      DBAMV.PW_EDITOR_CLINICO PEC ON PEC.CD_DOCUMENTO_CLINICO = PDC.CD_DOCUMENTO_CLINICO
  JOIN 
      ${schema} ED ON ${joinCondition}
  JOIN 
      DBAMV.ATENDIME A ON A.CD_ATENDIMENTO = PDC.CD_ATENDIMENTO
  WHERE 
      A.CD_MULTI_EMPRESA IN (/* DYNAMIC_HOSPITALS_IN */)
      AND PDC.TP_STATUS = 'ASSINADO'
      AND ED.CD_TIPO_ITEM = 13
      AND PDC.DH_CRIACAO >= TRUNC(SYSDATE) - /* DYNAMIC_PERIOD_DAYS */
  GROUP BY 
      CASE 
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 2 THEN '0-2h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 6 THEN '2-6h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 12 THEN '6-12h'
          WHEN (PDC.DH_FECHAMENTO - PDC.DH_CRIACAO) * 24 <= 24 THEN '12-24h'
          ELSE 'Mais de 24h'
      END
  `;
};

export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const force = searchParams.get('force') === 'true';
  const version = searchParams.get('version') || 'V2';
  const period = normalizePeriodFilter({
    days: searchParams.get('days'),
    startDate: searchParams.get('startDate'),
    endDate: searchParams.get('endDate'),
  });

  const data = await getData();
  const { connection: activeConn } = resolveSessionConnection(auth.session, data);

  if (!activeConn) {
    return NextResponse.json({ error: 'Nenhuma conexão ativa.' }, { status: 400 });
  }

  try {
    const query = getGlobalSlaQuery(version);
    const slaRes = await executeQuery(activeConn, query, {}, { ttlSeconds: 600, forceRefresh: force, period });
    const slaRows: OracleRow[] = Array.isArray(slaRes) ? slaRes : [];

    // Calcular SLA Global (< 24h)
    const totalSigned = slaRows.reduce((acc, r) => acc + Number(r.TOTAL), 0);
    const within24h = slaRows
      .filter((r) => r.FAIXA_SLA !== 'Mais de 24h')
      .reduce((acc, r) => acc + Number(r.TOTAL), 0);
    const slaPercent = totalSigned > 0 ? ((within24h / totalSigned) * 100).toFixed(1) : '100.0';

    return NextResponse.json({
      sla24h: slaPercent,
      faixas: slaRows,
      versionApplied: version
    });
  } catch (error) {
    console.error('Error in global quality:', error);
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
