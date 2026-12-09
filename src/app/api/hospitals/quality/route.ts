import { NextResponse } from 'next/server';
import { getData } from '@/lib/storage';
import { executeQuery } from '@/lib/oracle';
import { normalizePeriodFilter } from '@/lib/period';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

const DEFAULT_SLA_QUERY = `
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
    DBAMV.ATENDIME A ON A.CD_ATENDIMENTO = PDC.CD_ATENDIMENTO
WHERE 
    A.CD_MULTI_EMPRESA = :ID
    AND PDC.TP_STATUS = 'ASSINADO'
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

export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const hospitalId = searchParams.get('id');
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
    return NextResponse.json({ error: 'Nenhuma conexao ativa encontrada.' }, { status: 400 });
  }

  const force = searchParams.get('force') === 'true';

  try {
    const slaSql = (isV3 && (data as any).analyticQueriesV3?.slaAssinatura)
      ? (data as any).analyticQueriesV3.slaAssinatura
      : (data.analyticQueries?.slaAssinatura || DEFAULT_SLA_QUERY);

    const numericHospitalId = isNaN(Number(hospitalId)) ? hospitalId : Number(hospitalId);
    const binds = /:ID\b/i.test(slaSql) ? { ID: numericHospitalId } : {};

    const slaRes = await executeQuery(activeConn, slaSql, binds, { ttlSeconds: 600, forceRefresh: force, period });

    return NextResponse.json({
      sla: slaRes || [],
      versionApplied: isV3 ? 'V3' : 'V2'
    });
  } catch (error) {
    const err = error as Error;
    console.error('Error fetching quality indicators:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}