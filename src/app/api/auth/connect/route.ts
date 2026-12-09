import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getData, saveData, type DbConnection } from '@/lib/storage';
import { testConnection } from '@/lib/oracle';
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from '@/lib/session';
import { formatDatabaseError } from '@/lib/error-formatter';
import { isDemoConnection, DEMO_CONNECTION, DEMO_CONNECTION_ID } from '@/lib/demo-mock';
import { encrypt } from '@/lib/encryption';
import {
  authenticateUser,
  createDemoAccessRequest,
  getUserById,
} from '@/lib/users';
import {
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  recordRateLimitHit,
} from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const LOGIN_MAX_ATTEMPTS = 10;
const REQUEST_MAX_ATTEMPTS = 5;
const RATE_WINDOW_MS = 15 * 60 * 1000;

function getSelectableConnections(connections: DbConnection[]): DbConnection[] {
  const realConnections = (connections || []).filter((c) => c.id !== DEMO_CONNECTION_ID);
  return [...realConnections, DEMO_CONNECTION];
}

function formatConnectionsForUser(
  connections: DbConnection[],
  isAdmin: boolean,
  isPrdApproved: boolean
) {
  return (connections || [])
    .filter((conn) => isAdmin || isPrdApproved || isDemoConnection(conn))
    .map((conn) => {
      const isDemo = isDemoConnection(conn);
      const hostDisplay = isAdmin
        ? conn.connectString
          ? conn.connectString.split('/')[0]
          : 'Oracle Host'
        : isDemo
          ? 'Sandbox Isolado'
          : 'Ambiente Corporativo';
      return {
        id: conn.id,
        name: conn.name,
        user: isAdmin ? conn.user : isDemo ? 'sandbox' : 'autorizado',
        host: hostDisplay,
        isDemo,
      };
    });
}

function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_DURATION_MS / 1000),
  });
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(token);

    if (!session || !session.userId) {
      return NextResponse.json({
        requiresAuth: true,
        connections: [],
        defaultActiveId: null,
      });
    }

    const liveUser = getUserById(session.userId);
    if (!liveUser || !liveUser.active || liveUser.pendingApproval) {
      return NextResponse.json({
        requiresAuth: true,
        connections: [],
        defaultActiveId: null,
      });
    }

    const isAdmin = liveUser.role === 'ADMIN';
    const isPrdApproved = isAdmin || Boolean(liveUser.prdApproved);
    const data = await getData();
    const connectionsList = formatConnectionsForUser(
      getSelectableConnections(data.connections || []),
      isAdmin,
      isPrdApproved
    );
    const preferredReal =
      connectionsList.find((c) => !c.isDemo && c.id === (session.connectionId || data.activeConnectionId)) ||
      connectionsList.find((c) => !c.isDemo);

    return NextResponse.json({
      requiresAuth: false,
      connections: connectionsList,
      defaultActiveId: isPrdApproved
        ? (session.connectionId === DEMO_CONNECTION_ID ? DEMO_CONNECTION_ID : preferredReal?.id || connectionsList[0]?.id || null)
        : DEMO_CONNECTION_ID,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao listar conexões.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const ip = getClientIp(request);

    if (body.action === 'DEMO_ACCESS') {
      return NextResponse.json(
        {
          error:
            'O acesso público de demonstração foi desativado. Solicite acesso ou entre com seu e-mail e senha liberados pelo administrador.',
        },
        { status: 403 }
      );
    }

    if (body.action === 'REQUEST_DEMO_ACCESS') {
      const rateCheck = checkRateLimit('demo-request', ip, REQUEST_MAX_ATTEMPTS);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            error: `Muitas solicitações enviadas. Aguarde ${Math.ceil(
              rateCheck.retryAfterSeconds / 60
            )} minuto(s) antes de tentar novamente.`,
          },
          { status: 429 }
        );
      }

      recordRateLimitHit('demo-request', ip, RATE_WINDOW_MS);

      try {
        createDemoAccessRequest({
          name: body.name,
          email: body.email,
          organization: body.organization,
        });
      } catch (validationErr: unknown) {
        const msg =
          validationErr instanceof Error
            ? validationErr.message
            : 'Dados inválidos na solicitação de demonstração.';
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      return NextResponse.json(
        {
          success: true,
          message:
            'Solicitação registrada com sucesso! Assim que o administrador aprovar seu acesso, você poderá entrar com seu e-mail e a senha padrão fornecida.',
        },
        { status: 201 }
      );
    }

    if (body.action === 'LOGIN') {
      const identifier = String(body.username || '').trim().toLowerCase();
      const rateKey = `${ip}:${identifier || 'anon'}`;
      const rateCheck = checkRateLimit('login', rateKey, LOGIN_MAX_ATTEMPTS);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            error: `Muitas tentativas de login. Tente novamente em ${Math.ceil(
              rateCheck.retryAfterSeconds / 60
            )} minuto(s).`,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
          }
        );
      }

      const authUser = authenticateUser(identifier, body.password);
      if (!authUser) {
        recordRateLimitHit('login', rateKey, RATE_WINDOW_MS);
        return NextResponse.json(
          {
            error:
              'E-mail/usuário ou senha inválidos, ou conta aguardando liberação do administrador.',
          },
          { status: 401 }
        );
      }

      clearRateLimit('login', rateKey);

      // Senha temporária (seed ou atribuída por administrador): o primeiro
      // login não emite sessão até a troca obrigatória ser concluída.
      if (authUser.mustChangePassword) {
        return NextResponse.json({
          success: true,
          mustChangePassword: true,
          user: {
            id: authUser.id,
            username: authUser.username,
            email: authUser.email,
            name: authUser.name,
            role: authUser.role,
            prdApproved: Boolean(authUser.prdApproved),
            mustChangePassword: true,
          },
        });
      }

      const isAdmin = authUser.role === 'ADMIN';
      const isPrdApproved = isAdmin || Boolean(authUser.prdApproved);

      // Contas somente Demonstração entram direto no Dashboard Sandbox sem expor ambientes PRD
      if (!isPrdApproved) {
        const token = await createSessionToken({
          userId: authUser.id,
          username: authUser.username,
          email: authUser.email,
          userName: authUser.name,
          role: authUser.role,
          prdApproved: false,
          connectionId: DEMO_CONNECTION_ID,
          connectionName: DEMO_CONNECTION.name,
          version: 'V3',
        });

        const response = NextResponse.json({
          success: true,
          directDemo: true,
          user: {
            id: authUser.id,
            username: authUser.username,
            email: authUser.email,
            name: authUser.name,
            role: authUser.role,
            prdApproved: false,
          },
          connection: {
            id: DEMO_CONNECTION_ID,
            name: DEMO_CONNECTION.name,
          },
          version: 'V3',
        });

        setSessionCookie(response, token);
        return response;
      }

      const data = await getData();
      const connectionsList = formatConnectionsForUser(
        getSelectableConnections(data.connections || []),
        isAdmin,
        true
      );
      const preferredReal =
        connectionsList.find((c) => !c.isDemo && c.id === data.activeConnectionId) ||
        connectionsList.find((c) => !c.isDemo);

      return NextResponse.json({
        success: true,
        directDemo: false,
        user: {
          id: authUser.id,
          username: authUser.username,
          email: authUser.email,
          name: authUser.name,
          role: authUser.role,
          prdApproved: true,
        },
        connections: connectionsList,
        defaultActiveId: preferredReal?.id || connectionsList[0]?.id || null,
      });
    }

    if (body.action === 'CREATE_CONNECTION') {
      const identifier = String(body.authUsername || '').trim().toLowerCase();
      const rateKey = `${ip}:${identifier || 'anon'}`;
      const rateCheck = checkRateLimit('login', rateKey, LOGIN_MAX_ATTEMPTS);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          { error: 'Muitas tentativas de autenticação. Aguarde antes de tentar novamente.' },
          { status: 429 }
        );
      }

      const authUser = authenticateUser(identifier, body.authPassword);
      if (!authUser) {
        recordRateLimitHit('login', rateKey, RATE_WINDOW_MS);
        return NextResponse.json(
          { error: 'Autenticação de usuário necessária para cadastrar conexões.' },
          { status: 401 }
        );
      }
      clearRateLimit('login', rateKey);

      if (authUser.role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Apenas administradores podem cadastrar novas conexões Oracle.' },
          { status: 403 }
        );
      }

      const name = String(body.name || '').trim();
      const user = String(body.user || '').trim();
      const password = String(body.password || '');
      const connectString = String(body.connectString || '').trim();

      if (!name || !user || !password || !connectString) {
        return NextResponse.json(
          { error: 'Preencha Nome, Usuário, Senha e Connect String para cadastrar a conexão.' },
          { status: 400 }
        );
      }

      const data = await getData();
      const newConn: DbConnection = {
        id: `conn-${Date.now()}`,
        name,
        user,
        password: encrypt(password),
        connectString,
      };

      data.connections = [...(data.connections || []), newConn];
      await saveData(data);

      const hostDisplay = newConn.connectString.split('/')[0] || 'Oracle Host';
      return NextResponse.json({
        success: true,
        connection: {
          id: newConn.id,
          name: newConn.name,
          user: newConn.user,
          host: hostDisplay,
          isDemo: false,
        },
      });
    }

    // Etapa 2: Selecionar ambiente Oracle / Demo e emitir cookie de sessão isolado
    const { connectionId, version, username, password } = body;
    const identifier = String(username || '').trim().toLowerCase();
    const rateKey = `${ip}:${identifier || 'anon'}`;
    const rateCheck = checkRateLimit('login', rateKey, LOGIN_MAX_ATTEMPTS);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas de autenticação. Aguarde antes de tentar novamente.' },
        { status: 429 }
      );
    }

    const authUser = authenticateUser(identifier, password);
    if (!authUser) {
      recordRateLimitHit('login', rateKey, RATE_WINDOW_MS);
      return NextResponse.json(
        { error: 'E-mail/usuário ou senha inválidos, ou conta inativa.' },
        { status: 401 }
      );
    }
    clearRateLimit('login', rateKey);

    // Senha temporária: o primeiro login não emite sessão até a troca
    // obrigatória ser concluída.
    if (authUser.mustChangePassword) {
      return NextResponse.json({
        success: true,
        mustChangePassword: true,
        user: {
          id: authUser.id,
          username: authUser.username,
          email: authUser.email,
          name: authUser.name,
          role: authUser.role,
          prdApproved: Boolean(authUser.prdApproved),
          mustChangePassword: true,
        },
      });
    }

    if (!connectionId) {
      return NextResponse.json({ error: 'Nenhuma conexão foi selecionada.' }, { status: 400 });
    }

    const docVersion: 'V2' | 'V3' = version === 'V2' ? 'V2' : 'V3';
    const data = await getData();
    const connection = getSelectableConnections(data.connections || []).find(
      (c) => c.id === connectionId
    );

    if (!connection) {
      return NextResponse.json(
        { error: 'Conexão informada não foi encontrada no cadastro.' },
        { status: 404 }
      );
    }

    const isAdmin = authUser.role === 'ADMIN';
    const isPrdApproved = isAdmin || Boolean(authUser.prdApproved);
    const isDemo = isDemoConnection(connection);

    if (!isDemo && !isPrdApproved) {
      return NextResponse.json(
        {
          error:
            'Seu usuário está liberado apenas para o Ambiente de Demonstração. Solicite liberação de PRD ao administrador.',
        },
        { status: 403 }
      );
    }

    if (!isDemo) {
      console.log(
        `[Auth/Connect] Validando conexão com o Oracle: ${connection.name} (${connection.connectString})...`
      );
      const testResult = await testConnection(connection);

      if (!testResult.success) {
        console.warn(`[Auth/Connect] Falha ao testar conexão ${connection.name}:`, testResult.error);
        const friendly = formatDatabaseError(testResult.error);
        return NextResponse.json(
          {
            success: false,
            error: friendly.message,
            friendlyError: friendly,
          },
          { status: 502 }
        );
      }

      // Garante que activeConnectionId em disco aponte para uma conexão real e limpa eventual placeholder demo
      const hasOnlyDemoHospitals =
        (data.hospitalsMapping || []).length > 0 &&
        (data.hospitalsMapping || []).every((h) => h.id === 901 || h.id === 902);
      const needsDiskCleanup = hasOnlyDemoHospitals || data.activeConnectionId !== connection.id;
      if (hasOnlyDemoHospitals) {
        data.hospitalsMapping = [];
      }
      if (data.activeConnectionId === DEMO_CONNECTION_ID || !data.activeConnectionId) {
        data.activeConnectionId = connection.id;
      }
      if (needsDiskCleanup) {
        await saveData(data);
      }
    }

    const token = await createSessionToken({
      userId: authUser.id,
      username: authUser.username,
      email: authUser.email,
      userName: authUser.name,
      role: authUser.role,
      prdApproved: isPrdApproved,
      connectionId: connection.id,
      connectionName: connection.name,
      version: docVersion,
    });

    const response = NextResponse.json({
      success: true,
      user: {
        id: authUser.id,
        username: authUser.username,
        email: authUser.email,
        name: authUser.name,
        role: authUser.role,
        prdApproved: isPrdApproved,
      },
      connection: {
        id: connection.id,
        name: connection.name,
      },
      version: docVersion,
    });

    setSessionCookie(response, token);
    return response;
  } catch (err: unknown) {
    console.error('[Auth/Connect] Erro interno:', err);
    const friendly = formatDatabaseError(err);
    return NextResponse.json(
      {
        success: false,
        error: friendly.message,
        friendlyError: friendly,
      },
      { status: 500 }
    );
  }
}
