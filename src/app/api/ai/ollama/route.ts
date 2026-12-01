import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guard';

const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '');
const MAX_PROMPT_LENGTH = 8000;
const MAX_SYSTEM_LENGTH = 4000;

export async function POST(req: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt : '';
    const rawSystem = typeof body.system === 'string' ? body.system : '';
    const model =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim().slice(0, 80)
        : 'nemotron3:33b';

    if (!rawPrompt.trim()) {
      return NextResponse.json({ error: 'Prompt é obrigatório.' }, { status: 400 });
    }

    const prompt = rawPrompt.slice(0, MAX_PROMPT_LENGTH);
    const system = rawSystem.slice(0, MAX_SYSTEM_LENGTH);

    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        prompt,
        system,
        stream: false,
        options: {
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { error: `Ollama error: ${errorText}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    console.error('AI Proxy Error:', error);
    return NextResponse.json(
      {
        error: `Falha ao conectar com o Ollama em ${OLLAMA_BASE_URL}. Certifique-se de que o serviço está acessível.`,
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Ollama not reachable');
    const data = await response.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Ollama offline' }, { status: 503 });
  }
}
