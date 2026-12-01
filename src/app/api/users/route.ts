import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guard';
import {
  approvePendingUser,
  createUser,
  deleteUser,
  getDefaultDemoPassword,
  getPublicUsers,
  updateUser,
  UserRole,
} from '@/lib/users';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  return NextResponse.json({
    users: getPublicUsers(),
    defaultDemoPassword: getDefaultDemoPassword(),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const user = createUser({
      username: body.username,
      email: body.email,
      name: body.name,
      password: body.password,
      role: (body.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA') as UserRole,
      prdApproved: body.prdApproved !== undefined ? Boolean(body.prdApproved) : false,
      active: body.active !== undefined ? Boolean(body.active) : true,
    });

    return NextResponse.json({ user, users: getPublicUsers() }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao cadastrar usuário.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: 'ID do usuário é obrigatório.' }, { status: 400 });
    }

    if (body.action === 'APPROVE') {
      const result = approvePendingUser(String(body.id), {
        prdApproved: Boolean(body.prdApproved),
        password: body.password ? String(body.password) : undefined,
      });
      return NextResponse.json({
        user: result.user,
        assignedPassword: result.assignedPassword,
        users: getPublicUsers(),
      });
    }

    const user = updateUser(String(body.id), {
      email: body.email,
      name: body.name,
      role: body.role ? (body.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA') : undefined,
      prdApproved: body.prdApproved !== undefined ? Boolean(body.prdApproved) : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
      password: body.password ? String(body.password) : undefined,
    });

    return NextResponse.json({ user, users: getPublicUsers() });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar usuário.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Parâmetro id é obrigatório.' }, { status: 400 });
    }

    deleteUser(id, auth.session.userId);
    return NextResponse.json({ users: getPublicUsers() });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao remover usuário.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
