import { NextRequest, NextResponse } from 'next/server';
import { getData, saveData, CustomCard } from '@/lib/storage';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const data = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, data);
    return NextResponse.json(isDemo ? [] : data.customCards || []);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao carregar cards.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const card: CustomCard = await req.json();
    const data = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, data);
    if (isDemo) {
      return NextResponse.json(
        { error: 'Cards customizados não podem ser alterados no modo demonstração.' },
        { status: 400 }
      );
    }

    if (!data.customCards) data.customCards = [];

    const index = data.customCards.findIndex((c) => c.id === card.id);
    if (index >= 0) {
      data.customCards[index] = card;
    } else {
      data.customCards.push(card);
    }

    await saveData(data);
    return NextResponse.json({ success: true, card });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao salvar card.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireSession({ role: 'ADMIN' });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) throw new Error('ID do card não fornecido');

    const data = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, data);
    if (isDemo) {
      return NextResponse.json(
        { error: 'Cards customizados não podem ser alterados no modo demonstração.' },
        { status: 400 }
      );
    }
    const initialCount = (data.customCards || []).length;

    data.customCards = (data.customCards || []).filter((c) => String(c.id) !== String(id));

    const finalCount = data.customCards.length;

    await saveData(data);
    return NextResponse.json({ success: true, removed: initialCount - finalCount });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao excluir card.';
    console.error('API: Erro ao excluir card:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
