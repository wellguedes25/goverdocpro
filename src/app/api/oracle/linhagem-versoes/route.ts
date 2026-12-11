import { NextResponse } from 'next/server';
import { getData } from '@/lib/storage';
import { executeQuery } from '@/lib/oracle';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';
import {
  LINHAGEM_LINKS_SQL,
  LINHAGEM_VERSOES_SQL,
  filterLinhagemVersoes,
  mapLinkRows,
  mapVersionRows,
} from '@/lib/linhagem-versoes';
import type { LinhagemVersoesResponse } from '@/types/linhagem-versoes.types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/oracle/linhagem-versoes?hospital=&editor=
 *
 * Linhagem de versões (terceira visão de /linhagem): devolve
 * `{ versions, links, demo }` no contrato do protótipo.
 *
 * - RBAC: ADMIN e ANALISTA (requireSession sem restrição de papel; o acesso
 *   ao PRD continua gated pela aprovação da conta, como nas demais rotas).
 * - SQL somente leitura (executeQuery aplica a trava read-only) sobre o
 *   cadastro de versões e a tabela explícita `goverdoc_linhagem`.
 * - Em demonstração, o mock devolve as 26 versões de exemplo do protótipo.
 * - REGRA DURA (metadata-only): só dados de cadastro das versões; nenhum
 *   texto clínico e nenhum SQL na resposta.
 *
 * Os filtros hospital/editor são aplicados no servidor quando informados.
 * A interface carrega o conjunto completo uma vez e filtra na tela, como o
 * protótipo, para o painel narrativo enxergar a cadeia inteira.
 */
export async function GET(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const hospital = searchParams.get('hospital');
  const editor = searchParams.get('editor');

  const data = await getData();
  const { connection, isDemo } = resolveSessionConnection(auth.session, data);

  if (!connection) {
    return NextResponse.json({ error: 'Nenhuma conexão ativa selecionada.' }, { status: 400 });
  }

  try {
    const [versionRows, linkRows] = await Promise.all([
      executeQuery(connection, LINHAGEM_VERSOES_SQL),
      executeQuery(connection, LINHAGEM_LINKS_SQL),
    ]);

    const versions = mapVersionRows(versionRows);
    const links = mapLinkRows(linkRows, new Set(versions.map((version) => version.id)));
    const filtered = filterLinhagemVersoes({ versions, links }, { hospital, editor });

    const payload: LinhagemVersoesResponse = {
      versions: filtered.versions,
      links: filtered.links,
      demo: isDemo,
    };
    return NextResponse.json(payload);
  } catch (err: unknown) {
    console.error('[Linhagem Versões API Error]:', err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: message || 'Erro ao consultar a linhagem de versões' },
      { status: 500 }
    );
  }
}
