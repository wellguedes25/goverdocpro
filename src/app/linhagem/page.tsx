"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import {
  Loader2,
  GitFork,
  Info,
  GitBranch,
  AlertTriangle,
  ArrowRight,
  Layers,
  Focus,
  Network,
} from 'lucide-react';
import toast from 'react-hot-toast';

import { PageHeader } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/badge';
import { useUI } from '@/context/UIContext';
import {
  LineageToolbar,
  LineageViewToggle,
  type LineageViewMode,
} from '@/components/linhagem/LineageToolbar';
import { LineageColumnExplorer } from '@/components/linhagem/LineageColumnExplorer';
import { LineageNetworkGraph } from '@/components/linhagem/LineageNetworkGraph';
import {
  LineageDetailsDrawer,
  type LineageEdgeDetails,
  type LineageNodeDetails,
} from '@/components/linhagem/LineageDetailsDrawer';
import type {
  ExecutiveEdgeData,
  LineageApiResponse,
  LineageAvailableDoc,
  LineageClusterSummary,
  LineageDepth,
  LineageDocNodeData,
} from '@/types/lineage.types';

// Terceira visão (história das versões, React Flow v13): carregada só quando
// escolhida, sem SSR, para não pesar nas visões de fluxo de dados.
const LineageVersionsView = dynamic(
  () =>
    import('@/components/linhagem/LineageVersionsView').then((mod) => mod.LineageVersionsView),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[20px] border border-[#DCE7E5] bg-white text-[#6C8285]">
        <Loader2 className="animate-spin text-[#0F3D42]" size={36} />
        <p className="text-xs font-semibold">Carregando a história das versões...</p>
      </div>
    ),
  }
);

function LineageFlowContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const urlFocusRaw = searchParams.get('focus') || '';
  const urlFocusNum = /^\d+$/.test(urlFocusRaw) ? Number(urlFocusRaw) : null;
  const urlViewRaw = searchParams.get('view') || '';
  const urlDepthRaw = searchParams.get('depth') || '';
  const urlClusterRaw = searchParams.get('cluster') || '';

  const { docVersion, isMounted, theme, getCached, setCached, activeConnInfo } = useUI();
  const isDark = theme !== 'light';
  const resolvedVersion: 'V3' | 'V2' = docVersion === 'V2' ? 'V2' : 'V3';

  const [viewMode, setViewMode] = useState<LineageViewMode>(
    urlViewRaw === 'network' ? 'network' : urlViewRaw === 'versoes' ? 'versoes' : 'columns'
  );
  const [focusDocId, setFocusDocId] = useState<number | null>(urlFocusNum);
  const [prevUrlFocus, setPrevUrlFocus] = useState<number | null>(urlFocusNum);
  const [depth, setDepth] = useState<LineageDepth>(urlDepthRaw === '1' ? 1 : urlDepthRaw === '2' ? 2 : 'all');
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(
    /^\d+$/.test(urlClusterRaw) ? Number(urlClusterRaw) : null
  );
  const [forceExpandAllChains, setForceExpandAllChains] = useState(false);

  const [showActions, setShowActions] = useState(searchParams.get('showActions') !== '0');
  const [showRules, setShowRules] = useState(searchParams.get('showRules') !== '0');
  const [showBroken, setShowBroken] = useState(searchParams.get('showBroken') !== '0');

  if (urlFocusNum !== null && urlFocusNum !== prevUrlFocus) {
    setPrevUrlFocus(urlFocusNum);
    setFocusDocId(urlFocusNum);
  }

  // Persiste os filtros na URL (visão, profundidade, cadeia e toggles),
  // como a página de versões já faz com base/target: recarregar a página
  // ou compartilhar o link preserva a análise. Só grava o que difere do
  // padrão, para manter a URL limpa. O último valor escrito fica num ref
  // (e não num state) para não disparar setState dentro do efeito.
  const prevUrlFiltersRef = useRef('');
  useEffect(() => {
    const params = new URLSearchParams();
    if (focusDocId !== null) params.set('focus', String(focusDocId));
    if (viewMode !== 'columns') params.set('view', viewMode);
    if (depth !== 'all') params.set('depth', String(depth));
    if (selectedClusterId !== null) params.set('cluster', String(selectedClusterId));
    if (!showActions) params.set('showActions', '0');
    if (!showRules) params.set('showRules', '0');
    if (!showBroken) params.set('showBroken', '0');
    const qs = params.toString();
    if (qs !== prevUrlFiltersRef.current) {
      prevUrlFiltersRef.current = qs;
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [viewMode, depth, selectedClusterId, showActions, showRules, showBroken, focusDocId, pathname, router]);

  const [loading, setLoading] = useState(true);
  const [rawNodes, setRawNodes] = useState<LineageDocNodeData[]>([]);
  const [rawEdges, setRawEdges] = useState<ExecutiveEdgeData[]>([]);
  const [clusters, setClusters] = useState<LineageClusterSummary[]>([]);
  const [availableDocs, setAvailableDocs] = useState<LineageAvailableDoc[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEdgeDetails, setSelectedEdgeDetails] = useState<LineageEdgeDetails | null>(null);
  const [selectedNodeDetails, setSelectedNodeDetails] = useState<LineageNodeDetails | null>(null);

  // Troca de motor (V2/V3) após a hidratação do UIContext: limpa os
  // dados do motor anterior e, sem foco vindo da URL, limpa também o
  // foco (o documento focado pode não existir no outro motor). O ajuste
  // é feito durante o render — padrão do React para reagir a mudança de
  // "props" sem setState dentro de efeito. Na visão de versões, que
  // busca os próprios dados, nada é limpo, como antes: só registra o
  // motor atual para a próxima troca ser detectada.
  const [prevEngine, setPrevEngine] = useState<'V3' | 'V2' | null>(null);
  if (isMounted && prevEngine !== resolvedVersion) {
    const engineChanged = prevEngine !== null;
    setPrevEngine(resolvedVersion);
    if (engineChanged && viewMode !== 'versoes') {
      setRawNodes([]);
      setRawEdges([]);
      setClusters([]);
      setAvailableDocs([]);
      setSelectedClusterId(null);
      setForceExpandAllChains(false);
      setDrawerOpen(false);
      if (urlFocusNum === null && focusDocId !== null) {
        setFocusDocId(null);
      }
    }
  }

  // Quando a requisição muda (hidratação, motor, foco, profundidade,
  // visão ou conexão ativa — que muda o escopo do cache), o estado de
  // carregamento é ajustado durante o render, sem setState em efeito.
  // Com cache válido, os dados trocam na hora; sem cache, volta o
  // indicador de carregamento enquanto o efeito busca na rede. Na visão
  // de versões nada muda aqui, pois ela busca os próprios dados.
  const lineageCacheKey = `lineage_v3_${focusDocId || 'global'}_${depth}_${resolvedVersion}`;
  const lineageRequestKey = `${isMounted}|${resolvedVersion}|${focusDocId ?? ''}|${depth}|${viewMode}|${activeConnInfo?.id ?? ''}`;
  const [prevLineageRequestKey, setPrevLineageRequestKey] = useState(lineageRequestKey);
  if (prevLineageRequestKey !== lineageRequestKey) {
    setPrevLineageRequestKey(lineageRequestKey);
    if (isMounted && viewMode !== 'versoes') {
      const cached = getCached<LineageApiResponse>(lineageCacheKey);
      if (cached && (!cached.engine || cached.engine === resolvedVersion)) {
        setRawNodes(cached.nodes || []);
        setRawEdges(cached.edges || []);
        setClusters(cached.clusters || []);
        setAvailableDocs(cached.availableDocs || []);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
  }

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  // A carga em si não chama setState desta tela: retorna o payload
  // (cache ou rede) junto do número de sequência da requisição, ou
  // payload null quando não há o que aplicar (401, resposta obsoleta,
  // erro já avisado via toast, abort). Quem chama aplica o resultado
  // nos callbacks da promise, para o efeito não disparar setState
  // síncrono (react-hooks/set-state-in-effect). O indicador de
  // carregamento é ligado no ajuste de render acima (ou no handler de
  // atualizar) e desligado ao aplicar, se a requisição ainda for a
  // mais recente.
  const loadLineage = useCallback(
    async (
      targetVersion: 'V3' | 'V2',
      targetFocusId: number | null,
      targetDepth: LineageDepth,
      force = false
    ): Promise<{ payload: LineageApiResponse | null; seq: number }> => {
      // Cancela requisição em voo para impedir race condition ao trocar V2/V3 ou foco
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const seq = ++requestSeqRef.current;

      const cacheKey = `lineage_v3_${targetFocusId || 'global'}_${targetDepth}_${targetVersion}`;

      if (!force) {
        const cached = getCached<LineageApiResponse>(cacheKey);
        if (cached && (!cached.engine || cached.engine === targetVersion)) {
          return { payload: cached, seq };
        }
      }

      try {
        const params = new URLSearchParams();
        params.set('version', targetVersion);
        params.set('depth', String(targetDepth));
        if (targetFocusId !== null) {
          params.set('rootDocId', String(targetFocusId));
        }
        if (force) {
          params.set('force', 'true');
        }

        const res = await fetch(`/api/oracle/lineage?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401) {
          // Sessão expirada: navegação client-side para a tela de
          // conexão, sem recarregar o app inteiro.
          router.push('/connect');
          return { payload: null, seq };
        }
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errPayload?.error || 'Falha ao consultar linhagem no Oracle');
        }
        const data = (await res.json()) as LineageApiResponse & { error?: string };
        if (data.error) throw new Error(data.error);

        // Descarta respostas obsoletas ou de outro motor
        if (seq !== requestSeqRef.current || (data.engine && data.engine !== targetVersion)) {
          return { payload: null, seq };
        }

        setCached(cacheKey, data);
        return { payload: data, seq };
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { payload: null, seq };
        }
        if (seq !== requestSeqRef.current) return { payload: null, seq };
        const message = err instanceof Error ? err.message : 'Erro ao carregar dados de linhagem';
        console.warn('[Linhagem] Erro ao carregar linhagem:', message);
        toast.error(message);
        return { payload: null, seq };
      }
    },
    [getCached, setCached, router]
  );

  const runLineageLoad = useCallback(
    (
      targetVersion: 'V3' | 'V2',
      targetFocusId: number | null,
      targetDepth: LineageDepth,
      force = false
    ) =>
      loadLineage(targetVersion, targetFocusId, targetDepth, force).then(
        ({ payload, seq }) => {
          // Resposta de requisição substituída: quem manda no estado
          // (inclusive no indicador de carregamento) é a mais recente.
          if (seq !== requestSeqRef.current) return;
          if (payload) {
            setRawNodes(payload.nodes || []);
            setRawEdges(payload.edges || []);
            setClusters(payload.clusters || []);
            setAvailableDocs(payload.availableDocs || []);
          }
          setLoading(false);
        }
      ),
    [loadLineage]
  );

  // Atualizar a partir da toolbar: o setState síncrono é do handler,
  // não de um efeito.
  const refreshLineage = useCallback(() => {
    setLoading(true);
    runLineageLoad(resolvedVersion, focusDocId, depth, true);
  }, [runLineageLoad, resolvedVersion, focusDocId, depth]);

  // Aguarda hidratação do UIContext (app_doc_version no sessionStorage) antes da primeira carga.
  // A visão de versões busca os próprios dados; o fluxo de dados só é
  // consultado nas visões de colunas/rede. A limpeza na troca de motor
  // acontece no ajuste de render acima, então aqui só resta buscar —
  // inclusive já com o foco limpo, quando ele foi resetado.
  useEffect(() => {
    if (!isMounted || viewMode === 'versoes') return;

    runLineageLoad(resolvedVersion, focusDocId, depth);
  }, [isMounted, resolvedVersion, focusDocId, depth, runLineageLoad, viewMode]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Aplica filtros de UI (Cadeia/Cluster + Ações SQL + Regras SQL + Quebrados) de forma reativa sem refetch
  const { visibleNodes, visibleEdges, computedSummary } = useMemo(() => {
    const filteredEdges = rawEdges
      .map((e) => {
        const nextFields = e.fieldsMap.filter((f) => {
          if (f.originKind === 'FIELD_ACTION' && !showActions) return false;
          if (f.originKind === 'DOC_RULE' && !showRules) return false;
          if (f.linkKind === 'BROKEN' && !showBroken) return false;
          return true;
        });

        if (nextFields.length === 0) return null;

        const hasFieldActions = nextFields.some((f) => f.originKind === 'FIELD_ACTION');
        const hasDocRules = nextFields.some((f) => f.originKind === 'DOC_RULE');
        return {
          ...e,
          fieldsMap: nextFields,
          totalFields: nextFields.length,
          hasFieldActions,
          hasDocRules,
        };
      })
      .filter((e): e is ExecutiveEdgeData => e !== null);

    const clusterDocFilter =
      focusDocId === null && selectedClusterId !== null
        ? new Set(
            rawNodes.filter((n) => n.clusterId === selectedClusterId).map((n) => n.docId)
          )
        : null;

    const clusterEdges = clusterDocFilter
      ? filteredEdges.filter(
          (e) =>
            clusterDocFilter.has(Number(e.sourceDocId)) &&
            clusterDocFilter.has(Number(e.targetDocId))
        )
      : filteredEdges;

    const activeDocIds = new Set<number>();
    clusterEdges.forEach((e) => {
      activeDocIds.add(Number(e.sourceDocId));
      activeDocIds.add(Number(e.targetDocId));
    });
    if (focusDocId !== null) activeDocIds.add(focusDocId);

    const upCount = new Map<number, number>();
    const downCount = new Map<number, number>();
    clusterEdges.forEach((e) => {
      const s = Number(e.sourceDocId);
      const t = Number(e.targetDocId);
      downCount.set(s, (downCount.get(s) || 0) + 1);
      upCount.set(t, (upCount.get(t) || 0) + 1);
    });

    const filteredNodes = rawNodes
      .filter((n) => {
        if (!showBroken && n.isBroken) return false;
        if (clusterDocFilter && !clusterDocFilter.has(n.docId)) return false;
        if (activeDocIds.has(n.docId)) return true;
        return n.selfLinksCount > 0 && (!clusterDocFilter || clusterDocFilter.has(n.docId));
      })
      .map((n) => ({
        ...n,
        upstreamCount: upCount.get(n.docId) || 0,
        downstreamCount: downCount.get(n.docId) || 0,
      }));

    const finalNodeIds = new Set(filteredNodes.map((n) => n.docId));
    const finalEdges = clusterEdges.filter(
      (e) => finalNodeIds.has(Number(e.sourceDocId)) && finalNodeIds.has(Number(e.targetDocId))
    );

    const visibleClusters = new Set(filteredNodes.map((n) => n.clusterId));

    return {
      visibleNodes: filteredNodes,
      visibleEdges: finalEdges,
      computedSummary: {
        totalDocs: filteredNodes.length,
        totalEdges: finalEdges.length,
        totalFieldsLinked: finalEdges.reduce((acc, e) => acc + e.totalFields, 0),
        totalClusters: visibleClusters.size,
      },
    };
  }, [rawNodes, rawEdges, showActions, showRules, showBroken, focusDocId, selectedClusterId]);

  const showChainOverviewGrid =
    focusDocId === null &&
    selectedClusterId === null &&
    clusters.length > 1 &&
    visibleNodes.length > 15 &&
    !forceExpandAllChains &&
    viewMode === 'columns';

  const clusterDetailsMap = useMemo(() => {
    const map = new Map<number, LineageDocNodeData[]>();
    visibleNodes.forEach((n) => {
      if (!map.has(n.clusterId)) map.set(n.clusterId, []);
      map.get(n.clusterId)!.push(n);
    });
    map.forEach((list) =>
      list.sort(
        (a, b) =>
          b.upstreamCount + b.downstreamCount - (a.upstreamCount + a.downstreamCount) ||
          a.docId - b.docId
      )
    );
    return map;
  }, [visibleNodes]);

  const handleInspectNode = useCallback(
    (docId: number) => {
      const nodeObj = visibleNodes.find((n) => n.docId === docId) || rawNodes.find((n) => n.docId === docId);
      if (!nodeObj) return;

      const upstream: LineageEdgeDetails[] = visibleEdges
        .filter((e) => Number(e.targetDocId) === docId)
        .map((e) => {
          const sDoc = rawNodes.find((n) => String(n.docId) === String(e.sourceDocId));
          return {
            id: e.id,
            sourceDocId: String(e.sourceDocId),
            sourceDocTitle: sDoc?.title,
            targetDocId: String(e.targetDocId),
            targetDocTitle: nodeObj.title,
            totalFields: e.totalFields,
            fieldsMap: e.fieldsMap || [],
            isHybridV2: e.isHybridV2,
            isBroken: e.isBroken,
          };
        });

      const downstream: LineageEdgeDetails[] = visibleEdges
        .filter((e) => Number(e.sourceDocId) === docId)
        .map((e) => {
          const tDoc = rawNodes.find((n) => String(n.docId) === String(e.targetDocId));
          return {
            id: e.id,
            sourceDocId: String(e.sourceDocId),
            sourceDocTitle: nodeObj.title,
            targetDocId: String(e.targetDocId),
            targetDocTitle: tDoc?.title,
            totalFields: e.totalFields,
            fieldsMap: e.fieldsMap || [],
            isHybridV2: e.isHybridV2,
            isBroken: e.isBroken,
          };
        });

      setSelectedEdgeDetails(null);
      setSelectedNodeDetails({
        docId: nodeObj.docId,
        title: nodeObj.title,
        version: nodeObj.version,
        versionType: nodeObj.versionType,
        tech: nodeObj.tech,
        totalFields: nodeObj.totalFields,
        isLegacyV2: nodeObj.isLegacyV2,
        isBroken: nodeObj.isBroken,
        selfFields: nodeObj.selfFields || [],
        upstreamEdges: upstream,
        downstreamEdges: downstream,
      });
      setDrawerOpen(true);
    },
    [visibleNodes, visibleEdges, rawNodes]
  );

  const handleInspectEdge = useCallback(
    (edgeData: ExecutiveEdgeData) => {
      const sourceDoc = rawNodes.find((n) => String(n.docId) === String(edgeData.sourceDocId));
      const targetDoc = rawNodes.find((n) => String(n.docId) === String(edgeData.targetDocId));

      setSelectedNodeDetails(null);
      setSelectedEdgeDetails({
        id: edgeData.id,
        sourceDocId: String(edgeData.sourceDocId),
        sourceDocTitle: sourceDoc?.title,
        targetDocId: String(edgeData.targetDocId),
        targetDocTitle: targetDoc?.title,
        totalFields: edgeData.totalFields,
        fieldsMap: edgeData.fieldsMap || [],
        isHybridV2: edgeData.isHybridV2,
        isBroken: edgeData.isBroken,
      });
      setDrawerOpen(true);
    },
    [rawNodes]
  );

  const handleSelectFocusDoc = useCallback((docId: number | null) => {
    setFocusDocId(docId);
    if (docId !== null) {
      setSelectedClusterId(null);
      setForceExpandAllChains(false);
    }
  }, [setFocusDocId, setSelectedClusterId, setForceExpandAllChains]);

  const handleSelectCluster = useCallback((clusterId: number | null) => {
    setSelectedClusterId(clusterId);
    if (clusterId !== null) {
      setForceExpandAllChains(false);
    }
  }, [setSelectedClusterId, setForceExpandAllChains]);

  return (
    <div className="flex flex-col space-y-4">
      {/* 1. Header Padronizado */}
      <div className="pb-3 border-b border-[var(--border-subtle)]">
        <PageHeader
          title="Grafo Global de Linhagem & Dependências"
          subtitle={
            viewMode === 'versoes'
              ? 'História das versões de cada documento: de onde cada versão veio e para onde ela foi'
              : 'Rastreamento estrutural de fluxo de dados entre documentos via Ações e Regras SQL (Oracle DBAMV)'
          }
          icon={GitFork}
          badge={
            <Badge
              variant="outline"
              suppressHydrationWarning
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border-[#CBE2DF] bg-[#E7F4F3] text-[#0F3D42]"
            >
              Motor {resolvedVersion}
            </Badge>
          }
          action={
            viewMode === 'versoes' ? undefined : (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-3 bg-white px-3.5 py-1.5 rounded-full border border-[#DCE7E5] text-xs shadow-2xs flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0F4C52]" />
                  <span className="font-semibold text-[#0F2022] text-[11px]">Ação SQL</span>
                </div>
                <div className="w-px h-3 bg-[#DCE7E5]" />
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1D6E76]" />
                  <span className="font-semibold text-[#0F2022] text-[11px]">Regra SQL</span>
                </div>
                <div className="w-px h-3 bg-[#DCE7E5]" />
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C87D1A]" />
                  <span className="font-semibold text-[#8E5409] text-[11px]">Legado V2</span>
                </div>
                <div className="w-px h-3 bg-[#DCE7E5]" />
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C83E3B]" />
                  <span className="font-semibold text-[#A12B29] text-[11px]">Quebrado</span>
                </div>
                <div className="hidden md:block w-px h-3 bg-[#DCE7E5]" />
                <div className="hidden md:flex items-center gap-1 text-[#6C8285] text-[11px]">
                  <Info size={13} className="text-[#0F4C52]" />
                  <span>Clique no fluxo para ver SQL</span>
                </div>
              </div>
            </div>
            )
          }
        />
      </div>

      {viewMode === 'versoes' ? (
        <>
          {/* Alternância de visões + história das versões */}
          <div className="bg-white border border-[#DCE7E5] rounded-[18px] p-3.5 shadow-[var(--shadow-sm)]">
            <LineageViewToggle viewMode={viewMode} onChangeViewMode={setViewMode} />
          </div>
          <LineageVersionsView />
        </>
      ) : (
        <>
      {/* 2. Toolbar Híbrida */}
      <LineageToolbar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        totalDocs={computedSummary.totalDocs}
        totalEdges={computedSummary.totalEdges}
        totalFieldsLinked={computedSummary.totalFieldsLinked}
        totalClusters={computedSummary.totalClusters}
        focusDocId={focusDocId}
        onSelectFocusDoc={handleSelectFocusDoc}
        depth={depth}
        onChangeDepth={setDepth}
        availableDocs={availableDocs}
        clusters={clusters}
        selectedClusterId={selectedClusterId}
        onSelectCluster={handleSelectCluster}
        showActions={showActions}
        onToggleActions={() => setShowActions((v) => !v)}
        showRules={showRules}
        onToggleRules={() => setShowRules((v) => !v)}
        showBroken={showBroken}
        onToggleBroken={() => setShowBroken((v) => !v)}
        onRefresh={refreshLineage}
        loading={loading}
      />

      {/* 3. Canvas Principal (Grade de Cadeias, Colunas ou Rede ELK/Cytoscape) */}
      <div
        className="w-full bg-[#FAFBFB] rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] relative overflow-hidden"
        style={{ height: 'calc(100vh - 235px)', minHeight: '560px' }}
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-[#6C8285]">
            <Loader2 className="animate-spin text-[#0F3D42]" size={36} />
            <p className="text-xs font-semibold">Mapeando linhagem executiva ({resolvedVersion})...</p>
          </div>
        ) : visibleNodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-[var(--text-muted)] p-6 text-center">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Nenhum vínculo de dependência encontrado para os filtros atuais.
            </p>
            <p className="text-xs text-[var(--text-muted)] max-w-md">
              Ajuste os filtros de Ações/Regras/Quebrados, troque a cadeia selecionada ou retorne para a visão global.
            </p>
            <button
              type="button"
              onClick={() => {
                setShowActions(true);
                setShowRules(true);
                setShowBroken(true);
                setSelectedClusterId(null);
                setForceExpandAllChains(false);
                handleSelectFocusDoc(null);
              }}
              className="mt-1 px-4 py-2 rounded-full sylva-lime-btn text-xs font-bold transition-all cursor-pointer"
            >
              Resetar Filtros e Visão Global
            </button>
          </div>
        ) : showChainOverviewGrid ? (
          <div className="h-full overflow-y-auto scrollbar-thin p-5 md:p-6 space-y-5">
            {/* Barra introdutória do Mapa de Cadeias */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-[#DCE7E5] shadow-2xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <GitBranch size={15} className="text-[#0F3D42]" />
                  <h3 className="text-sm font-bold text-[#0F2022]">
                    Mapa Executivo de Cadeias ({clusters.length} cadeias independentes)
                  </h3>
                </div>
                <p className="text-xs text-[#465B5E]">
                  Selecione uma cadeia para explorar seu fluxo em colunas sem poluição visual, ou clique direto em um
                  documento para abrir o Modo Foco.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('network')}
                  className="px-3 py-1.5 rounded-full bg-[#F4F7F7] hover:bg-[#E7F4F3] border border-[#DCE7E5] text-xs font-semibold text-[#0F2022] flex items-center gap-1.5 cursor-pointer"
                >
                  <Network size={13} className="text-[#0F3D42]" />
                  <span>Ver Rede ELK</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForceExpandAllChains(true)}
                  className="px-3 py-1.5 rounded-full bg-[#F4F7F7] hover:bg-[#E7F0EF] border border-[#DCE7E5] text-xs font-semibold text-[#465B5E] hover:text-[#0F2022] flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers size={13} />
                  <span>Abrir todas no canvas</span>
                </button>
              </div>
            </div>

            {/* Grade de Cards de Cadeias */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {clusters.map((cluster) => {
                const clusterNodes = clusterDetailsMap.get(cluster.clusterId) || [];
                if (clusterNodes.length === 0) return null;

                return (
                  <div
                    key={cluster.clusterId}
                    onClick={() => handleSelectCluster(cluster.clusterId)}
                    className="group rounded-[18px] bg-white border border-[#DCE7E5] hover:border-[#0F4C52]/50 p-4 flex flex-col justify-between gap-3.5 transition-all cursor-pointer shadow-[var(--shadow-sm)] hover:shadow-md"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tone-success border">
                          Cadeia {cluster.clusterId}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {cluster.hasLegacyV2 && (
                            <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold tone-warning border">
                              Legado V2
                            </span>
                          )}
                          {cluster.hasBroken && (
                            <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold tone-danger border flex items-center gap-1">
                              <AlertTriangle size={10} />
                              Quebrado
                            </span>
                          )}
                        </div>
                      </div>

                      <h4 className="font-bold text-sm text-[#0F2022] group-hover:text-[#0F3D42] transition-colors line-clamp-1">
                        {cluster.label.replace(/^Cadeia \d+ · /, '')}
                      </h4>

                      <div className="flex items-center gap-2 text-[11px] text-[#465B5E] font-medium">
                        <span>
                          <b className="text-[#0F2022]">{cluster.docCount}</b> docs
                        </span>
                        <span className="opacity-40">•</span>
                        <span>
                          <b className="text-[#0F2022]">{cluster.edgeCount}</b> fluxos
                        </span>
                        <span className="opacity-40">•</span>
                        <span className="text-[#0F4C52] font-bold">
                          {cluster.totalFieldsLinked} {cluster.totalFieldsLinked === 1 ? 'vínculo' : 'vínculos'}
                        </span>
                      </div>
                    </div>

                    {/* Principais documentos da cadeia */}
                    <div className="space-y-1 pt-2 border-t border-[#E9F0EF]">
                      {clusterNodes.slice(0, 4).map((doc) => (
                        <button
                          key={doc.docId}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectFocusDoc(doc.docId);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-xl bg-[#F4F7F7] hover:bg-[#E7F4F3] border border-[#E9F0EF] hover:border-[#CBE2DF] text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          title={`Focar no Doc ${doc.docId}`}
                        >
                          <span className="truncate text-[#0F2022] font-medium">
                            <span className="font-mono font-bold text-[#0F3D42] mr-1.5">{doc.docId}</span>
                            {doc.title}
                          </span>
                          <Focus size={11} className="text-[#6C8285] shrink-0" />
                        </button>
                      ))}
                      {clusterNodes.length > 4 && (
                        <p className="text-[10.5px] text-[#6C8285] px-1 pt-0.5">
                          + {clusterNodes.length - 4} outro(s) documento(s) nesta cadeia
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#E9F0EF] text-xs font-semibold text-[#0F4C52] group-hover:text-[#0F3D42]">
                      <span>Explorar fluxo em colunas</span>
                      <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewMode === 'columns' ? (
          <LineageColumnExplorer
            nodes={visibleNodes}
            edges={visibleEdges}
            focusDocId={focusDocId}
            isDark={isDark}
            onInspectNode={handleInspectNode}
            onInspectEdge={handleInspectEdge}
            onFocusDoc={handleSelectFocusDoc}
          />
        ) : (
          <LineageNetworkGraph
            nodes={visibleNodes}
            edges={visibleEdges}
            focusDocId={focusDocId}
            isDark={isDark}
            onInspectNode={handleInspectNode}
            onInspectEdge={handleInspectEdge}
            onFocusDoc={handleSelectFocusDoc}
          />
        )}
      </div>

      {/* 4. Drawer Lateral de Detalhamento de Campos, Regras e SQL */}
      <LineageDetailsDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        edgeDetails={selectedEdgeDetails}
        nodeDetails={selectedNodeDetails}
        onFocusDoc={handleSelectFocusDoc}
        onSelectEdge={(edge) => {
          setSelectedNodeDetails(null);
          setSelectedEdgeDetails(edge);
        }}
      />
        </>
      )}
    </div>
  );
}

export default function LineagePage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-[var(--text-muted)]">Carregando grafo de linhagem...</div>}>
      <LineageFlowContent />
    </Suspense>
  );
}
