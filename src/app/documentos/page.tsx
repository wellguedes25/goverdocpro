"use client";

import { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { FileText, AlertTriangle } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { safeSessionSetItem } from '@/lib/safe-storage';
import { PageHeader } from '@/components/ui/PageHeader';
import { PeriodSelector } from '@/components/ui/PeriodSelector';
import { getPeriodCacheKey, type PeriodFilter } from '@/lib/period';
import { parseDateTimestamp } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { DocumentosToolbar } from '@/components/documentos/DocumentosToolbar';
import { DocumentosTable } from '@/components/documentos/DocumentosTable';
import { DocumentosCardsGrid } from '@/components/documentos/DocumentosCardsGrid';
import {
  DocumentDetailsModal,
  type DocumentDetailsTab,
  type ProfileItem,
} from '@/components/documentos/DocumentDetailsModal';
import type { HospitalMapping } from '@/lib/storage';
import type { OracleRow } from '@/lib/oracle';

/** Resposta de /api/oracle/execute. */
interface OracleExecuteResponse<Row> {
  rows?: Row[];
  error?: string;
}

/** Trecho usado de /api/connections. */
interface ConnectionsResponse {
  connections?: Array<{ id: string; name: string }>;
  activeConnectionId?: string | null;
  hospitalsMapping?: HospitalMapping[];
}

type GetCached = <T>(key: string) => T | null;
type SetCached = <T>(key: string, value: T, options?: { persistToSession?: boolean }) => void;

interface ModalResourceOptions<Row> {
  enabled: boolean;
  query: string;
  cacheKey: string;
  docId: string;
  version: 'V2' | 'V3';
  getCached: GetCached;
  setCached: SetCached;
  validateCache?: (rows: Row[]) => boolean;
  /** Complemento de "Erro HTTP {status} ..." quando a API não manda mensagem. */
  httpErrorSuffix: string;
  networkError: string;
  logNetworkError?: string;
  clearDataOnHttpError?: boolean;
}

type ModalResourceResult<Row> =
  | { kind: 'ok'; rows: Row[] }
  | { kind: 'error'; message: string; clearData: boolean };

function readModalCache<Row>(
  getCached: GetCached,
  cacheKey: string,
  validateCache?: (rows: Row[]) => boolean
): Row[] | null {
  const cached = getCached<Row[]>(cacheKey);
  if (!Array.isArray(cached)) return null;
  if (validateCache && !validateCache(cached)) return null;
  return cached;
}

/** Cache de metadados só é válido se tiver as colunas da consulta atual. */
function isValidMetadataCache(rows: OracleRow[]): boolean {
  return (
    rows.length === 0 ||
    ('SN_PUBLICADO' in rows[0] &&
      'TP_VERSAO' in rows[0] &&
      'VALOR_VERSAO' in rows[0] &&
      'QUANTIDADE_CAMPOS' in rows[0])
  );
}

/**
 * Recurso do modal de detalhes (metadados, ações, regras, campos, perfis):
 * cache do UIContext + /api/oracle/execute.
 *
 * Abertura/troca de documento ou versão e fechamento ajustam o estado
 * durante o render (padrão "adjusting state when props change"), aplicando
 * o cache de imediato ou ligando o loading; o efeito só sincroniza com a
 * API e atualiza o estado na resposta, descartando respostas obsoletas.
 * O refresh manual é disparado por handler de evento.
 */
function useModalOracleResource<Row>(options: ModalResourceOptions<Row>) {
  const {
    enabled,
    query,
    cacheKey,
    docId,
    version,
    getCached,
    setCached,
    validateCache,
    httpErrorSuffix,
    networkError,
    logNetworkError,
    clearDataOnHttpError,
  } = options;

  const [data, setData] = useState<Row[]>(() =>
    enabled ? readModalCache(getCached, cacheKey, validateCache) ?? [] : []
  );
  const [loading, setLoading] = useState(
    () => enabled && readModalCache(getCached, cacheKey, validateCache) === null
  );
  const [error, setError] = useState<string | null>(null);

  // Busca pura (cache -> API -> grava cache), sem tocar em estado.
  const fetchResource = useCallback(
    async (force: boolean): Promise<ModalResourceResult<Row>> => {
      if (!force) {
        const cached = readModalCache(getCached, cacheKey, validateCache);
        if (cached) return { kind: 'ok', rows: cached };
      }
      try {
        const res = await fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query,
            version,
            params: { CD_DOCUMENTO: String(docId).trim() },
            forceRefresh: force,
          }),
        });
        const result = (await res.json()) as OracleExecuteResponse<Row>;
        if (!res.ok || result.error) {
          return {
            kind: 'error',
            message: result.error || `Erro HTTP ${res.status} ${httpErrorSuffix}`,
            clearData: Boolean(clearDataOnHttpError),
          };
        }
        const rows = result.rows || [];
        setCached(cacheKey, rows);
        return { kind: 'ok', rows };
      } catch (err) {
        if (logNetworkError) console.error(logNetworkError, err);
        return { kind: 'error', message: networkError, clearData: false };
      }
    },
    [
      query,
      cacheKey,
      docId,
      version,
      getCached,
      setCached,
      validateCache,
      httpErrorSuffix,
      networkError,
      logNetworkError,
      clearDataOnHttpError,
    ]
  );

  // Abertura/troca de documento, versão ou escopo de cache (identidade de
  // fetchResource, via getCached/setCached) e fechamento: ajusta cache,
  // loading e erro durante o render, antes da primeira pintura.
  const resourceKey = enabled ? cacheKey : null;
  const [prevResource, setPrevResource] = useState<{
    key: string | null;
    fetcher: typeof fetchResource;
  } | null>(null);
  if (!prevResource || prevResource.key !== resourceKey || prevResource.fetcher !== fetchResource) {
    setPrevResource({ key: resourceKey, fetcher: fetchResource });
    if (resourceKey) {
      const cached = readModalCache(getCached, cacheKey, validateCache);
      if (cached) {
        setData(cached);
        setError(null);
        setLoading(false);
      } else {
        setError(null);
        setLoading(true);
      }
    } else if (prevResource?.key) {
      setData([]);
      setError(null);
    }
  }

  const applyResult = useCallback((result: ModalResourceResult<Row>) => {
    if (result.kind === 'ok') {
      setData(result.rows);
      setError(null);
    } else {
      setError(result.message);
      if (result.clearData) setData([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchResource(false).then(result => {
      if (!cancelled) applyResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, fetchResource, applyResult]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchResource(true).then(applyResult);
  }, [fetchResource, applyResult]);

  return { data, loading, error, refresh };
}

function normalizeDocumentRow(r: unknown): OracleRow {
  if (!r || typeof r !== 'object') return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    const rawKey = k.replace(/"/g, '').trim();
    const upperKey = rawKey.toUpperCase();
    let key = rawKey;
    if (upperKey === 'CÃ“DIGO' || upperKey === 'CODIGO' || upperKey === 'CD_DOCUMENTO') {
      key = 'CÓDIGO';
    } else if (upperKey === 'DOCUMENTO CLÍNICO' || upperKey === 'DS_DOCUMENTO' || upperKey === 'NM_TITULO') {
      key = 'NOME';
    } else if (
      upperKey === 'ÃšLTIMO USO' ||
      upperKey === 'ULTIMO USO' ||
      upperKey === 'LTIMO USO' ||
      upperKey === 'ULTIMO_USO' ||
      upperKey === 'ULT. GERAL' ||
      upperKey === 'DT_ULTIMO_GERAL'
    ) {
      key = 'ÚLTIMO USO';
    }
    clean[key] = v;
  }
  return clean;
}

export default function DocumentosPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-[var(--muted)]">Carregando catálogo de documentos...</div>}>
      <DocumentosContent />
    </Suspense>
  );
}

function DocumentosContent() {
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get('search') || '';
  const { 
    oracleData, 
    setOracleData, 
    columnWidths, 
    setColumnWidth, 
    docVersion,
    periodFilter,
    setPeriodFilter,
    setActiveConnInfo,
    getCached,
    setCached,
    isMounted
  } = useUI();
  // Começa carregando: a primeira pintura mostra o esqueleto da tabela,
  // nunca o estado vazio ("0 de 0 documentos") antes do primeiro fetch.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeHospitals, setActiveHospitals] = useState<HospitalMapping[]>([]);
  const [selectedHospitals, setSelectedHospitals] = useState<string[]>([]);
  const [prevUrlSearch, setPrevUrlSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [currentPage, setCurrentPage] = useState(1);

  if (urlSearch && urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    setSearchTerm(urlSearch);
    setCurrentPage(1);
  }

  // Volta para a primeira página quando a busca ou os dados mudam
  // (ajuste durante o render, sem efeito).
  const [prevPageReset, setPrevPageReset] = useState({ searchTerm, oracleData });
  if (prevPageReset.searchTerm !== searchTerm || prevPageReset.oracleData !== oracleData) {
    setPrevPageReset({ searchTerm, oracleData });
    setCurrentPage(1);
  }
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' | null }>({
    key: 'ÚLTIMO USO',
    direction: 'desc'
  });
  const [pageSize, setPageSize] = useState<number>(25);

  // Estados para Modal Unificado de Detalhes e Perfis do Documento
  const [modalDoc, setModalDoc] = useState<{ id: string; name?: string; initialTab: DocumentDetailsTab } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Recursos do modal unificado de detalhes e perfis do documento
  const activeVersion = docVersion || 'V3';
  const modalDocId = modalDoc?.id || '';
  const modalEnabled = modalOpen && Boolean(modalDoc?.id);

  const {
    data: profileData,
    loading: profileLoading,
    error: profileError,
    refresh: refreshProfile,
  } = useModalOracleResource<ProfileItem>({
    enabled: modalEnabled,
    query: 'PROFILE',
    cacheKey: `profile_${modalDocId}_${activeVersion}`,
    docId: modalDocId,
    version: activeVersion,
    getCached,
    setCached,
    httpErrorSuffix: 'ao carregar perfis vinculados.',
    networkError: 'Falha de comunicação com o servidor Oracle ao buscar perfis.',
    logNetworkError: 'Erro ao carregar perfis:',
    clearDataOnHttpError: true,
  });

  const {
    data: metadata,
    loading: metadataLoading,
    error: metadataError,
    refresh: refreshMetadata,
  } = useModalOracleResource<OracleRow>({
    enabled: modalEnabled,
    query: 'METADATA',
    cacheKey: `meta_v2_${modalDocId}_${activeVersion}`,
    docId: modalDocId,
    version: activeVersion,
    getCached,
    setCached,
    validateCache: isValidMetadataCache,
    httpErrorSuffix: 'ao carregar metadados técnicos.',
    networkError: 'Falha de comunicação com o servidor Oracle. Verifique a conexão ativa.',
    logNetworkError: 'Erro ao carregar metadados técnicos:',
    clearDataOnHttpError: true,
  });

  const {
    data: metadataActions,
    loading: metadataActionsLoading,
    error: metadataActionsError,
    refresh: refreshActions,
  } = useModalOracleResource<OracleRow>({
    enabled: modalEnabled,
    query: 'ACTIONS',
    cacheKey: `actions_${modalDocId}_${activeVersion}`,
    docId: modalDocId,
    version: activeVersion,
    getCached,
    setCached,
    httpErrorSuffix: 'ao carregar vínculos SQL.',
    networkError: 'Falha na comunicação com o servidor.',
  });

  const {
    data: metadataRules,
    loading: metadataRulesLoading,
    error: metadataRulesError,
    refresh: refreshRules,
  } = useModalOracleResource<OracleRow>({
    enabled: modalEnabled,
    query: 'RULES',
    cacheKey: `rules_v2_${modalDocId}_${activeVersion}`,
    docId: modalDocId,
    version: activeVersion,
    getCached,
    setCached,
    httpErrorSuffix: 'ao carregar regras.',
    networkError: 'Falha na comunicação com o servidor.',
  });

  const {
    data: metadataFields,
    loading: metadataFieldsLoading,
    error: metadataFieldsError,
    refresh: refreshFields,
  } = useModalOracleResource<OracleRow>({
    enabled: modalEnabled,
    query: 'FIELDS',
    cacheKey: `fields_v2_${modalDocId}_${activeVersion}`,
    docId: modalDocId,
    version: activeVersion,
    getCached,
    setCached,
    httpErrorSuffix: 'ao carregar campos.',
    networkError: 'Falha na comunicação com o servidor.',
  });

  const handleOpenDocumentModal = (code: string, name?: string, initialTab: DocumentDetailsTab = 'specs') => {
    setModalDoc({ id: code, name: name || `Documento #${code}`, initialTab });
    setModalOpen(true);
  };

  // Controle de redimensionamento de colunas
  const resizingCol = useRef<{ name: string; startX: number; startWidth: number } | null>(null);

  // Guarda da requisição em voo (ref, não estado): o AbortController da
  // requisição atual fica aqui. Uma nova busca cancela a anterior em vez
  // de ser suprimida pela guarda baseada em estado — era essa guarda que
  // deixava o catálogo vazio no primeiro carregamento.
  const fetchAbortRef = useRef<AbortController | null>(null);

  // Carrega documentos do Oracle.
  // Uma nova busca cancela a requisição anterior (AbortController em ref):
  // trocar de versão ou período durante o carregamento não suprime o
  // fetch nem deixa dados obsoletos na tela.
  const fetchInitialData = useCallback(
    async (isManual = false, versionOverride?: 'V2' | 'V3', periodOverride?: PeriodFilter) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const targetVersion = versionOverride || docVersion || 'V3';
      const targetPeriod = periodOverride || periodFilter;
      setLoading(true);
      setError('');

      if (isManual) setOracleData(null);

      try {
        const resData = await fetch('/api/connections', { signal: controller.signal });
        const storage = (await resData.json()) as ConnectionsResponse;

        const active = storage.connections?.find(c => c.id === storage.activeConnectionId);
        const hospitals = storage.hospitalsMapping
          ? storage.hospitalsMapping.filter(h => h.ativo)
          : [];
        setActiveHospitals(hospitals);
        if (active) {
          setActiveConnInfo({
            id: active.id,
            name: active.name,
            activeHospitals: hospitals,
          });
        }

        if (!storage.activeConnectionId) {
          setError('Nenhuma conexão ativa configurada. Vá em Configurações > Conexões.');
          setLoading(false);
          return;
        }

        const execRes = await fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: 'DOCUMENTOS',
            version: targetVersion,
            period: targetPeriod,
            forceRefresh: isManual,
          }),
          signal: controller.signal,
        });

        const execData = (await execRes.json()) as OracleExecuteResponse<OracleRow>;
        if (!execRes.ok || execData.error) {
          setError(execData.error || 'Falha ao executar consulta no Oracle.');
          setOracleData([]);
        } else {
          const rawRows = execData.rows || [];
          const rows = rawRows.map(normalizeDocumentRow);
          setOracleData(rows);
          const connId = active?.id || storage.activeConnectionId || 'default';
          safeSessionSetItem(
            `oracle_documentos_data_v2_${connId}_${targetVersion}_${getPeriodCacheKey(targetPeriod)}`,
            JSON.stringify(rows)
          );
        }
      } catch (err) {
        // Requisição cancelada por uma busca mais recente: não é erro e não
        // toca no estado; a busca nova assume o carregamento.
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(
          err instanceof Error && err.message ? err.message : 'Erro de conexão com a API.'
        );
      } finally {
        setLoading(false);
      }
    },
    [docVersion, periodFilter, setActiveConnInfo, setOracleData]
  );

  // Carregamento inicial de conexões e hospitais sempre atualizado.
  // Aguarda a montagem (isMounted): o docVersion só é hidratado do
  // sessionStorage depois da montagem, e buscar antes disso fazia o
  // efeito rodar duas vezes — a segunda execução era suprimida pela
  // guarda de loading e o catálogo ficava vazio até o refresh manual.
  useEffect(() => {
    if (!isMounted) return;
    const currentVersion = docVersion || 'V3';
    const currentPeriod = periodFilter;
    let isCurrent = true;

    fetch('/api/connections')
      .then(res => res.json())
      .then((storage: ConnectionsResponse) => {
        if (!isCurrent) return;
        const active = storage.connections?.find(c => c.id === storage.activeConnectionId);
        const hospitals = storage.hospitalsMapping
          ? storage.hospitalsMapping.filter(h => h.ativo)
          : [];
        if (active) {
          setActiveConnInfo({
            id: active.id,
            name: active.name,
            activeHospitals: hospitals,
          });
        }
        setActiveHospitals(hospitals);

        // Verifica cache com chave isolada pela conexão ativa e período
        const connId = active?.id || storage.activeConnectionId || 'default';
        const cacheKey = `oracle_documentos_data_v2_${connId}_${currentVersion}_${getPeriodCacheKey(currentPeriod)}`;
        const cached = typeof window !== 'undefined' ? sessionStorage.getItem(cacheKey) : null;

        if (cached) {
          try {
            const rawCached: unknown = JSON.parse(cached);
            if (!Array.isArray(rawCached)) {
              // Cache corrompido (não é lista de linhas): busca de novo.
              void fetchInitialData(true, currentVersion, currentPeriod);
              return;
            }
            setOracleData(rawCached.map(normalizeDocumentRow));
            setLoading(false);
          } catch {
            void fetchInitialData(true, currentVersion, currentPeriod);
          }
        } else {
          void fetchInitialData(false, currentVersion, currentPeriod);
        }
      })
      .catch(err => {
        console.error('Erro ao carregar conexões:', err);
        void fetchInitialData(false, currentVersion, currentPeriod);
      });

    return () => {
      isCurrent = false;
      fetchAbortRef.current?.abort();
    };
  }, [docVersion, periodFilter, isMounted, fetchInitialData, setActiveConnInfo, setOracleData]);

  const handleRefreshModal = () => {
    if (!modalDoc?.id) return;
    refreshMetadata();
    refreshActions();
    refreshRules();
    refreshFields();
    refreshProfile();
  };

  // --- Filtros e Ordenação ---
  const filteredData = useMemo(() => {
    let data = [...(oracleData || [])];

    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      data = data.filter(row => 
        Object.values(row).some(val => 
          String(val).toLowerCase().includes(lower)
        )
      );
    }

    if (sortConfig.key && sortConfig.direction) {
      const sortKey = sortConfig.key;
      const dir = sortConfig.direction === 'asc' ? 1 : -1;
      const isEmptySortVal = (val: unknown) =>
        val === null || val === undefined || (typeof val === 'string' && (val.trim() === '' || val.trim() === '-'));

      data.sort((a, b) => {
        const valA = a[sortKey];
        const valB = b[sortKey];
        const emptyA = isEmptySortVal(valA);
        const emptyB = isEmptySortVal(valB);
        if (emptyA && emptyB) return 0;
        if (emptyA) return 1;
        if (emptyB) return -1;

        const tsA = parseDateTimestamp(valA);
        const tsB = parseDateTimestamp(valB);
        if (tsA !== null && tsB !== null) {
          if (tsA !== tsB) return (tsA - tsB) * dir;
        } else {
          const numA = typeof valA === 'number' ? valA : Number(String(valA).trim());
          const numB = typeof valB === 'number' ? valB : Number(String(valB).trim());
          if (Number.isFinite(numA) && Number.isFinite(numB)) {
            if (numA !== numB) return (numA - numB) * dir;
          } else {
            const cmp = String(valA).localeCompare(String(valB), 'pt-BR', { sensitivity: 'base' });
            if (cmp !== 0) return cmp * dir;
          }
        }

        return String(a['NOME'] || '').localeCompare(String(b['NOME'] || ''), 'pt-BR', { sensitivity: 'base' });
      });
    }

    return data;
  }, [oracleData, searchTerm, sortConfig]);

  const totalPages = Math.ceil(filteredData.length / pageSize);
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, currentPage, pageSize]);

  // Colunas disponíveis
  const columns = useMemo(() => {
    if (!oracleData || oracleData.length === 0) return ['CÓDIGO', 'NOME', 'TOTAL', 'ÚLTIMO USO'];
    const rawKeys = Object.keys(oracleData[0]).map(k => k.replace(/"/g, '').trim());
    const fixedOrder = ['CÓDIGO', 'NOME'];
    const standardMetricCols = ['TOTAL', 'ÚLTIMO USO'];

    const hospitalAndOtherCols = rawKeys.filter(c => 
      !fixedOrder.includes(c) && 
      c !== 'DOCUMENTO CLÍNICO' && 
      c !== 'CD_DOCUMENTO' && 
      c !== 'DS_DOCUMENTO' &&
      c !== 'NM_TITULO' &&
      !standardMetricCols.includes(c)
    );

    const metricsPresent = standardMetricCols.filter(m => rawKeys.includes(m));

    return [...fixedOrder, ...metricsPresent, ...hospitalAndOtherCols];
  }, [oracleData]);

  // Handler de Ordenação
  const handleSort = (key: string) => {
    const defaultDescCols = new Set(['ÚLTIMO USO', 'TOTAL']);
    let direction: 'asc' | 'desc';
    if (sortConfig.key === key) {
      direction = sortConfig.direction === 'desc' ? 'asc' : 'desc';
    } else {
      direction = defaultDescCols.has(key.toUpperCase().trim()) ? 'desc' : 'asc';
    }
    setSortConfig({ key, direction });
    setCurrentPage(1);
  };

  // Redimensionamento de Colunas
  const handleResizeStart = (colName: string, e: React.MouseEvent) => {
    e.preventDefault();
    const isName = colName.toUpperCase() === 'NOME';
    const currentWidth = columnWidths[colName] || (isName ? 260 : 75);
    resizingCol.current = { name: colName, startX: e.pageX, startWidth: currentWidth };
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingCol.current) return;
      const delta = moveEvent.pageX - resizingCol.current.startX;
      const newWidth = Math.max(50, resizingCol.current.startWidth + delta);
      setColumnWidth(resizingCol.current.name, newWidth);
    };

    const handleMouseUp = () => {
      resizingCol.current = null;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Alternar Filtros de Unidades Hospitalares
  const toggleHospital = (sigla: string) => {
    setSelectedHospitals(prev => 
      prev.includes(sigla) ? prev.filter(s => s !== sigla) : [...prev, sigla]
    );
  };

  // Exportação CSV com BOM UTF-8
  const handleExportCSV = () => {
    if (!filteredData.length) return;
    const exportColumns = columns;
    const escapeCSV = (val: unknown) => {
      if (val === null || val === undefined) return '""';
      const s = String(val).replace(/"/g, '""').replace(/\n/g, ' ').replace(/\r/g, ' ');
      return `"${s}"`;
    };

    const headers = exportColumns.map(c => `"${c}"`);
    const rows = filteredData.map(row => 
      exportColumns.map(col => escapeCSV(row[col] ?? '')).join(';')
    );

    const csvContent = [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `governanca_documentos_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col space-y-5">
      {/* 1. Header Padronizado */}
      <div className="pb-3 border-b border-[var(--border)]">
        <PageHeader
          title="Catálogo Mestre de Documentos Clínicos"
          subtitle="Matriz de Adesão e Utilização em Todas as Unidades"
          icon={FileText}
          badge={
            <Badge
              variant="outline"
              suppressHydrationWarning
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border-[var(--tint-olive-border)] bg-[var(--accent)] text-[var(--accent-ink)]"
            >
              Motor {docVersion || 'V3'}
            </Badge>
          }
          action={
            <PeriodSelector value={periodFilter} onChange={setPeriodFilter} disabled={loading} />
          }
        />
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-4 p-3.5 tone-danger border rounded-2xl flex items-center gap-3 text-xs font-medium">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Toolbar */}
      <DocumentosToolbar
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        viewMode={viewMode}
        setViewMode={setViewMode}
        loading={loading}
        onRefresh={() => fetchInitialData(true)}
        onExport={handleExportCSV}
        onPrint={() => window.print()}
        activeHospitals={activeHospitals}
        selectedHospitals={selectedHospitals}
        toggleHospital={toggleHospital}
        selectAllHospitals={() => setSelectedHospitals([])}
        clearHospitalFilter={() => setSelectedHospitals([])}
        totalFiltered={filteredData.length}
        totalDocs={oracleData?.length || 0}
      />

      {/* Main Content: Documentos Table / Cards Grid */}
      {viewMode === 'table' ? (
        <DocumentosTable
          columns={columns}
          data={paginatedData}
          loading={loading}
          sortConfig={sortConfig}
          onSort={handleSort}
          onOpenModal={handleOpenDocumentModal}
          activeHospitals={activeHospitals}
          selectedHospitals={selectedHospitals}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          totalFiltered={filteredData.length}
          columnWidths={columnWidths}
          onResizeStart={handleResizeStart}
        />
      ) : (
        <DocumentosCardsGrid
          data={paginatedData}
          loading={loading}
          onOpenModal={handleOpenDocumentModal}
          activeHospitals={activeHospitals}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          totalFiltered={filteredData.length}
        />
      )}

      {/* Modal Central Unificado (Metadados, Regras, Campos & Perfis) */}
      <DocumentDetailsModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        docId={modalDoc?.id || null}
        docName={modalDoc?.name}
        docVersion={docVersion || 'V3'}
        initialTab={modalDoc?.initialTab || 'specs'}
        metadata={metadata}
        loading={metadataLoading}
        metadataError={metadataError}
        actions={metadataActions}
        actionsLoading={metadataActionsLoading}
        actionsError={metadataActionsError}
        rules={metadataRules}
        rulesLoading={metadataRulesLoading}
        rulesError={metadataRulesError}
        fields={metadataFields}
        fieldsLoading={metadataFieldsLoading}
        fieldsError={metadataFieldsError}
        profiles={profileData}
        profilesLoading={profileLoading}
        profilesError={profileError}
        onRefresh={handleRefreshModal}
      />
    </div>
  );
}
