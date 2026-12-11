"use client";

import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Columns3,
  History,
  Network,
  RotateCw,
  Search,
  X,
  Zap,
  ShieldCheck,
  AlertTriangle,
  GitBranch,
  ChevronDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  LineageAvailableDoc,
  LineageClusterSummary,
  LineageDepth,
} from '@/types/lineage.types';

export type LineageViewMode = 'columns' | 'network' | 'versoes';

/**
 * Alternância entre as visões da linhagem: fluxo de dados em colunas, mapa
 * em rede e história das versões. Compartilhada pela toolbar das visões de
 * fluxo e pela barra da visão de versões.
 */
export function LineageViewToggle({
  viewMode,
  onChangeViewMode,
}: {
  viewMode: LineageViewMode;
  onChangeViewMode: (mode: LineageViewMode) => void;
}) {
  const options: { mode: LineageViewMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'columns', label: 'Fluxo em Colunas', icon: <Columns3 size={13} /> },
    { mode: 'network', label: 'Mapa em Rede', icon: <Network size={13} /> },
    { mode: 'versoes', label: 'História das Versões', icon: <History size={13} /> },
  ];
  return (
    <div className="flex flex-wrap items-center bg-[#F4F7F7] p-1 rounded-full border border-[#DCE7E5] text-xs font-semibold">
      {options.map((option) => (
        <button
          key={option.mode}
          type="button"
          onClick={() => onChangeViewMode(option.mode)}
          className={cn(
            'px-3 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer text-xs',
            viewMode === option.mode
              ? 'bg-[#0F3D42] text-white shadow-2xs font-bold'
              : 'text-[#465B5E] hover:text-[#0F2022]'
          )}
        >
          {option.icon}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

interface LineageToolbarProps {
  viewMode: LineageViewMode;
  onChangeViewMode: (mode: LineageViewMode) => void;
  totalDocs: number;
  totalEdges: number;
  totalFieldsLinked: number;
  totalClusters: number;
  focusDocId: number | null;
  onSelectFocusDoc: (docId: number | null) => void;
  depth: LineageDepth;
  onChangeDepth: (depth: LineageDepth) => void;
  availableDocs: LineageAvailableDoc[];
  clusters: LineageClusterSummary[];
  selectedClusterId: number | null;
  onSelectCluster: (clusterId: number | null) => void;
  showActions: boolean;
  onToggleActions: () => void;
  showRules: boolean;
  onToggleRules: () => void;
  showBroken: boolean;
  onToggleBroken: () => void;
  onRefresh: () => void;
  loading: boolean;
}

export function LineageToolbar({
  viewMode,
  onChangeViewMode,
  totalDocs,
  totalEdges,
  totalFieldsLinked,
  totalClusters,
  focusDocId,
  onSelectFocusDoc,
  depth,
  onChangeDepth,
  availableDocs,
  clusters,
  selectedClusterId,
  onSelectCluster,
  showActions,
  onToggleActions,
  showRules,
  onToggleRules,
  showBroken,
  onToggleBroken,
  onRefresh,
  loading,
}: LineageToolbarProps) {
  const [searchText, setSearchText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const comboRef = useRef<HTMLDivElement | null>(null);

  const selectedDoc = useMemo(
    () => (focusDocId !== null ? availableDocs.find((d) => d.id === focusDocId) || null : null),
    [availableDocs, focusDocId]
  );

  const filteredDocs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return availableDocs.slice(0, 40);
    return availableDocs
      .filter(
        (d) =>
          String(d.id).includes(q) ||
          d.title.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [availableDocs, searchText]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div className="bg-white border border-[#DCE7E5] rounded-[18px] p-3.5 shadow-[var(--shadow-sm)] space-y-3 relative z-30">
      {/* Linha Principal de Controles */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Esquerda: Modo Visual + Busca Rápida + Profundidade */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Toggle Colunas vs Rede vs Versões */}
          <LineageViewToggle viewMode={viewMode} onChangeViewMode={onChangeViewMode} />

          {/* Combobox Pesquisável de Documento */}
          <div ref={comboRef} className="relative">
            <div className="flex items-center bg-[#F4F7F7] border border-[#DCE7E5] focus-within:bg-white focus-within:border-[#0F4C52] rounded-full pl-3 pr-2 py-1 text-xs shadow-2xs min-w-[260px] sm:min-w-[320px]">
              <Search size={13} className="text-[var(--text-muted)] shrink-0 mr-2" />
              <input
                type="text"
                value={
                  dropdownOpen
                    ? searchText
                    : selectedDoc
                      ? `Doc ${selectedDoc.id} — ${selectedDoc.title}`
                      : ''
                }
                placeholder="Buscar documento por código ou nome..."
                onFocus={() => {
                  setDropdownOpen(true);
                  setSearchText('');
                }}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setDropdownOpen(true);
                }}
                className="bg-transparent w-full text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none truncate"
              />
              {focusDocId !== null ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectFocusDoc(null);
                    setSearchText('');
                    setDropdownOpen(false);
                  }}
                  className="p-0.5 rounded-full hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer ml-1"
                  title="Limpar foco e voltar às cadeias"
                >
                  <X size={13} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDropdownOpen((o) => !o)}
                  className="p-0.5 rounded-full hover:bg-[var(--card-hover)] text-[var(--text-muted)] cursor-pointer ml-1"
                >
                  <ChevronDown size={13} />
                </button>
              )}
            </div>

            {dropdownOpen && (
              <div className="absolute left-0 mt-1.5 w-[360px] max-w-[90vw] max-h-72 overflow-y-auto scrollbar-thin rounded-2xl bg-[var(--card-solid)] border border-[var(--border-strong)] shadow-2xl p-1.5 z-50 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectFocusDoc(null);
                    setDropdownOpen(false);
                    setSearchText('');
                  }}
                  className={cn(
                    'w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer',
                    focusDocId === null
                      ? 'bg-[#E7F4F3] text-[#0F3D42]'
                      : 'hover:bg-[#F4F7F7] text-[#0F2022]'
                  )}
                >
                  <span>Visão de Cadeias / Global</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{availableDocs.length} docs</span>
                </button>

                <div className="h-px bg-[var(--border-subtle)] my-1" />

                {filteredDocs.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[11px] text-[var(--text-muted)]">
                    Nenhum documento encontrado para &ldquo;{searchText}&rdquo;.
                  </p>
                ) : (
                  filteredDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        onSelectFocusDoc(doc.id);
                        setDropdownOpen(false);
                        setSearchText('');
                      }}
                      className={cn(
                        'w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-between gap-2',
                        focusDocId === doc.id
                          ? 'bg-[#E7F4F3] text-[#0F3D42]'
                          : 'hover:bg-[#F4F7F7] text-[#0F2022]'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[10.5px]">DOC {doc.id}</span>
                          {doc.isBroken && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold tone-danger border">
                              Quebrado
                            </span>
                          )}
                          {doc.isLegacyV2 && !doc.isBroken && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold tone-warning border">
                              V2
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">{doc.title}</p>
                      </div>
                      <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                        {doc.upstreamCount}↓ {doc.downstreamCount}↑
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Seletor de Profundidade (quando há Foco) */}
          {focusDocId !== null && (
            <div className="flex items-center bg-[var(--card-bg)] p-1 rounded-full border border-[var(--border-subtle)] text-[11px] font-semibold">
              {(
                [
                  { value: 1, label: '1 nível' },
                  { value: 2, label: '2 níveis' },
                  { value: 'all', label: 'Cadeia completa' },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => onChangeDepth(opt.value)}
                  className={cn(
                    'px-2.5 py-1 rounded-full transition-all cursor-pointer',
                    depth === opt.value
                      ? 'bg-[var(--glass-pill-active)] text-[var(--glass-pill-active-ink)] font-bold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Direita: Filtros de Origem + Estatísticas + Atualizar */}
        <div className="flex items-center gap-2 flex-wrap justify-between xl:justify-end">
          {/* Filtros de Origem */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleActions}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer',
                showActions
                  ? 'tone-success'
                  : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-muted)] opacity-60'
              )}
              title="Exibir ou ocultar vínculos originados em Ações SQL de campos"
            >
              <Zap size={11} />
              <span>Ações SQL</span>
            </button>

            <button
              type="button"
              onClick={onToggleRules}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer',
                showRules
                  ? 'tone-info'
                  : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-muted)] opacity-60'
              )}
              title="Exibir ou ocultar vínculos originados em Regras SQL de documentos"
            >
              <ShieldCheck size={11} />
              <span>Regras SQL</span>
            </button>

            <button
              type="button"
              onClick={onToggleBroken}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer',
                showBroken
                  ? 'tone-danger'
                  : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-muted)] opacity-60'
              )}
              title="Exibir ou ocultar referências quebradas (documentos inexistentes)"
            >
              <AlertTriangle size={11} />
              <span>Quebrados</span>
            </button>
          </div>

          {/* Contadores */}
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#F4F7F7] border border-[#DCE7E5] text-[11px] font-semibold text-[#465B5E]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0F4C52]" />
              <b className="text-[#0F2022]">{totalDocs}</b> {totalDocs === 1 ? 'Doc' : 'Docs'}
            </span>
            <span className="opacity-40">•</span>
            <span>
              <b className="text-[#0F2022]">{totalEdges}</b> {totalEdges === 1 ? 'Fluxo' : 'Fluxos'}
            </span>
            <span className="opacity-40">•</span>
            <span className="text-[#0F4C52] font-bold">
              <b>{totalFieldsLinked}</b> Vínculos
            </span>
            {focusDocId === null && (
              <>
                <span className="opacity-40">•</span>
                <span>
                  <b className="text-[#0F2022]">{totalClusters}</b>{' '}
                  {totalClusters === 1 ? 'Cadeia' : 'Cadeias'}
                </span>
              </>
            )}
          </div>

          {/* Atualizar do Oracle */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="py-1 px-3.5 text-xs font-semibold text-[#0F2022] bg-white hover:bg-[#F4F7F7] border border-[#DCE7E5] hover:border-[#0F4C52]/40 rounded-full transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Recarregar Linhagem Diretamente do Oracle"
          >
            <RotateCw size={13} className={cn('text-[#0F3D42]', loading && 'animate-spin')} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* Faixa de Cadeias / Clusters (quando sem foco e > 1 cluster) */}
      {focusDocId === null && clusters.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin pt-2 border-t border-[#E9F0EF] pb-0.5">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#6C8285] flex items-center gap-1 shrink-0 mr-1">
            <GitBranch size={12} className="text-[#0F3D42]" />
            Cadeias:
          </span>

          <button
            type="button"
            onClick={() => onSelectCluster(null)}
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 transition-all cursor-pointer',
              selectedClusterId === null
                ? 'bg-[#0F3D42] text-white border-transparent font-bold'
                : 'bg-[#F4F7F7] border-[#DCE7E5] text-[#465B5E] hover:text-[#0F2022]'
            )}
          >
            Todas ({clusters.length})
          </button>

          {clusters.map((c) => (
            <button
              key={c.clusterId}
              type="button"
              onClick={() => onSelectCluster(selectedClusterId === c.clusterId ? null : c.clusterId)}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 flex items-center gap-1.5 transition-all cursor-pointer',
                selectedClusterId === c.clusterId
                  ? 'bg-[#0F3D42] text-white border-transparent font-bold'
                  : 'bg-[#F4F7F7] border-[#DCE7E5] text-[#465B5E] hover:text-[#0F2022] hover:border-[#0F4C52]/40'
              )}
              title={`${c.docCount} documentos · ${c.edgeCount} fluxos · ${c.totalFieldsLinked} vínculos`}
            >
              {c.hasBroken && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" title="Contém vínculo quebrado" />
              )}
              <span className="truncate max-w-[200px]">{c.label}</span>
              <span className="opacity-70 text-[10px]">({c.docCount})</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
