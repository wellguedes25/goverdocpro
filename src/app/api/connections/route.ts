import { NextResponse } from 'next/server';
import { getData, saveData, DbConnection } from '@/lib/storage';
import { clearQueryCache } from '@/lib/cache';
import { resetOraclePool } from '@/lib/oracle';
import { sanitizeAuditOwner } from '@/lib/similarity';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';
import { createSessionToken, SESSION_COOKIE_NAME, SESSION_DURATION_MS } from '@/lib/session';
import {
  DEFAULT_DEMO_HOSPITALS,
  DEMO_AUDIT_DOC_ID,
  DEMO_DOC_MAPPINGS,
  DEMO_REPORT_BASE_URL,
} from '@/lib/demo-mock';
export const dynamic = 'force-dynamic';

function maskConnectionPasswords(data: Awaited<ReturnType<typeof getData>>) {
  const dataToSend = JSON.parse(JSON.stringify(data));
  if (Array.isArray(dataToSend.connections)) {
    dataToSend.connections.forEach((conn: { password?: string }) => {
      if (conn.password) {
        conn.password = '********';
      }
    });
  }
  return dataToSend;
}

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const data = await getData();

  if (auth.session.role !== 'ADMIN') {
    const { connection, isDemo } = resolveSessionConnection(auth.session, data);
    return NextResponse.json({
      activeConnectionId: connection?.id ?? null,
      connections: connection
        ? [
            {
              id: connection.id,
              name: connection.name,
              user: '',
              connectString: '',
              isDemo,
            },
          ]
        : [],
      hospitalsMapping: isDemo ? DEFAULT_DEMO_HOSPITALS : data.hospitalsMapping || [],
      docMappings: isDemo ? DEMO_DOC_MAPPINGS : data.docMappings || [],
      auditDays: data.auditDays,
      auditDocId: isDemo ? DEMO_AUDIT_DOC_ID : data.auditDocId,
      auditSchemaOwner: data.auditSchemaOwner,
      reportBaseUrl: isDemo ? DEMO_REPORT_BASE_URL : data.reportBaseUrl,
      enabledQueries: data.enabledQueries || {},
      cardSettings: data.cardSettings || {},
    });
  }

  const masked = maskConnectionPasswords(data);
  masked.activeConnectionId = auth.session.connectionId || data.activeConnectionId;
  return NextResponse.json(masked);
}

export async function POST(request: Request) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  const body = await request.json();
  const data = await getData();
  let switchedConnection: DbConnection | null = null;

  if (body.type === 'SAVE_CONNECTION') {
    const conn: DbConnection = body.connection;
    const index = data.connections.findIndex(c => c.id === conn.id);
    
    // If the frontend sends back the masked password, recover the real one from disk
    if (conn.password === '********') {
      if (index > -1) {
        conn.password = data.connections[index].password;
      } else {
        conn.password = undefined;
      }
    }
    
    if (index > -1) {
      data.connections[index] = conn;
      await resetOraclePool(conn.id);
    } else {
      data.connections.push(conn);
    }
  } else if (body.type === 'DELETE_CONNECTION') {
    console.log(`[API] Deletando conexão: ${body.id}`);
    const initialCount = data.connections.length;
    data.connections = data.connections.filter(c => c.id !== body.id);
    console.log(`[API] Conexões restantes: ${data.connections.length} (Removidos: ${initialCount - data.connections.length})`);
    if (data.activeConnectionId === body.id) {
        data.activeConnectionId = null;
    }
    clearQueryCache();
    await resetOraclePool(String(body.id));
  } else if (body.type === 'SET_ACTIVE') {
    const targetConn = data.connections.find(c => String(c.id) === String(body.id));
    if (!targetConn) {
      return NextResponse.json({ error: 'Conexão informada não encontrada.' }, { status: 404 });
    }
    data.activeConnectionId = body.id;
    switchedConnection = targetConn;
    clearQueryCache();
  } else if (body.type === 'SAVE_QUERY') {
    data.activeQuery = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_QUERY_V3') {
    data.activeQueryV3 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_PROFILE_QUERY') {
    data.profileQuery = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_PROFILE_QUERY_V3') {
    data.profileQueryV3 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_METADATA_QUERY') {
    data.docMetadataQuery = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_METADATA_QUERY_V3') {
    data.docMetadataQueryV3 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_ACTIONS_QUERY') {
    data.docActionsQuery = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_ACTIONS_QUERY_V3') {
    data.docActionsQueryV3 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_RULES_QUERY') {
    data.docRulesQuery = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_RULES_QUERY_V3') {
    data.docRulesQueryV3 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_CLIENT_PATH') {
    data.oracleClientPath = body.path;
  } else if (body.type === 'SAVE_KPI_TOTAL') {
    data.kpiQueries.total = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_TOTAL_V3') {
    if (!data.kpiQueriesV3) data.kpiQueriesV3 = { total: '', prod24h: '', assinados: '' };
    data.kpiQueriesV3.total = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_24H') {
    data.kpiQueries.prod24h = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_24H_V3') {
    if (!data.kpiQueriesV3) data.kpiQueriesV3 = { total: '', prod24h: '', assinados: '' };
    data.kpiQueriesV3.prod24h = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_ASSINADOS') {
    data.kpiQueries.assinados = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_ASSINADOS_V3') {
    if (!data.kpiQueriesV3) data.kpiQueriesV3 = { total: '', prod24h: '', assinados: '' };
    data.kpiQueriesV3.assinados = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_TOP10') {
    data.analyticQueries.top10 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_TOP10_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.top10 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_IDLE') {
    data.analyticQueries.idle = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_IDLE_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.idle = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_VOLUME3M') {
    data.analyticQueries.volume3m = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_VOLUME3M_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.volume3m = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_UNIT_ADHERENCE') {
    data.analyticQueries.unitAdherence = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_UNIT_ADHERENCE_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.unitAdherence = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_UNIT_INACTIVITY') {
    data.analyticQueries.unitInactivity = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_UNIT_INACTIVITY_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.unitInactivity = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_VOLUME_TURNO') {
    data.analyticQueries.volumeTurno = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_VOLUME_TURNO_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.volumeTurno = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_SLA_ASSINATURA') {
    data.analyticQueries.slaAssinatura = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_KPI_SLA_ASSINATURA_V3') {
    if (!data.analyticQueriesV3) data.analyticQueriesV3 = { ...data.analyticQueries };
    data.analyticQueriesV3.slaAssinatura = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_KPIS') {
    if (!data.hospitalQueries) data.hospitalQueries = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueries.kpis = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_KPIS_V3') {
    if (!data.hospitalQueriesV3) data.hospitalQueriesV3 = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueriesV3.kpis = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_DETAIL') {
    if (!data.hospitalQueries) data.hospitalQueries = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueries.detailTable = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_DETAIL_V3') {
    if (!data.hospitalQueriesV3) data.hospitalQueriesV3 = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueriesV3.detailTable = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_TOP5') {
    if (!data.hospitalQueries) data.hospitalQueries = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueries.top5 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITAL_TOP5_V3') {
    if (!data.hospitalQueriesV3) data.hospitalQueriesV3 = { kpis: '', detailTable: '', top5: '' };
    data.hospitalQueriesV3.top5 = body.query;
    clearQueryCache();
  } else if (body.type === 'SAVE_DOC_MAPPINGS') {
    data.docMappings = Array.isArray(body.mappings) ? body.mappings : [];
    const mappedIds = data.docMappings
      .map((m) => String(m.id ?? '').trim())
      .filter(Boolean);
    data.auditDocId = mappedIds.length > 0 ? mappedIds.join(',') : '0';
  } else if (body.type === 'SAVE_REPORT_URL') {
    data.reportBaseUrl = body.url;
  } else if (body.type === 'SAVE_AUDIT_PARAMS') {
    if (body.auditDays !== undefined) data.auditDays = Number(body.auditDays);
    if (body.auditDocId !== undefined) data.auditDocId = body.auditDocId;
    if (body.auditSchemaOwner !== undefined) {
      data.auditSchemaOwner = sanitizeAuditOwner(body.auditSchemaOwner);
    }
    clearQueryCache();
  } else if (body.type === 'SAVE_HOSPITALS_MAPPING') {
    data.hospitalsMapping = body.hospitalsMapping;
    clearQueryCache();
  }

  if (body.enabledQueries) {
    data.enabledQueries = { ...data.enabledQueries, ...body.enabledQueries };
  }
  if (body.cardSettings) {
    data.cardSettings = { ...data.cardSettings, ...body.cardSettings };
  }

  await saveData(data);
  const masked = maskConnectionPasswords(data);
  masked.activeConnectionId = switchedConnection
    ? switchedConnection.id
    : auth.session.connectionId || data.activeConnectionId;

  const response = NextResponse.json(masked);
  if (switchedConnection) {
    const refreshedToken = await createSessionToken({
      userId: auth.session.userId,
      username: auth.session.username,
      email: auth.session.email,
      userName: auth.session.userName,
      role: auth.session.role,
      prdApproved: true,
      connectionId: switchedConnection.id,
      connectionName: switchedConnection.name,
      version: auth.session.version,
    });
    response.cookies.set(SESSION_COOKIE_NAME, refreshedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(SESSION_DURATION_MS / 1000),
    });
  }
  return response;
}
