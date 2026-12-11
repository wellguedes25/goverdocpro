'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Building2, 
  FileText, 
  Activity, 
  Clock, 
  RotateCw, 
  ArrowLeft,
  TrendingUp,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  CheckCircle2,
  Layers,
  ChevronRight
} from 'lucide-react';
import Link from 'next/link';
import { cn, formatDateTime } from '@/lib/utils';
import { useUI } from '@/context/UIContext';
import { PageHeader } from '@/components/ui/PageHeader';
import { PeriodSelector } from '@/components/ui/PeriodSelector';
import { formatPeriodLabel, getPeriodCacheKey, getPeriodQueryParams } from '@/lib/period';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { DbConnection, HospitalMapping } from '@/lib/storage';
import type { OracleRow } from '@/lib/oracle';
import { DocumentDetailsModal, type ProfileItem } from '@/components/documentos/DocumentDetailsModal';

interface DetailItem {
  CD_DOCUMENTO: string;
  NOME: string;
  VERSAO?: string;
  USO_UNIDADE: number;
  ULTIMO_USO?: string;
}

interface Top5Item {
  NOME: string;
  USO: number;
}

interface SlaItem {
  FAIXA_SLA: string;
  TOTAL: number;
}

interface HospitalStats {
  kpis: {
    TOTAL_DOCS?: number;
    DOCS_ATIVOS?: number;
    ULTIMO_REGISTRO?: string;
  };
  details: DetailItem[];
  top5: Top5Item[];
  globalTotal: number;
  versionApplied?: string;
  error?: string;
}

interface QualityStats {
  sla: SlaItem[];
  versionApplied?: string;
}

interface HospitalItem extends HospitalMapping {
  color?: string;
}

/** Resposta de /api/oracle/execute. */
interface OracleExecuteResponse<Row> {
  rows?: Row[];
  error?: string;
}

/** Trecho usado de /api/connections. */
interface ConnectionsResponse {
  activeConnectionId?: string | null;
  connections?: DbConnection[];
  hospitalsMapping?: HospitalMapping[];
}

/** Entrada de cache das estatísticas + SLA de um hospital. */
interface HospitalCacheEntry {
  stats: HospitalStats;
  quality: QualityStats;
}

type HospitalDataResult =
  | { kind: 'ok'; stats: HospitalStats; quality: QualityStats }
  | { kind: 'stats-error'; message: string }
  | { kind: 'network-error' };

export default function HospitaisPage() {
  const { docVersion, periodFilter, setPeriodFilter, getCached, setCached, setActiveConnInfo } = useUI();
  const periodLabel = useMemo(() => formatPeriodLabel(periodFilter), [periodFilter]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<HospitalStats | null>(null);
  const [qualityData, setQualityData] = useState<QualityStats | null>(null);
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);
  const [activeConnName, setActiveConnName] = useState('');
  const [activeConnId, setActiveConnId] = useState('');

  // Modal Unificado de Metadados e Perfis Integrado
  const [sidebarDoc, setSidebarDoc] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [metadata, setMetadata] = useState<OracleRow[]>([]);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [metadataActions, setMetadataActions] = useState<OracleRow[]>([]);
  const [metadataActionsLoading, setMetadataActionsLoading] = useState(false);
  const [metadataActionsError, setMetadataActionsError] = useState<string | null>(null);
  const [metadataRules, setMetadataRules] = useState<OracleRow[]>([]);
  const [metadataRulesLoading, setMetadataRulesLoading] = useState(false);
  const [metadataRulesError, setMetadataRulesError] = useState<string | null>(null);
  const [metadataFields, setMetadataFields] = useState<OracleRow[]>([]);
  const [metadataFieldsLoading, setMetadataFieldsLoading] = useState(false);
  const [metadataFieldsError, setMetadataFieldsError] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<ProfileItem[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Versão ativa resolvida com fallback
  const resolvedVersion = docVersion || 'V3';

  // Cálculos da métrica de SLA
  const slaRows = useMemo(() => qualityData?.sla || [], [qualityData]);
  const totalSigned = useMemo(() => {
    return slaRows.reduce((acc: number, r: SlaItem) => acc + Number(r.TOTAL), 0);
  }, [slaRows]);

  const within24h = useMemo(() => {
    return slaRows
      .filter((r: SlaItem) => r.FAIXA_SLA !== 'Mais de 24h')
      .reduce((acc: number, r: SlaItem) => acc + Number(r.TOTAL), 0);
  }, [slaRows]);

  const over24h = useMemo(() => {
    const item = slaRows.find((r: SlaItem) => r.FAIXA_SLA === 'Mais de 24h');
    return item ? Number(item.TOTAL) : 0;
  }, [slaRows]);

  const slaPercentage = totalSigned > 0 ? ((within24h / totalSigned) * 100).toFixed(1) : '100.0';

  const selectedHospital = hospitals[selectedIdx];

  // Busca de Metadados e Perfis para o Modal com Cache Integrado
  const fetchDocDetails = async (docId: string, force = false) => {
    setSidebarDoc(docId);
    setSidebarOpen(true);

    const metaKey = `meta_v2_${docId}_${resolvedVersion}`;
    const actionsKey = `actions_${docId}_${resolvedVersion}`;
    const rulesKey = `rules_v2_${docId}_${resolvedVersion}`;
    const fieldsKey = `fields_v2_${docId}_${resolvedVersion}`;
    const profileKey = `profile_${docId}_${resolvedVersion}`;

    if (!force) {
      const cachedMeta = getCached<OracleRow[]>(metaKey);
      const cachedActions = getCached<OracleRow[]>(actionsKey);
      const cachedRules = getCached<OracleRow[]>(rulesKey);
      const cachedFields = getCached<OracleRow[]>(fieldsKey);
      const cachedProfiles = getCached<ProfileItem[]>(profileKey);
      const isValidMetaCache =
        Array.isArray(cachedMeta) &&
        (cachedMeta.length === 0 ||
          ('SN_PUBLICADO' in cachedMeta[0] &&
            'TP_VERSAO' in cachedMeta[0] &&
            'VALOR_VERSAO' in cachedMeta[0] &&
            'QUANTIDADE_CAMPOS' in cachedMeta[0]));

      if (isValidMetaCache && cachedActions && cachedRules && cachedFields && cachedProfiles) {
        setMetadata(cachedMeta);
        setMetadataActions(cachedActions);
        setMetadataRules(cachedRules);
        setMetadataFields(cachedFields);
        setProfileData(cachedProfiles);
        setMetadataError(null);
        setMetadataActionsError(null);
        setMetadataRulesError(null);
        setMetadataFieldsError(null);
        setProfileError(null);
        setMetadataLoading(false);
        setMetadataActionsLoading(false);
        setMetadataRulesLoading(false);
        setMetadataFieldsLoading(false);
        setProfileLoading(false);
        return;
      }
    }

    setMetadataLoading(true);
    setMetadataActionsLoading(true);
    setMetadataRulesLoading(true);
    setMetadataFieldsLoading(true);
    setProfileLoading(true);
    setMetadataError(null);
    setMetadataActionsError(null);
    setMetadataRulesError(null);
    setMetadataFieldsError(null);
    setProfileError(null);

    const cleanId = String(docId).trim();

    try {
      const [resMeta, resActions, resRules, resFields, resProfiles] = await Promise.all([
        fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'METADATA', version: resolvedVersion, params: { CD_DOCUMENTO: cleanId }, forceRefresh: force })
        }).then(r => r.json()),
        fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'ACTIONS', version: resolvedVersion, params: { CD_DOCUMENTO: cleanId }, forceRefresh: force })
        }).then(r => r.json()),
        fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'RULES', version: resolvedVersion, params: { CD_DOCUMENTO: cleanId }, forceRefresh: force })
        }).then(r => r.json()),
        fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'FIELDS', version: resolvedVersion, params: { CD_DOCUMENTO: cleanId }, forceRefresh: force })
        }).then(r => r.json()),
        fetch('/api/oracle/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'PROFILE', version: resolvedVersion, params: { CD_DOCUMENTO: cleanId }, forceRefresh: force })
        }).then(r => r.json())
      ]);

      const metaResult = resMeta as OracleExecuteResponse<OracleRow>;
      const actionsResult = resActions as OracleExecuteResponse<OracleRow>;
      const rulesResult = resRules as OracleExecuteResponse<OracleRow>;
      const fieldsResult = resFields as OracleExecuteResponse<OracleRow>;
      const profilesResult = resProfiles as OracleExecuteResponse<ProfileItem>;

      if (metaResult.error) setMetadataError(metaResult.error);
      else {
        const mRows = metaResult.rows || [];
        setMetadata(mRows);
        setCached(metaKey, mRows);
      }

      if (actionsResult.error) setMetadataActionsError(actionsResult.error);
      else {
        const aRows = actionsResult.rows || [];
        setMetadataActions(aRows);
        setCached(actionsKey, aRows);
      }

      if (rulesResult.error) setMetadataRulesError(rulesResult.error);
      else {
        const rRows = rulesResult.rows || [];
        setMetadataRules(rRows);
        setCached(rulesKey, rRows);
      }

      if (fieldsResult.error) setMetadataFieldsError(fieldsResult.error);
      else {
        const fRows = fieldsResult.rows || [];
        setMetadataFields(fRows);
        setCached(fieldsKey, fRows);
      }

      if (profilesResult.error) setProfileError(profilesResult.error);
      else {
        const pRows = profilesResult.rows || [];
        setProfileData(pRows);
        setCached(profileKey, pRows);
      }
    } catch (err) {
      console.error('Erro ao buscar metadados do documento:', err);
      setMetadataError('Falha de comunicação com o servidor Oracle.');
    } finally {
      setMetadataLoading(false);
      setMetadataActionsLoading(false);
      setMetadataRulesLoading(false);
      setMetadataFieldsLoading(false);
      setProfileLoading(false);
    }
  };

  const hospitalCacheKey = useCallback(
    (hId: string) =>
      `hospital_data_v2_${hId}_${resolvedVersion}_${getPeriodCacheKey(periodFilter)}_${activeConnId || 'default'}`,
    [resolvedVersion, periodFilter, activeConnId]
  );

  // Busca estatísticas e SLA com cache multinível, sem tocar em estado:
  // quem chama (efeito ou handler de refresh) aplica o resultado.
  const loadHospitalData = useCallback(async (hId: string, force = false): Promise<HospitalDataResult> => {
    const cacheKey = hospitalCacheKey(hId);

    if (!force) {
      const cached = getCached<HospitalCacheEntry>(cacheKey);
      if (cached) {
        return { kind: 'ok', stats: cached.stats, quality: cached.quality };
      }
    }

    try {
      const forceParam = force ? '&force=true' : '';
      const periodParams = getPeriodQueryParams(periodFilter);
      const [resStats, resQuality] = await Promise.all([
        fetch(`/api/hospitals/stats?id=${hId}&version=${resolvedVersion}&${periodParams}${forceParam}`),
        fetch(`/api/hospitals/quality?id=${hId}&version=${resolvedVersion}&${periodParams}${forceParam}`)
      ]);

      const jsonStats = (await resStats.json()) as HospitalStats;
      const jsonQuality = (await resQuality.json()) as QualityStats;

      if (jsonStats.error) {
        return { kind: 'stats-error', message: jsonStats.error };
      }

      setCached(cacheKey, {
        stats: jsonStats,
        quality: jsonQuality
      });
      return { kind: 'ok', stats: jsonStats, quality: jsonQuality };
    } catch (err) {
      console.error('Erro ao buscar dados do hospital:', err);
      return { kind: 'network-error' };
    }
  }, [hospitalCacheKey, resolvedVersion, periodFilter, getCached, setCached]);

  const applyHospitalDataResult = useCallback((result: HospitalDataResult) => {
    if (result.kind === 'ok') {
      setData(result.stats);
      setQualityData(result.quality);
    } else if (result.kind === 'stats-error') {
      setError(result.message);
      setData(null);
    } else {
      setError('Falha na comunicação com o servidor Oracle.');
    }
    setLoading(false);
  }, []);

  // Refresh manual a partir dos botões (handler de evento).
  const fetchData = useCallback(async (hId: string, force = false) => {
    if (!force) {
      const cached = getCached<HospitalCacheEntry>(hospitalCacheKey(hId));
      if (cached) {
        applyHospitalDataResult({ kind: 'ok', stats: cached.stats, quality: cached.quality });
        return;
      }
    }
    setLoading(true);
    setError(null);
    applyHospitalDataResult(await loadHospitalData(hId, force));
  }, [getCached, hospitalCacheKey, loadHospitalData, applyHospitalDataResult]);

  // Troca de hospital/versão/período/conexão: ajusta loading/cache durante
  // o render (padrão "adjusting state when props change" do React), para a
  // primeira pintura já mostrar o esqueleto ou os dados em cache, sem
  // setState síncrono no efeito. A chave de cache já codifica hospital,
  // versão, período e conexão; a identidade de loadHospitalData cobre a
  // troca de escopo de cache (getCached/setCached) da conexão ativa.
  const selectedHospitalId = selectedHospital ? String(selectedHospital.id) : null;
  const hospitalFetchKey = selectedHospitalId ? hospitalCacheKey(selectedHospitalId) : null;
  const [prevHospitalFetch, setPrevHospitalFetch] = useState<{
    key: string | null;
    loader: typeof loadHospitalData;
  } | null>(null);
  if (
    !prevHospitalFetch ||
    prevHospitalFetch.key !== hospitalFetchKey ||
    prevHospitalFetch.loader !== loadHospitalData
  ) {
    setPrevHospitalFetch({ key: hospitalFetchKey, loader: loadHospitalData });
    if (hospitalFetchKey) {
      const cached = getCached<HospitalCacheEntry>(hospitalFetchKey);
      if (cached) {
        setData(cached.stats);
        setQualityData(cached.quality);
        setLoading(false);
      } else {
        setLoading(true);
        setError(null);
      }
    }
  }

  // Carrega conexões e lista de hospitais ativos sempre atualizado da sessão
  useEffect(() => {
    let isMounted = true;

    fetch('/api/connections')
      .then(res => res.json())
      .then((storage: ConnectionsResponse) => {
        if (!isMounted) return;

        const connId = storage.activeConnectionId || '';
        const activeConn = storage.connections?.find((c: DbConnection) => c.id === connId);
        const connName = activeConn?.name || (connId === 'demo-sandbox' ? 'Ambiente de Demonstração (Sandbox)' : 'Oracle');
        if (connId) {
          setActiveConnName(connName);
          setActiveConnId(connId);
        }

        if (Array.isArray(storage.hospitalsMapping)) {
          const active = storage.hospitalsMapping
            .filter((h: HospitalMapping) => h.ativo)
            .map((h: HospitalMapping) => ({
              ...h,
              nome: h.nome || h.sigla,
            }));
          setHospitals(active);

          if (connId) {
            setActiveConnInfo({
              id: connId,
              name: connName,
              activeHospitals: active
            });
          }

          let matchedByQuery = false;
          if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const targetId = urlParams.get('id');
            if (targetId) {
              const idx = active.findIndex((h: HospitalItem) => String(h.id) === String(targetId));
              if (idx !== -1) {
                setSelectedIdx(idx);
                matchedByQuery = true;
              }
            }
          }
          if (!matchedByQuery) {
            setSelectedIdx(prev => (prev >= 0 && prev < active.length ? prev : 0));
          }
        }
      })
      .catch(err => {
        if (!isMounted) return;
        console.error('Erro ao carregar conexões:', err);
        setError('Não foi possível obter a lista de hospitais configurados.');
      });

    return () => {
      isMounted = false;
    };
  }, [setActiveConnInfo]);

  // Sincroniza com a API quando hospital/versão/período/conexão mudam.
  // O loading/cache já foi ajustado durante o render; aqui o estado só é
  // atualizado na resposta, e respostas obsoletas são descartadas.
  useEffect(() => {
    if (!selectedHospitalId) return;
    let cancelled = false;
    loadHospitalData(selectedHospitalId).then(result => {
      if (!cancelled) applyHospitalDataResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedHospitalId, loadHospitalData, applyHospitalDataResult]);

  if (hospitals.length === 0 && !error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <Loader2 className="w-9 h-9 animate-spin text-[#0F3D42]" />
        <p className="text-xs font-semibold text-[#6C8285] uppercase tracking-wider">Carregando unidades hospitalares...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-6">
      
      {/* 1. Header Padronizado */}
      <div className="pb-3 border-b border-[#DCE7E5]">
        <PageHeader 
          kicker="REDE ASSISTENCIAL • MONITORAMENTO OPERACIONAL"
          title="Unidades Hospitalares"
          subtitle={selectedHospital ? `${selectedHospital.nome} — Monitoramento de Uso Clínico em Tempo Real` : "Gestão Operacional de Prontuários"}
          icon={Building2}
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
            <div className="flex items-center gap-2 flex-wrap">
              <PeriodSelector value={periodFilter} onChange={setPeriodFilter} disabled={loading} />

              {selectedHospital && (
                <Button
                  size="sm"
                  onClick={() => fetchData(String(selectedHospital.id), true)}
                  disabled={loading}
                  className="gap-2 text-xs font-bold rounded-full bg-[#0F3D42] hover:bg-[#155259] text-white shadow-xs cursor-pointer h-9 px-4 transition-all"
                >
                  <RotateCw className={cn("w-3.5 h-3.5 text-white", loading && "animate-spin")} />
                  <span>Sincronizar Agora</span>
                </Button>
              )}

              <Link href="/documentos">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 text-xs font-semibold rounded-full bg-white hover:bg-[#F4F7F7] border-[#DCE7E5] text-[#0F2022] shadow-2xs h-9 px-4 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#6C8285]" />
                  <span>Ver Todos os Documentos</span>
                </Button>
              </Link>

              <Link href="/dashboard">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 text-xs font-semibold rounded-full bg-white hover:bg-[#F4F7F7] border-[#DCE7E5] text-[#0F2022] shadow-2xs h-9 px-4 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#6C8285]" />
                  <span>Dashboard Geral</span>
                </Button>
              </Link>
            </div>
          }
        />
      </div>

      {/* 2. Seletor de Hospitais */}
      <div className="bg-white p-2 rounded-[18px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] overflow-x-auto scrollbar-thin">
        <div className="flex items-center gap-1.5 min-w-max">
          <span className="text-[11px] font-bold text-[#6C8285] uppercase tracking-wider px-3 flex items-center gap-1.5">
            <Building2 size={13} className="text-[#0F3D42]" />
            Unidade:
          </span>
          {hospitals.map((h, idx) => {
            const isSelected = selectedIdx === idx;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={cn(
                  "px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer",
                  isSelected
                    ? "bg-[#0F3D42] text-white shadow-xs font-bold"
                    : "bg-[#F4F7F7] text-[#465B5E] hover:text-[#0F2022] hover:bg-[#E7F4F3] border border-[#E9F0EF]"
                )}
              >
                <span>{h.sigla}</span>
                <span className={cn(
                  "text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold",
                  isSelected
                    ? "bg-white/18 text-white"
                    : "bg-white text-[#6C8285] border border-[#DCE7E5]"
                )}>
                  #{h.id}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Mensagem de Erro de Conectividade */}
      {error && (
        <div className="bg-white border border-[#F3C7C5] border-l-4 border-l-[#C83E3B] p-4 rounded-2xl flex items-center justify-between gap-4 text-[#A12B29] shadow-xs">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-[#C83E3B] shrink-0" />
            <div>
              <p className="text-xs font-bold text-[#0F2022]">Falha ao obter métricas da unidade hospitalar</p>
              <p className="text-[11px] text-[#A12B29] font-mono mt-0.5">{error}</p>
            </div>
          </div>
          {selectedHospital && (
            <Button 
              size="sm" 
              variant="outline"
              onClick={() => fetchData(String(selectedHospital.id), true)}
              className="text-xs border-[#F3C7C5] text-[#A12B29] bg-[#FDF4F4] hover:bg-[#FCECEB] rounded-full cursor-pointer shrink-0"
            >
              Tentar Novamente
            </Button>
          )}
        </div>
      )}

      {/* 4. Estado de Carregamento Suave */}
      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-white rounded-[20px] p-5 border border-[#DCE7E5] shadow-[var(--shadow-sm)] space-y-3 animate-pulse">
                <div className="h-4 w-28 bg-[#EFF4F4] rounded-md" />
                <div className="h-8 w-24 bg-[#EFF4F4] rounded-md" />
                <div className="h-3 w-36 bg-[#EFF4F4] rounded-md" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-[20px] p-6 border border-[#DCE7E5] shadow-[var(--shadow-sm)] h-72 animate-pulse" />
            <div className="bg-white rounded-[20px] p-6 border border-[#DCE7E5] shadow-[var(--shadow-sm)] h-72 animate-pulse" />
          </div>
        </div>
      ) : data?.kpis ? (
        <div className="space-y-6">
          
          {/* 5. Linha Harmônica de 4 KPIs Principais (Clinical Light Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Card 1: Total Preenchido */}
            <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-5 rounded-[20px] flex flex-col justify-between transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6C8285]">Total Preenchido</span>
                <Badge variant="outline" className="text-[10px] font-bold bg-[#E7F4F3] text-[#0F3D42] border-[#CBE2DF] rounded-full px-2 py-0.5">
                  Volume {periodLabel.short}
                </Badge>
              </div>
              <div className="text-3xl font-extrabold font-mono text-[#0F2022] tracking-tight my-1 tabular-nums">
                {Number(data?.kpis?.TOTAL_DOCS || 0).toLocaleString('pt-BR')}
              </div>
              <p className="text-[11px] text-[#465B5E] mt-1 truncate">
                Prontuários eletrônicos na unidade
              </p>
              <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-3">
                <div className="h-full bg-[#0F3D42] rounded-full w-4/5" />
              </div>
            </div>

            {/* Card 2: Modelos Ativos */}
            <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-5 rounded-[20px] flex flex-col justify-between transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6C8285]">Modelos Ativos</span>
                <Badge variant="outline" className="text-[10px] font-bold tone-success rounded-full px-2 py-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Aderência Local
                </Badge>
              </div>
              <div className="text-3xl font-extrabold font-mono text-[#0F2022] tracking-tight my-1 tabular-nums">
                {Number(data?.kpis?.DOCS_ATIVOS || 0).toLocaleString('pt-BR')}
              </div>
              <p className="text-[11px] text-[#465B5E] mt-1 truncate">
                Modelos com registros homologados
              </p>
              <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-3">
                <div className="h-full bg-[#0F8B6D] rounded-full w-2/3" />
              </div>
            </div>

            {/* Card 3: SLA de Assinatura */}
            <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-5 rounded-[20px] flex flex-col justify-between transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6C8285]">SLA Assinatura (24h)</span>
                <Badge variant="outline" className="text-[10px] font-bold tone-info rounded-full px-2 py-0.5">
                  Regra CFM
                </Badge>
              </div>
              <div className="text-3xl font-extrabold font-mono text-[#0F2022] tracking-tight my-1 tabular-nums">
                {slaPercentage}%
              </div>
              <p className="text-[11px] text-[#465B5E] mt-1 truncate">
                Fechamento tempestivo de prontuários
              </p>
              <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-3">
                <div className="h-full bg-[#1D6E76] rounded-full w-11/12" />
              </div>
            </div>

            {/* Card 4: Última Atividade Registrada */}
            <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-5 rounded-[20px] flex flex-col justify-between transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6C8285]">Última Atividade</span>
                <Badge variant="outline" className="text-[10px] font-bold tone-warning rounded-full px-2 py-0.5">
                  Tempo Real
                </Badge>
              </div>
              <div className="text-2xl font-bold font-mono text-[#0F2022] tracking-tight my-1 truncate tabular-nums">
                {data?.kpis?.ULTIMO_REGISTRO ? formatDateTime(data.kpis.ULTIMO_REGISTRO).slice(0, 16) : 'Hoje'}
              </div>
              <p className="text-[11px] text-[#465B5E] mt-1 truncate">
                Último atendimento registrado na base
              </p>
              <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-3">
                <div className="h-full bg-[#C87D1A] rounded-full w-full" />
              </div>
            </div>

          </div>

          {/* 6. Conteúdo Central: Tabela Interativa de Registros + Top 5 */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Tabela de Documentos Recentes da Unidade */}
            <div className="lg:col-span-2 bg-white border border-[#DCE7E5] rounded-[20px] p-6 shadow-[var(--shadow-sm)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E9F0EF]">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2022] flex items-center gap-2">
                      <FileText size={16} className="text-[#0F3D42]" />
                      Documentos Mais Movimentados na Unidade
                    </h3>
                    <p className="text-xs text-[#6C8285] mt-0.5">
                      Prontuários com maior volume recente em <b>{selectedHospital?.nome}</b>
                    </p>
                  </div>
                  <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-full bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]">
                    {selectedHospital?.sigla}
                  </span>
                </div>

                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-[#F4F7F7] border-y border-[#DCE7E5] text-[#6C8285] font-semibold uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3 rounded-l-lg">Documento Clínico</th>
                        <th className="py-2.5 px-3 text-center">Versão</th>
                        <th className="py-2.5 px-3 text-right">Volume</th>
                        <th className="py-2.5 px-3 text-right">Último Uso</th>
                        <th className="py-2.5 px-3 text-center w-20 rounded-r-lg">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9F0EF]">
                      {data?.details?.slice(0, 8).map((item: DetailItem, idx: number) => (
                        <tr key={`${item.CD_DOCUMENTO}-${item.VERSAO || ''}-${idx}`} className="group hover:bg-[#F7FAFA] transition-colors">
                          <td className="py-3 px-3">
                            <div className="cursor-pointer" onClick={() => fetchDocDetails(item.CD_DOCUMENTO)}>
                              <p className="font-semibold text-[#0F2022] group-hover:text-[#0F3D42] transition-colors">{item.NOME}</p>
                              <p className="text-[10px] text-[#6C8285] font-mono mt-0.5">CÓDIGO: #{item.CD_DOCUMENTO}</p>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-mono">
                            <span className="px-2 py-0.5 rounded-full bg-[#F4F7F7] text-[#465B5E] text-[10px] font-bold border border-[#DCE7E5]">
                              v{item.VERSAO || '1.0'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-[#0F4C52] tabular-nums">
                            {Number(item.USO_UNIDADE).toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-[#6C8285] text-[11px]">
                            {item.ULTIMO_USO ? formatDateTime(item.ULTIMO_USO) : '-'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => fetchDocDetails(item.CD_DOCUMENTO)}
                              className="h-7 px-2 text-[10px] rounded-lg text-[#0F3D42] hover:bg-[#E7F4F3] cursor-pointer font-bold"
                              title="Visualizar Metadados & Regras"
                            >
                              <Layers size={13} className="mr-1" />
                              Ver
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#E9F0EF] flex items-center justify-between text-xs text-[#6C8285]">
                <span>Exibindo os modelos com maior volume na unidade</span>
                <Link 
                  href={`/documentos?search=${selectedHospital?.sigla}`}
                  className="font-bold text-[#0F4C52] hover:text-[#0F3D42] hover:underline flex items-center gap-1"
                >
                  Abrir na Matriz Geral de Documentos <ChevronRight size={13} />
                </Link>
              </div>
            </div>

            {/* Coluna Direita: Top 5 + Card de Insight */}
            <div className="space-y-6">
              
              {/* Ranking Top 5 */}
              <div className="bg-white border border-[#DCE7E5] rounded-[20px] p-6 shadow-[var(--shadow-sm)]">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-[#0F2022] flex items-center gap-2">
                    <TrendingUp size={16} className="text-[#0F3D42]" />
                    Top 5 Documentos Mais Usados
                  </h3>
                </div>
                
                <div className="space-y-3.5">
                  {data?.top5?.map((doc: Top5Item, i: number) => {
                    const max = data?.top5?.[0]?.USO || 1;
                    const percent = Math.round((doc.USO / max) * 100);
                    return (
                      <div key={i} className="group space-y-1.5">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-semibold text-[#0F2022] truncate max-w-[70%]" title={doc.NOME}>
                            <span className="font-mono text-[#0F4C52] font-bold mr-1.5">#{i + 1}</span>
                            {doc.NOME}
                          </span>
                          <span className="font-mono font-bold text-[#0F2022] tabular-nums">
                            {Number(doc.USO).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#EFF4F4] rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-500",
                              i === 0 ? "bg-[#0F3D42]" : "bg-[#1D6E76]/75"
                            )}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Insight Operacional da Unidade na Rede */}
              <div className="bg-white border border-[#DCE7E5] rounded-[20px] p-5 shadow-[var(--shadow-sm)]">
                <h4 className="text-xs font-bold text-[#0F3D42] flex items-center gap-2 mb-2 uppercase tracking-wide">
                  <Activity size={14} className="text-[#0F3D42]" />
                  Representatividade na Rede
                </h4>
                <p className="text-xs text-[#465B5E] leading-relaxed">
                  A unidade <b>{selectedHospital?.sigla}</b> é responsável por <span className="font-bold text-[#0F3D42]">{(data.globalTotal > 0 ? ((Number(data.kpis.TOTAL_DOCS) / Number(data.globalTotal)) * 100) : 0).toFixed(1)}%</span> de todo o volume de prontuários eletrônicos preenchidos na base <span className="font-semibold text-[#0F2022]">{activeConnName || 'ativa'}</span> (filtro motor {resolvedVersion}).
                </p>
              </div>

            </div>
          </div>

          {/* 7. Seção de Qualidade e SLA de Assinatura */}
          <div className="bg-white border border-[#DCE7E5] rounded-[20px] p-6 shadow-[var(--shadow-sm)] space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E9F0EF]">
              <div>
                <h3 className="text-sm font-bold text-[#0F2022] flex items-center gap-2">
                  <Clock size={16} className="text-[#0F3D42]" />
                  Governança Clínica: SLA de Fechamento e Assinatura Digital
                </h3>
                <p className="text-xs text-[#6C8285] mt-0.5">
                  Conformidade com resolução CFM nº 1.821 e diretrizes de integridade documental
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-mono font-bold text-[#0B6A52] bg-[#E7F6F1] border-[#BEE4D8] px-2.5 py-0.5 rounded-full">
                {slaPercentage}% em dia
              </Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              
              {/* Coluna 1: Distribuição de SLA por Faixas */}
              <div className="space-y-4">
                <span className="text-xs font-bold text-[#6C8285] block uppercase tracking-wider">
                  Distribuição por Faixa de Tempo
                </span>
                <div className="space-y-3.5">
                  {['0-2h', '2-6h', '6-12h', '12-24h', 'Mais de 24h'].map(faixa => {
                    const match = slaRows.find((r: SlaItem) => r.FAIXA_SLA === faixa);
                    const total = match ? Number(match.TOTAL) : 0;
                    const maxSla = Math.max(...slaRows.map((r: SlaItem) => Number(r.TOTAL)), 1);
                    const pct = Math.round((total / maxSla) * 100);
                    const isLate = faixa === 'Mais de 24h';

                    return (
                      <div key={faixa} className="flex flex-col gap-1 text-xs">
                        <div className="flex justify-between items-center">
                          <span className={cn("font-semibold", isLate ? "text-[#A12B29] font-bold" : "text-[#0F2022]")}>
                            {faixa}
                          </span>
                          <span className="font-mono text-[#6C8285] font-medium tabular-nums">
                            {total.toLocaleString('pt-BR')} prontuários
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-[#EFF4F4] rounded-full overflow-hidden">
                          <div 
                            className={cn(
                              "h-full rounded-full transition-all duration-500 ease-out", 
                              isLate ? 'bg-[#C83E3B]' : 'bg-[#0F4C52]'
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Coluna 2: Card de Avaliação Regulatória e Faturamento */}
              <div className="bg-[#F4F7F7] rounded-[18px] p-5 border border-[#DCE7E5] flex flex-col justify-between space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-[#0F2022] flex items-center gap-2 mb-2 uppercase tracking-wide">
                    <ShieldCheck size={16} className="text-[#0F3D42]" />
                    Diagnóstico Regulatório &amp; Faturamento
                  </h4>
                  <p className="text-xs text-[#465B5E] leading-relaxed mb-4">
                    Prontuários médicos que excedem 24 horas para fechamento ou assinatura digital geram passivos em auditorias hospitalares (ONA/JCI) e bloqueios no faturamento de contas de convênios.
                  </p>

                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="bg-[#E7F6F1] p-3.5 rounded-xl border border-[#BEE4D8]">
                      <span className="text-[10px] font-bold text-[#0B6A52] uppercase tracking-wider block">Dentro do Prazo (&le; 24h)</span>
                      <span className="text-xl font-bold font-mono text-[#0B6A52] tabular-nums">{within24h.toLocaleString('pt-BR')}</span>
                      <span className="text-[10px] text-[#0B6A52]/80 block font-medium">Conforme regulamentação</span>
                    </div>

                    <div className="bg-[#FCECEB] p-3.5 rounded-xl border border-[#F3C7C5]">
                      <span className="text-[10px] font-bold text-[#A12B29] uppercase tracking-wider block">Acima de 24h (Risco)</span>
                      <span className="text-xl font-bold font-mono text-[#A12B29] tabular-nums">{over24h.toLocaleString('pt-BR')}</span>
                      <span className="text-[10px] text-[#A12B29]/85 block font-medium">Requer intervenção</span>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-[#DCE7E5] flex items-center gap-2.5 text-xs text-[#0F2022] font-medium">
                  <CheckCircle2 size={16} className="text-[#0F8B6D] shrink-0" />
                  <span>
                    Índice de conformidade geral da unidade: <b className="text-[#0F3D42]">{slaPercentage}%</b>.
                  </span>
                </div>
              </div>

            </div>
          </div>

        </div>
      ) : (
        <div className="bg-white rounded-[20px] p-16 text-center border border-[#DCE7E5] shadow-[var(--shadow-sm)] space-y-3">
          <Building2 size={42} className="mx-auto text-[#6C8285]" />
          <h3 className="text-sm font-bold text-[#0F2022]">Nenhum dado encontrado para esta unidade</h3>
          <p className="text-xs text-[#6C8285] max-w-sm mx-auto">
            Não há registros de prontuários clínicos para o hospital selecionado {periodLabel.phrase} na conexão ativa.
          </p>
        </div>
      )}

      {/* Modal Central Unificado de Detalhes e Perfis */}
      <DocumentDetailsModal
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        docId={sidebarDoc}
        docVersion={resolvedVersion}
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
        onRefresh={() => sidebarDoc && fetchDocDetails(sidebarDoc, true)}
      />

    </div>
  );
}
