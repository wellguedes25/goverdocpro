import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getData } from '@/lib/storage';
import { requireSession, resolveSessionConnection } from '@/lib/auth-guard';
import {
  DEFAULT_DEMO_HOSPITALS,
  DEMO_BI_ARTIFACTS,
  getDemoBiCatalogDocs,
} from '@/lib/demo-mock';
import { BiArtifact, BiCatalogDocOption } from '@/types/bi-dependencies.types';

/** Extrai `message` de um erro desconhecido sem assumir que é instância de Error. */
function getErrorMessage(error: unknown): unknown {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return (error as { message: unknown }).message;
  }
  return undefined;
}

/**
 * Narrowing de um registro vindo de JSON em disco (cache gravado a partir de
 * linhas do Oracle). Registro inválido lança e cai no catch existente, que
 * descarta o cache inteiro — mesmo comportamento de antes da tipagem.
 */
function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new TypeError('Registro de cache inválido: esperado objeto.');
  }
  return value as Record<string, unknown>;
}

let demoArtifactsMemory: BiArtifact[] | null = null;
function getDemoArtifacts(): BiArtifact[] {
  if (!demoArtifactsMemory) {
    demoArtifactsMemory = JSON.parse(JSON.stringify(DEMO_BI_ARTIFACTS));
  }
  return demoArtifactsMemory!;
}

const BI_DEPS_FILE = path.join(process.cwd(), 'data', 'bi-dependencies.json');
const V2_CACHE_FILE = path.join(process.cwd(), 'data', 'v2-catalog-cache.json');
const V3_CACHE_FILE = path.join(process.cwd(), 'data', 'v3-catalog-cache.json');

function ensureDataDir() {
  const dir = path.dirname(BI_DEPS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getStoredArtifacts(): BiArtifact[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(BI_DEPS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(BI_DEPS_FILE, 'utf8').trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item: BiArtifact) => !String(item?.id || '').startsWith('bi-seed-'));
  } catch (err) {
    console.error('Erro ao ler bi-dependencies.json:', err);
    return [];
  }
}

function saveStoredArtifacts(artifacts: BiArtifact[]) {
  ensureDataDir();
  const tmpPath = `${BI_DEPS_FILE}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(artifacts, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, BI_DEPS_FILE);
}

function readCatalogCache(filePath: string, motor: 'V2' | 'V3'): BiCatalogDocOption[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return [];
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows
      .map((item: unknown) => {
        const r = asRecord(item);
        const id = String(r['CÓDIGO'] || r['CODIGO'] || r['CD_DOCUMENTO'] || r.cd_documento || r.id || '').trim();
        const nome = String(r['NOME'] || r['DOCUMENTO CLÍNICO'] || r['DS_DOCUMENTO'] || r.ds_documento || r.nome || `Documento #${id}`).trim();
        const totalUsos = Number(r['TOTAL'] || r.total_usos || 0);
        return { id, nome, motor, totalUsos: isNaN(totalUsos) ? 0 : totalUsos };
      })
      .filter(d => d.id.length > 0);
  } catch (err) {
    console.error(`Erro ao ler cache ${filePath}:`, err);
    return [];
  }
}

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const storageData = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, storageData);

    if (isDemo) {
      return NextResponse.json({
        artifacts: getDemoArtifacts(),
        catalogDocs: getDemoBiCatalogDocs(),
        hospitals: DEFAULT_DEMO_HOSPITALS,
      });
    }

    const artifacts = getStoredArtifacts();

    const v3Docs = readCatalogCache(V3_CACHE_FILE, 'V3');
    const v2Docs = readCatalogCache(V2_CACHE_FILE, 'V2');

    // Deduplica priorizando V3 se o mesmo ID existir nos dois caches
    const docsMap = new Map<string, BiCatalogDocOption>();
    v2Docs.forEach(d => docsMap.set(`${d.motor}:${d.id}`, d));
    v3Docs.forEach(d => docsMap.set(`${d.motor}:${d.id}`, d));

    const catalogDocs = Array.from(docsMap.values()).sort((a, b) => (b.totalUsos || 0) - (a.totalUsos || 0));
    const hospitals = (storageData.hospitalsMapping || []).filter(h => h.ativo);

    return NextResponse.json({
      artifacts,
      catalogDocs,
      hospitals
    });
  } catch (err) {
    console.error('GET /api/dependencias-bi erro:', err);
    return NextResponse.json({ error: getErrorMessage(err) || 'Erro ao carregar dependências BI.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const storageData = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, storageData);
    const artifacts = isDemo ? getDemoArtifacts() : getStoredArtifacts();
    const now = new Date().toISOString();

    if (body.action === 'IMPORT_BATCH' && Array.isArray(body.artifacts)) {
      const incoming: Partial<BiArtifact>[] = body.artifacts;
      const byNameOrId = new Map<string, BiArtifact>();
      artifacts.forEach(a => byNameOrId.set(a.id, a));

      let createdCount = 0;
      let updatedCount = 0;

      for (const item of incoming) {
        if (!item.nome || !String(item.nome).trim()) continue;
        const cleanNome = String(item.nome).trim();
        const existing =
          (item.id && byNameOrId.get(item.id)) ||
          Array.from(byNameOrId.values()).find(
            a => a.nome.toLowerCase() === cleanNome.toLowerCase() && a.tipo === (item.tipo || a.tipo)
          );

        if (existing) {
          const mergedDocs = [...(existing.documentosVinculados || [])];
          for (const docLink of item.documentosVinculados || []) {
            const idx = mergedDocs.findIndex(d => d.docId === docLink.docId);
            if (idx >= 0) {
              const unionFields = Array.from(new Set([...(mergedDocs[idx].fields || []), ...(docLink.fields || [])]));
              mergedDocs[idx] = {
                ...mergedDocs[idx],
                docName: docLink.docName || mergedDocs[idx].docName,
                fields: unionFields,
                observacao: docLink.observacao || mergedDocs[idx].observacao
              };
            } else {
              mergedDocs.push(docLink);
            }
          }

          const updated: BiArtifact = {
            ...existing,
            descricao: item.descricao ?? existing.descricao,
            ferramenta: item.ferramenta || existing.ferramenta,
            responsavel: item.responsavel || existing.responsavel,
            area: item.area ?? existing.area,
            url: item.url ?? existing.url,
            criticidade: item.criticidade || existing.criticidade,
            unidades: item.unidades && item.unidades.length > 0 ? item.unidades : existing.unidades,
            documentosVinculados: mergedDocs,
            atualizadoEm: now
          };
          byNameOrId.set(existing.id, updated);
          updatedCount++;
        } else {
          const newId = item.id && String(item.id).trim()
            ? String(item.id).trim()
            : `bi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

          const created: BiArtifact = {
            id: newId,
            nome: cleanNome,
            descricao: item.descricao ? String(item.descricao).trim() : '',
            tipo: item.tipo || 'RELATORIO',
            ferramenta: item.ferramenta || 'Power BI',
            responsavel: item.responsavel ? String(item.responsavel).trim() : 'Não informado',
            area: item.area ? String(item.area).trim() : '',
            url: item.url ? String(item.url).trim() : '',
            criticidade: item.criticidade || 'MEDIA',
            unidades: Array.isArray(item.unidades) ? item.unidades : [],
            documentosVinculados: Array.isArray(item.documentosVinculados) ? item.documentosVinculados : [],
            criadoEm: now,
            atualizadoEm: now
          };
          byNameOrId.set(newId, created);
          createdCount++;
        }
      }

      const nextList = Array.from(byNameOrId.values());
      if (isDemo) {
        demoArtifactsMemory = nextList;
      } else {
        saveStoredArtifacts(nextList);
      }
      return NextResponse.json({
        artifacts: nextList,
        summary: { createdCount, updatedCount }
      });
    }

    if (!body.nome || !String(body.nome).trim()) {
      return NextResponse.json({ error: 'Nome do artefato é obrigatório.' }, { status: 400 });
    }

    const newArtifact: BiArtifact = {
      id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      nome: String(body.nome).trim(),
      descricao: body.descricao ? String(body.descricao).trim() : '',
      tipo: body.tipo || 'RELATORIO',
      ferramenta: body.ferramenta || 'Power BI',
      responsavel: body.responsavel ? String(body.responsavel).trim() : 'Não informado',
      area: body.area ? String(body.area).trim() : '',
      url: body.url ? String(body.url).trim() : '',
      criticidade: body.criticidade || 'MEDIA',
      unidades: Array.isArray(body.unidades) ? body.unidades : [],
      documentosVinculados: Array.isArray(body.documentosVinculados) ? body.documentosVinculados : [],
      criadoEm: now,
      atualizadoEm: now
    };

    const next = [newArtifact, ...artifacts];
    if (isDemo) {
      demoArtifactsMemory = next;
    } else {
      saveStoredArtifacts(next);
    }
    return NextResponse.json({ artifact: newArtifact, artifacts: next }, { status: 201 });
  } catch (err) {
    console.error('POST /api/dependencias-bi erro:', err);
    return NextResponse.json({ error: getErrorMessage(err) || 'Erro ao salvar artefato BI.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: 'ID do artefato é obrigatório.' }, { status: 400 });
    }

    const storageData = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, storageData);
    const artifacts = isDemo ? getDemoArtifacts() : getStoredArtifacts();
    const idx = artifacts.findIndex(a => a.id === body.id);
    if (idx === -1) {
      return NextResponse.json({ error: 'Artefato não encontrado.' }, { status: 404 });
    }

    const updated: BiArtifact = {
      ...artifacts[idx],
      nome: body.nome !== undefined ? String(body.nome).trim() : artifacts[idx].nome,
      descricao: body.descricao !== undefined ? String(body.descricao).trim() : artifacts[idx].descricao,
      tipo: body.tipo || artifacts[idx].tipo,
      ferramenta: body.ferramenta || artifacts[idx].ferramenta,
      responsavel: body.responsavel !== undefined ? String(body.responsavel).trim() : artifacts[idx].responsavel,
      area: body.area !== undefined ? String(body.area).trim() : artifacts[idx].area,
      url: body.url !== undefined ? String(body.url).trim() : artifacts[idx].url,
      criticidade: body.criticidade || artifacts[idx].criticidade,
      unidades: Array.isArray(body.unidades) ? body.unidades : artifacts[idx].unidades,
      documentosVinculados: Array.isArray(body.documentosVinculados)
        ? body.documentosVinculados
        : artifacts[idx].documentosVinculados,
      atualizadoEm: new Date().toISOString()
    };

    const next = [...artifacts];
    next[idx] = updated;
    if (isDemo) {
      demoArtifactsMemory = next;
    } else {
      saveStoredArtifacts(next);
    }

    return NextResponse.json({ artifact: updated, artifacts: next });
  } catch (err) {
    console.error('PUT /api/dependencias-bi erro:', err);
    return NextResponse.json({ error: getErrorMessage(err) || 'Erro ao atualizar artefato BI.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Parâmetro id é obrigatório.' }, { status: 400 });
    }

    const storageData = await getData();
    const { isDemo } = resolveSessionConnection(auth.session, storageData);
    const artifacts = isDemo ? getDemoArtifacts() : getStoredArtifacts();
    const next = artifacts.filter(a => a.id !== id);
    if (next.length === artifacts.length) {
      return NextResponse.json({ error: 'Artefato não encontrado.' }, { status: 404 });
    }

    if (isDemo) {
      demoArtifactsMemory = next;
    } else {
      saveStoredArtifacts(next);
    }
    return NextResponse.json({ artifacts: next });
  } catch (err) {
    console.error('DELETE /api/dependencias-bi erro:', err);
    return NextResponse.json({ error: getErrorMessage(err) || 'Erro ao excluir artefato BI.' }, { status: 500 });
  }
}
