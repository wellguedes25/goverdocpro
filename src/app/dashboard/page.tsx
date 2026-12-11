"use client";

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RotateCw,
  Building2,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  Sun,
  Moon,
  ArrowRight,
  ArrowUpRight,
  ShieldAlert,
  FileCheck2,
  Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUI } from '@/context/UIContext';
import { safeSessionSetItem } from '@/lib/safe-storage';
import { useRouter } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDatabaseError } from '@/lib/error-formatter';
import { PeriodSelector } from '@/components/ui/PeriodSelector';
import { formatPeriodLabel, getPeriodCacheKey, getPeriodQueryParams } from '@/lib/period';

interface Top10Item {
  CD_DOCUMENTO: number;
  DS_DOCUMENTO: string;
  QTD_TOTAL: number;
}

interface UnitAdherenceItem {
  CD_MULTI_EMPRESA: number;
  SIGLA_UNIDADE: string;
  QTD_TOTAL_PREENCHIDA: number;
}

interface SlaFaixaItem {
  FAIXA_SLA: string;
  TOTAL: number;
}

interface TurnoItem {
  TURNO: 'DIA' | 'NOITE';
  QTD: number;
}

interface DashboardStats {
  total?: string | number;
  prod24h?: string | number;
  assinadosPercent?: string;
}

interface DashboardAnalytics {
  top10?: Top10Item[];
  unitAdherence?: UnitAdherenceItem[];
  idle?: Array<{ CD_DOCUMENTO?: number; DS_DOCUMENTO?: string; STATUS_OCIOSIDADE?: string }>;
  catalogTotals?: { TOTAL_TEMPLATES?: number | null };
  volumeTurno?: TurnoItem[];
}

interface DashboardQuality {
  sla24h?: string | number;
  faixas?: SlaFaixaItem[];
}

interface DashboardPayload {
  stats: DashboardStats;
  analytics: DashboardAnalytics;
  quality: DashboardQuality;
}

type ChartMode = 'modelos' | 'unidades';

function formatCompactNumber(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2).replace('.', ',')}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1).replace('.', ',')}K`;
  return val.toLocaleString('pt-BR');
}

function parseNumericPercent(raw: string | number | undefined, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (!raw) return fallback;
  const cleaned = String(raw).replace('%', '').replace(',', '.').trim();
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function MiniSparkline({ strokeColor, points }: { strokeColor: string; points: string }) {
  return (
    <svg
      viewBox="0 0 80 26"
      className="w-16 h-6 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function SlaRadialGauge({ percentage }: { percentage: number }) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const totalTicks = 24;
  const filledTicks = Math.round((clamped / 100) * totalTicks);

  return (
    <div className="relative flex flex-col items-center justify-center py-2">
      <svg viewBox="0 0 220 124" className="w-full max-w-[220px] overflow-visible" aria-hidden="true">
        {Array.from({ length: totalTicks }).map((_, idx) => {
          const angleDeg = 180 - (idx / (totalTicks - 1)) * 180;
          const angleRad = (angleDeg * Math.PI) / 180;
          const cx = 110;
          const cy = 108;
          const innerR = 72;
          const outerR = 92;

          const x1 = cx + innerR * Math.cos(angleRad);
          const y1 = cy - innerR * Math.sin(angleRad);
          const x2 = cx + outerR * Math.cos(angleRad);
          const y2 = cy - outerR * Math.sin(angleRad);

          const isFilled = idx < filledTicks;
          let tickColor = '#DCE7E5';
          if (isFilled) {
            if (idx >= totalTicks - 3 && clamped < 90) {
              tickColor = '#C83E3B';
            } else if (idx >= totalTicks - 5 && clamped < 96) {
              tickColor = '#C87D1A';
            } else {
              tickColor = '#0F4C52';
            }
          }

          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={tickColor}
              strokeWidth="5.5"
              strokeLinecap="round"
            />
          );
        })}
      </svg>

      <div className="absolute bottom-2 flex flex-col items-center text-center">
        <span className="text-[30px] font-bold font-[family-name:var(--font-manrope)] text-[#0F2022] leading-none tabular-nums">
          {clamped.toFixed(1).replace('.', ',')}%
        </span>
        <span className="text-[11px] font-medium text-[#6C8285] mt-1">
          dentro do SLA 24h
        </span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { docVersion, periodFilter, setPeriodFilter, setActiveConnInfo } = useUI();
  const router = useRouter();
  const resolvedVersion = docVersion || 'V3';
  const periodLabel = useMemo(() => formatPeriodLabel(periodFilter), [periodFilter]);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [quality, setQuality] = useState<DashboardQuality | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [activeConnId, setActiveConnId] = useState('');
  const [chartMode, setChartMode] = useState<ChartMode>('modelos');
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      }).format(new Date());
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/connections')
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.activeConnectionId) {
          setActiveConnId(data.activeConnectionId);
          const activeConn = data.connections?.find(
            (c: { id: string; name?: string }) => c.id === data.activeConnectionId
          );
          const activeHospitals = Array.isArray(data.hospitalsMapping)
            ? data.hospitalsMapping.filter((h: { ativo?: boolean }) => h.ativo)
            : [];
          setActiveConnInfo({
            id: data.activeConnectionId,
            name: activeConn?.name || data.activeConnectionId,
            activeHospitals,
          });
        }
      })
      .catch(console.error);

    return () => {
      isMounted = false;
    };
  }, [setActiveConnInfo]);

  const dashboardCacheKey = `dashboard_unified_v2_${activeConnId || 'default'}_${resolvedVersion}_${getPeriodCacheKey(periodFilter)}`;

  // Lê o cache de sessão do dashboard (escrito por esta própria tela).
  // Retorna null quando não há cache utilizável.
  const readDashboardCache = useCallback(
    (cacheKey: string): DashboardPayload | null => {
      if (typeof window === 'undefined') return null;
      const cached = sessionStorage.getItem(cacheKey);
      if (!cached) return null;
      try {
        return JSON.parse(cached) as DashboardPayload;
      } catch (e) {
        console.error('Erro ao ler cache do dashboard:', e);
        return null;
      }
    },
    []
  );

  // Quando a chave da requisição muda (conexão, versão ou período), o
  // estado de carregamento é ajustado durante o render — padrão do React
  // para reagir a mudança de "props" sem setState dentro de efeito. Com
  // cache, os dados trocam na hora, sem flash de skeleton, como antes;
  // sem cache, volta o skeleton e limpa o erro anterior.
  const [prevDashboardRequest, setPrevDashboardRequest] = useState(() => ({
    cacheKey: dashboardCacheKey,
    periodFilter,
  }));
  if (
    prevDashboardRequest.cacheKey !== dashboardCacheKey ||
    prevDashboardRequest.periodFilter !== periodFilter
  ) {
    setPrevDashboardRequest({ cacheKey: dashboardCacheKey, periodFilter });
    const cachedPayload = readDashboardCache(dashboardCacheKey);
    if (cachedPayload) {
      setStats(cachedPayload.stats);
      setAnalytics(cachedPayload.analytics);
      setQuality(cachedPayload.quality);
      setLoading(false);
    } else {
      setLoading(true);
      setError(null);
    }
  }

  // A carga em si não chama setState: retorna o payload (cache ou rede)
  // ou lança. Quem chama aplica o resultado nos callbacks da promise,
  // para o efeito não disparar setState síncrono
  // (react-hooks/set-state-in-effect).
  const loadDashboardData = useCallback(
    async (force = false): Promise<DashboardPayload> => {
      if (!force) {
        const cachedPayload = readDashboardCache(dashboardCacheKey);
        if (cachedPayload) return cachedPayload;
      }

      const forceParam = force ? '&force=true' : '';
      const periodParams = getPeriodQueryParams(periodFilter);
      const [resStats, resAnalytics, resQuality] = await Promise.all([
        fetch(`/api/dashboard/stats?version=${resolvedVersion}&${periodParams}${forceParam}`).then((r) => r.json()),
        fetch(`/api/dashboard/analytics?version=${resolvedVersion}&${periodParams}${forceParam}`).then((r) => r.json()),
        fetch(`/api/dashboard/quality?version=${resolvedVersion}&${periodParams}${forceParam}`).then((r) => r.json()),
      ]);

      if (resStats.error) throw new Error(resStats.error);
      if (resAnalytics.error) throw new Error(resAnalytics.error);
      if (resQuality.error) throw new Error(resQuality.error);

      const payload: DashboardPayload = {
        stats: resStats,
        analytics: resAnalytics,
        quality: resQuality,
      };

      if (typeof window !== 'undefined') {
        safeSessionSetItem(dashboardCacheKey, JSON.stringify(payload));
      }

      return payload;
    },
    [dashboardCacheKey, resolvedVersion, periodFilter, readDashboardCache]
  );

  const runDashboardLoad = useCallback(
    (force = false) =>
      loadDashboardData(force)
        .then((payload) => {
          setStats(payload.stats);
          setAnalytics(payload.analytics);
          setQuality(payload.quality);
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Falha na comunicação com o banco Oracle.';
          console.error('Erro ao carregar telemetria do dashboard:', err);
          setError(msg);
        })
        .finally(() => {
          setLoading(false);
        }),
    [loadDashboardData]
  );

  // Recarga a partir do botão Sincronizar: o setState síncrono é do
  // handler, não de um efeito.
  const fetchDashboardData = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      await runDashboardLoad(force);
    },
    [runDashboardLoad]
  );

  useEffect(() => {
    runDashboardLoad(false);
  }, [runDashboardLoad]);

  // Dados processados
  const top10List = useMemo(() => analytics?.top10 ?? [], [analytics]);
  const unitList = useMemo(() => analytics?.unitAdherence ?? [], [analytics]);
  const totalUnitProduction = useMemo(
    () => unitList.reduce((acc, u) => acc + Number(u.QTD_TOTAL_PREENCHIDA || 0), 0),
    [unitList]
  );

  // Totais do catálogo vêm da query agregada catalogTotals (COUNT com
  // CD_TIPO_ITEM = 13, por motor). A query de ociosidade devolve uma linha
  // por documento ocioso, então o total de ociosos é o tamanho da lista.
  // Quando o contrato não é atendido (ex.: consultas antigas salvas sem a
  // query catalogTotals), os valores ficam null e a tela mostra
  // "não disponível" em vez de zero silencioso.
  const catalogTotalsRaw = analytics?.catalogTotals?.TOTAL_TEMPLATES;
  const totalTemplates =
    catalogTotalsRaw === null || catalogTotalsRaw === undefined
      ? null
      : Number(catalogTotalsRaw);
  const idleTemplates = analytics?.idle ? analytics.idle.length : null;
  const catalogTotalsAvailable = totalTemplates !== null && idleTemplates !== null;
  const activeTemplates = catalogTotalsAvailable
    ? Math.max(0, (totalTemplates as number) - (idleTemplates as number))
    : null;
  const activeRatio =
    catalogTotalsAvailable && (totalTemplates as number) > 0
      ? Math.round(((activeTemplates as number) / (totalTemplates as number)) * 100)
      : null;
  const idleRatio = activeRatio === null ? null : Math.max(0, 100 - activeRatio);

  const turnos = useMemo(() => analytics?.volumeTurno ?? [], [analytics]);
  const turnoDia = Number(turnos.find((t) => t.TURNO === 'DIA')?.QTD || 0);
  const turnoNoite = Number(turnos.find((t) => t.TURNO === 'NOITE')?.QTD || 0);
  const totalTurnos = turnoDia + turnoNoite || 1;
  const pctDia = Number(((turnoDia / totalTurnos) * 100).toFixed(1));
  const pctNoite = Number(((turnoNoite / totalTurnos) * 100).toFixed(1));

  const faixasSla = useMemo(() => quality?.faixas ?? [], [quality]);
  const slaValue = useMemo(() => parseNumericPercent(quality?.sla24h, 100), [quality?.sla24h]);
  const signedPercentValue = useMemo(
    () => parseNumericPercent(stats?.assinadosPercent, 0),
    [stats?.assinadosPercent]
  );

  const barChartData = useMemo(() => {
    if (chartMode === 'modelos') {
      return top10List.slice(0, 10).map((d, idx) => ({
        id: String(d.CD_DOCUMENTO || idx),
        shortLabel: `#${String(idx + 1).padStart(2, '0')}`,
        fullLabel: d.DS_DOCUMENTO,
        value: Number(d.QTD_TOTAL || 0),
        isHighlight: idx === 0,
      }));
    }
    return unitList.slice(0, 10).map((u, idx) => ({
      id: String(u.CD_MULTI_EMPRESA || idx),
      shortLabel: u.SIGLA_UNIDADE.slice(0, 6),
      fullLabel: u.SIGLA_UNIDADE,
      value: Number(u.QTD_TOTAL_PREENCHIDA || 0),
      isHighlight: idx === 0,
    }));
  }, [chartMode, top10List, unitList]);

  const maxBarValue = useMemo(
    () => Math.max(...barChartData.map((b) => b.value), 1),
    [barChartData]
  );

  const avgBarValue = useMemo(() => {
    if (barChartData.length === 0) return 0;
    const sum = barChartData.reduce((acc, b) => acc + b.value, 0);
    return sum / barChartData.length;
  }, [barChartData]);

  const avgLinePct = Math.min(90, Math.max(14, (avgBarValue / maxBarValue) * 100));

  const maxTurno = Math.max(turnoDia, turnoNoite, 1);
  const diaBarPct = Math.max(12, Math.round((turnoDia / maxTurno) * 100));
  const noiteBarPct = Math.max(12, Math.round((turnoNoite / maxTurno) * 100));

  return (
    <div className="flex flex-col space-y-5">
      {/* 1. HERO ATMOSFÉRICO TEAL + 4 KPIs TRANSLÚCIDOS */}
      <section className="clinical-hero rounded-[22px] p-5 md:p-6 overflow-hidden">
        <div className="relative z-10 flex flex-col gap-5">
          {/* Topo do Hero: Status + Título + Controles */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-medium text-white/90">
                <span className="w-2 h-2 rounded-full bg-[#34D399]" />
                <span>Conectado · Motor {resolvedVersion}</span>
                {formattedDate && (
                  <>
                    <span className="text-white/40">·</span>
                    <span className="capitalize">{formattedDate}</span>
                  </>
                )}
              </div>

              <h1 className="text-2xl md:text-[30px] font-bold tracking-tight text-white leading-tight">
                Governança Clínica
              </h1>
              <p className="text-[13px] text-white/75 max-w-2xl">
                Monitoramento executivo de documentos, assinaturas e conformidade por unidade hospitalar ({periodLabel.phrase}).
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap shrink-0">
              <PeriodSelector
                value={periodFilter}
                onChange={setPeriodFilter}
                disabled={loading}
                variant="hero"
              />

              <button
                type="button"
                onClick={() => fetchDashboardData(true)}
                disabled={loading}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-white hover:bg-[#E7F4F3] text-[#0F3D42] text-[12.5px] font-bold shadow-sm cursor-pointer disabled:opacity-60"
              >
                <RotateCw size={14} strokeWidth={2.4} className={cn(loading && 'animate-spin')} />
                <span>{loading ? 'Sincronizando...' : 'Sincronizar'}</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Cards Translúcidos sobre a faixa Teal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {/* KPI 1: Volume Geral */}
            <div className="clinical-hero-kpi rounded-[16px] p-4 flex flex-col justify-between min-h-[116px] transition-all">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-white/80">
                  Volume geral ({periodLabel.short})
                </span>
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#0F8B6D]/30 text-[#6EE7B7] border border-[#34D399]/30">
                  <ArrowUpRight size={11} />
                  Ativo
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 mt-3">
                <div className="text-[28px] font-bold font-[family-name:var(--font-manrope)] tabular-nums text-white tracking-tight leading-none">
                  {loading ? (
                    <Skeleton className="h-7 w-28 bg-white/15" />
                  ) : (
                    stats?.total || '0'
                  )}
                </div>
                <MiniSparkline strokeColor="#34D399" points="2,20 18,17 34,19 50,11 64,13 78,4" />
              </div>
            </div>

            {/* KPI 2: Taxa de Assinatura */}
            <div className="clinical-hero-kpi rounded-[16px] p-4 flex flex-col justify-between min-h-[116px] transition-all">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-white/80">
                  Taxa de assinatura
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/12 text-white/90 border border-white/15">
                  SLA 24h: {quality?.sla24h || '100.0'}%
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 mt-3">
                <div className="text-[28px] font-bold font-[family-name:var(--font-manrope)] tabular-nums text-white tracking-tight leading-none">
                  {loading ? (
                    <Skeleton className="h-7 w-24 bg-white/15" />
                  ) : (
                    stats?.assinadosPercent || '0.0%'
                  )}
                </div>
                <MiniSparkline strokeColor="#5EEAD4" points="2,18 16,15 32,16 48,10 64,8 78,6" />
              </div>
            </div>

            {/* KPI 3: Produção 24h */}
            <div className="clinical-hero-kpi rounded-[16px] p-4 flex flex-col justify-between min-h-[116px] transition-all">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-white/80">
                  Produção recente (24h)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/12 text-white/90 border border-white/15">
                  Dia / Noite
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 mt-3">
                <div className="text-[28px] font-bold font-[family-name:var(--font-manrope)] tabular-nums text-white tracking-tight leading-none">
                  {loading ? (
                    <Skeleton className="h-7 w-24 bg-white/15" />
                  ) : (
                    stats?.prod24h || '0'
                  )}
                </div>
                <MiniSparkline strokeColor="#FCD34D" points="2,21 16,14 32,18 48,9 64,12 78,7" />
              </div>
            </div>

            {/* KPI 4: Catálogo Ativo / Ociosidade */}
            <div className="clinical-hero-kpi rounded-[16px] p-4 flex flex-col justify-between min-h-[116px] transition-all">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-white/80">
                  Modelos ociosos
                </span>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10.5px] font-bold border',
                    idleTemplates !== null && idleTemplates > 0
                      ? 'bg-[#C83E3B]/35 text-[#FCA5A5] border-[#F87171]/35'
                      : 'bg-[#0F8B6D]/30 text-[#6EE7B7] border-[#34D399]/30'
                  )}
                >
                  {idleTemplates === null
                    ? 'Não disponível'
                    : idleTemplates > 0
                      ? 'Requer revisão'
                      : 'Saudável'}
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 mt-3">
                <div>
                  <div className="text-[28px] font-bold font-[family-name:var(--font-manrope)] tabular-nums text-white tracking-tight leading-none">
                    {loading ? (
                      <Skeleton className="h-7 w-20 bg-white/15" />
                    ) : idleTemplates === null ? (
                      '—'
                    ) : (
                      String(idleTemplates).padStart(2, '0')
                    )}
                  </div>
                  <div className="text-[11px] text-white/65 mt-1">
                    {catalogTotalsAvailable
                      ? `de ${totalTemplates} templates (${activeRatio}% ativos)`
                      : 'totais do catálogo não disponíveis'}
                  </div>
                </div>
                <MiniSparkline
                  strokeColor={idleTemplates !== null && idleTemplates > 0 ? '#FCA5A5' : '#6EE7B7'}
                  points="2,16 18,19 34,12 50,15 64,9 78,11"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Alerta de Erro Oracle (Light Clinical Surface) */}
      {error && (() => {
        const friendlyError = formatDatabaseError(error);
        return (
          <div className="bg-white border border-[#F3C7C5] border-l-4 border-l-[#C83E3B] rounded-[18px] p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-[#FCECEB] text-[#A12B29] border border-[#F3C7C5] shrink-0">
                  <AlertTriangle size={19} />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-semibold text-[#0F2022] text-sm">{friendlyError.title}</h4>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FCECEB] text-[#A12B29] border border-[#F3C7C5]">
                      Banco Oracle
                    </span>
                  </div>
                  <p className="text-xs text-[#465B5E] leading-relaxed">{friendlyError.message}</p>
                  <p className="text-xs text-[#A12B29] font-medium">{friendlyError.actionSuggestion}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => fetchDashboardData(true)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#F4F7F7] hover:bg-[#E7F0EF] border border-[#DCE7E5] text-xs font-semibold text-[#0F2022] cursor-pointer shrink-0"
              >
                <RotateCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                <span>Tentar Novamente</span>
              </button>
            </div>

            {friendlyError.technicalDetails && (
              <div className="mt-3 pt-3 border-t border-[#E9F0EF]">
                <button
                  type="button"
                  onClick={() => setShowTechDetails((prev) => !prev)}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-[#465B5E] hover:text-[#0F2022] cursor-pointer"
                >
                  <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', showTechDetails && 'rotate-180')} />
                  <span>{showTechDetails ? 'Ocultar detalhes técnicos' : 'Ver código do erro (DBA / Suporte)'}</span>
                </button>
                {showTechDetails && (
                  <div className="mt-2 p-3 rounded-xl bg-[#FDF4F4] border border-[#F3C7C5] font-mono text-[11px] text-[#A12B29] break-all select-all">
                    {friendlyError.technicalDetails}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 2. ROW 1 — Produção de Documentos (5) + SLA Gauge (3) + Risco Focal Dark (4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: Produção de Documentos (Lollipop / Vertical Bar Chart) */}
        <div className="lg:col-span-5 bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#E7F4F3] text-[#0F3D42] flex items-center justify-center shrink-0">
                <Activity size={17} />
              </div>
              <div>
                <h2 className="text-[15px] font-bold text-[#0F2022] tracking-tight">
                  {chartMode === 'modelos' ? 'Produção por Modelo' : 'Produção por Unidade'}
                </h2>
                <p className="text-[12px] text-[#6C8285] mt-0.5">
                  {chartMode === 'modelos'
                    ? `Top 10 documentos mais preenchidos ${periodLabel.phrase}`
                    : 'Consolidado de registros por unidade hospitalar'}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-[#F4F7F7] border border-[#DCE7E5] self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartMode('modelos')}
                className={cn(
                  'px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-all',
                  chartMode === 'modelos'
                    ? 'bg-[#0F3D42] text-white shadow-2xs'
                    : 'text-[#465B5E] hover:text-[#0F2022]'
                )}
              >
                Modelos
              </button>
              <button
                type="button"
                onClick={() => setChartMode('unidades')}
                className={cn(
                  'px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-all',
                  chartMode === 'unidades'
                    ? 'bg-[#0F3D42] text-white shadow-2xs'
                    : 'text-[#465B5E] hover:text-[#0F2022]'
                )}
              >
                Unidades
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-10 gap-2.5 h-52 items-end pt-4">
              {[88, 72, 65, 58, 52, 46, 40, 35, 28, 22].map((h, i) => (
                <Skeleton key={i} className="w-full rounded-xl" style={{ height: `${h}%` }} />
              ))}
            </div>
          ) : barChartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-[#6C8285]">
              Nenhum dado analítico encontrado para o período.
            </div>
          ) : (
            <div className="relative pt-8">
              {/* Linha tracejada de média */}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-[#0F3D42]/20 pointer-events-none z-10 flex justify-end"
                style={{ bottom: `calc(${avgLinePct}% * 0.78 + 26px)` }}
              >
                <span className="-mt-4 text-[10px] font-mono font-semibold text-[#6C8285] bg-white px-1">
                  Média {formatCompactNumber(Math.round(avgBarValue))}
                </span>
              </div>

              <div
                className="grid gap-2 items-end h-52"
                style={{ gridTemplateColumns: `repeat(${barChartData.length}, minmax(0, 1fr))` }}
              >
                {barChartData.map((bar, idx) => {
                  const heightPct = Math.max(14, Math.round((bar.value / maxBarValue) * 100));
                  const isHovered = hoveredBar === idx;
                  const showDefaultPeak = hoveredBar === null && bar.isHighlight;
                  const barTone = bar.isHighlight
                    ? 'bg-[#0F3D42]'
                    : idx % 3 === 2
                      ? 'bg-[#C87D1A]/80'
                      : 'bg-[#1D6E76]/75';

                  return (
                    <div
                      key={bar.id}
                      className="relative flex flex-col items-center h-full justify-end group cursor-pointer"
                      onMouseEnter={() => setHoveredBar(idx)}
                      onMouseLeave={() => setHoveredBar(null)}
                    >
                      {(isHovered || showDefaultPeak) && (
                        <div className="absolute -top-9 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-lg bg-[#0F2022] text-white shadow-md whitespace-nowrap pointer-events-none">
                          <div className="text-[10px] font-semibold max-w-[160px] truncate">
                            {bar.fullLabel}
                          </div>
                          <div className="text-[10px] font-mono text-[#6EE7B7] font-bold">
                            {formatCompactNumber(bar.value)} docs
                          </div>
                        </div>
                      )}

                      <div className="w-full flex-1 flex items-end justify-center px-1">
                        <div className="relative w-full max-w-[20px] h-full flex items-end justify-center">
                          <div
                            className={cn(
                              'w-full rounded-t-lg rounded-b-sm transition-all duration-500 ease-out group-hover:opacity-100',
                              barTone,
                              !bar.isHighlight && hoveredBar !== null && !isHovered && 'opacity-50'
                            )}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                      </div>

                      <span
                        className={cn(
                          'mt-2 text-[10px] font-mono truncate max-w-full',
                          bar.isHighlight ? 'text-[#0F2022] font-bold' : 'text-[#6C8285]'
                        )}
                      >
                        {bar.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Card 2: SLA de Assinatura (24h) — Radial Gauge */}
        <div className="lg:col-span-3 bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[#0F2022] tracking-tight">
                SLA de Assinatura
              </h2>
              <p className="text-[12px] text-[#6C8285] mt-0.5">
                Fechamento em até 24h
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#E7F4F3] text-[#0F3D42] flex items-center justify-center shrink-0">
              <FileCheck2 size={16} />
            </div>
          </div>

          <div className="my-2">
            {loading ? (
              <div className="h-36 flex items-center justify-center">
                <Skeleton className="h-28 w-44 rounded-t-full" />
              </div>
            ) : (
              <SlaRadialGauge percentage={slaValue} />
            )}
          </div>

          <div className="pt-3 border-t border-[#E9F0EF] grid grid-cols-3 gap-2 text-center">
            {(faixasSla.length > 0 ? faixasSla.slice(0, 3) : [
              { FAIXA_SLA: 'Assinados', TOTAL: signedPercentValue },
              { FAIXA_SLA: 'Turnos', TOTAL: turnoDia + turnoNoite },
              { FAIXA_SLA: 'Unidades', TOTAL: unitList.length },
            ]).map((f, idx) => (
              <div key={idx} className="min-w-0">
                <div className="text-[10.5px] text-[#6C8285] truncate" title={f.FAIXA_SLA}>
                  {f.FAIXA_SLA}
                </div>
                <div className="text-[13px] font-bold font-mono text-[#0F2022] tabular-nums mt-0.5">
                  {faixasSla.length > 0
                    ? formatCompactNumber(Number(f.TOTAL))
                    : idx === 0
                      ? `${signedPercentValue.toFixed(1).replace('.', ',')}%`
                      : formatCompactNumber(Number(f.TOTAL))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Card 3: ÚNICO CARD ESCURO FOCAL — Risco de Governança */}
        <div className="lg:col-span-4 clinical-focal-dark rounded-[20px] p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 text-[#6EE7B7] flex items-center justify-center shrink-0">
                <ShieldAlert size={18} />
              </div>
              <div>
                <h2 className="text-[15px] font-bold text-white tracking-tight">
                  Risco de Governança
                </h2>
                <p className="text-[12px] text-white/70 mt-0.5">
                  Pontos prioritários de saneamento
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/10 border border-white/15 text-white/90">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
              Live
            </span>
          </div>

          {/* 2 Sub-tiles escuros */}
          <div className="grid grid-cols-2 gap-3 my-4">
            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5">
              <div className="text-[22px] font-bold font-[family-name:var(--font-manrope)] text-white tabular-nums leading-none">
                {loading ? <Skeleton className="h-6 w-12 bg-white/15" /> : idleTemplates === null ? '—' : idleTemplates}
              </div>
              <div className="text-[11px] text-white/70 mt-1.5">
                Modelos ociosos
              </div>
            </div>

            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5">
              <div className="text-[22px] font-bold font-[family-name:var(--font-manrope)] text-white tabular-nums leading-none">
                {loading ? <Skeleton className="h-6 w-12 bg-white/15" /> : unitList.length}
              </div>
              <div className="text-[11px] text-white/70 mt-1.5">
                Unidades ativas
              </div>
            </div>
          </div>

          {/* 2 Barras de progresso */}
          <div className="space-y-3 mb-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-white/80">Catálogo em uso</span>
                <span className="font-mono font-bold text-white tabular-nums">{activeRatio === null ? '—' : `${activeRatio}%`}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#34D399] transition-all duration-500"
                  style={{ width: `${activeRatio ?? 0}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-white/80">Adesão assinatura (SLA 24h)</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  {slaValue.toFixed(1).replace('.', ',')}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F59E0B] transition-all duration-500"
                  style={{ width: `${Math.min(100, slaValue)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Banner branco acionável no rodapé (Von Restorff CTA) */}
          <div className="rounded-2xl bg-white p-3 flex items-center justify-between gap-3 shadow-sm">
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-[#0F2022] truncate">
                {idleTemplates === null
                  ? 'Totais do catálogo não disponíveis'
                  : idleTemplates > 0
                    ? `${idleTemplates} modelos para revisar`
                    : 'Catálogo em conformidade'}
              </div>
              <div className="text-[11px] text-[#6C8285] truncate">
                Saneamento e padronização {resolvedVersion}
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push('/documentos')}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#0F3D42] hover:bg-[#155259] text-white text-[11.5px] font-bold cursor-pointer shrink-0"
            >
              <span>Auditar</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* 3. ROW 2 — 3 Cards Equilibrados (Saúde do Catálogo, Unidades Hospitalares, Fluxo por Turno) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card A: Saúde do Catálogo */}
        <div className="bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-6 flex flex-col justify-between min-h-[210px]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-[#0F2022]">Saúde do Catálogo</h3>
              <p className="text-[12px] text-[#6C8285] mt-0.5">
                Distribuição de templates ({resolvedVersion})
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push('/similaridade')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F4C52] hover:text-[#0F3D42] cursor-pointer shrink-0"
            >
              <span>Similaridade</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="my-5 space-y-4">
            <div className="flex items-baseline gap-2">
              <span className="text-[28px] font-bold font-[family-name:var(--font-manrope)] text-[#0F2022] tabular-nums leading-none">
                {loading ? <Skeleton className="h-7 w-20" /> : totalTemplates === null ? '—' : totalTemplates.toLocaleString('pt-BR')}
              </span>
              <span className="text-[12px] text-[#6C8285]">modelos cadastrados</span>
            </div>

            <div className="h-3 w-full rounded-full bg-[#EFF4F4] overflow-hidden flex gap-0.5">
              <div
                className="h-full bg-[#0F4C52] rounded-l-full transition-all duration-500"
                style={{ width: `${activeRatio ?? 0}%` }}
              />
              <div
                className="h-full bg-[#C87D1A] rounded-r-full transition-all duration-500"
                style={{ width: `${idleRatio ?? 0}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0F4C52] mt-1 shrink-0" />
                <div>
                  <div className="text-[11px] text-[#6C8285]">Ativos em uso</div>
                  <div className="text-[14px] font-bold font-mono text-[#0F2022] tabular-nums">
                    {activeTemplates === null ? '—' : `${activeTemplates.toLocaleString('pt-BR')} (${activeRatio}%)`}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C87D1A] mt-1 shrink-0" />
                <div>
                  <div className="text-[11px] text-[#6C8285]">Ociosos</div>
                  <div className="text-[14px] font-bold font-mono text-[#0F2022] tabular-nums">
                    {idleTemplates === null ? '—' : `${idleTemplates.toLocaleString('pt-BR')} (${idleRatio}%)`}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Card B: Unidades Hospitalares */}
        <div className="bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-6 flex flex-col justify-between min-h-[210px]">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[#0F2022]">Unidades Hospitalares</h3>
              <p className="text-[12px] text-[#6C8285] mt-0.5">
                Participação na produção assistencial
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push('/hospitais')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F4C52] hover:text-[#0F3D42] cursor-pointer shrink-0"
            >
              <span>Ver todas</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          ) : unitList.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#6C8285]">
              Nenhuma unidade retornada pelo Oracle.
            </div>
          ) : (
            <div className="space-y-2.5">
              {unitList.slice(0, 4).map((unit, idx) => {
                const share =
                  totalUnitProduction > 0
                    ? ((unit.QTD_TOTAL_PREENCHIDA / totalUnitProduction) * 100).toFixed(1)
                    : '0.0';
                return (
                  <button
                    key={unit.CD_MULTI_EMPRESA}
                    type="button"
                    onClick={() => router.push(`/hospitais?id=${unit.CD_MULTI_EMPRESA}`)}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F4F7F7] hover:bg-[#E7F4F3] border border-[#E9F0EF] hover:border-[#CBE2DF] text-left cursor-pointer group transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-white border border-[#DCE7E5] text-[#0F3D42] flex items-center justify-center shrink-0">
                        <Building2 size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#0F2022] group-hover:text-[#0F3D42] truncate">
                          {unit.SIGLA_UNIDADE}
                        </div>
                        <div className="text-[11px] text-[#6C8285] font-mono tabular-nums">
                          {formatCompactNumber(Number(unit.QTD_TOTAL_PREENCHIDA))} registros
                        </div>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono tabular-nums shrink-0 border',
                        idx === 0
                          ? 'tone-success'
                          : idx === 1
                            ? 'tone-info'
                            : 'tone-neutral'
                      )}
                    >
                      {share}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Card C: Fluxo por Turno (Dia vs. Noite) */}
        <div className="bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] p-6 flex flex-col justify-between min-h-[210px]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-[#0F2022]">Fluxo por Turno</h3>
              <p className="text-[12px] text-[#6C8285] mt-0.5">
                Carga assistencial · {periodLabel.phrase}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#465B5E]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0F4C52]" />
                Dia
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C87D1A]" />
                Noite
              </span>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-6 h-36 items-end pt-6">
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-5 items-end pt-4">
              {/* Barra Diurno */}
              <div className="flex flex-col items-center gap-2.5">
                <div className="w-full h-32 rounded-2xl bg-[#F4F7F7] border border-[#E9F0EF] p-2 flex items-end justify-center">
                  <div
                    className="w-full max-w-[64px] rounded-xl bg-[#0F4C52] transition-all duration-500 flex items-start justify-center pt-2"
                    style={{ height: `${diaBarPct}%` }}
                  >
                    <span className="text-[10.5px] font-mono font-bold text-white">
                      {pctDia}%
                    </span>
                  </div>
                </div>
                <div className="text-center">
                  <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F2022]">
                    <Sun size={13} className="text-[#0F4C52]" />
                    <span>Diurno</span>
                  </div>
                  <div className="text-[11px] font-mono text-[#6C8285] tabular-nums">
                    {turnoDia.toLocaleString('pt-BR')} docs
                  </div>
                </div>
              </div>

              {/* Barra Noturno */}
              <div className="flex flex-col items-center gap-2.5">
                <div className="w-full h-32 rounded-2xl bg-[#F4F7F7] border border-[#E9F0EF] p-2 flex items-end justify-center">
                  <div
                    className="w-full max-w-[64px] rounded-xl bg-[#C87D1A] transition-all duration-500 flex items-start justify-center pt-2"
                    style={{ height: `${noiteBarPct}%` }}
                  >
                    <span className="text-[10.5px] font-mono font-bold text-white">
                      {pctNoite}%
                    </span>
                  </div>
                </div>
                <div className="text-center">
                  <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F2022]">
                    <Moon size={13} className="text-[#C87D1A]" />
                    <span>Noturno</span>
                  </div>
                  <div className="text-[11px] font-mono text-[#6C8285] tabular-nums">
                    {turnoNoite.toLocaleString('pt-BR')} docs
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
