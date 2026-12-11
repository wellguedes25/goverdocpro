"use client";

/**
 * Terceira visão de /linhagem: história das versões de cada documento.
 *
 * Porte do protótipo `prototipo-linhagem-goverdoc` (React Flow + dagre),
 * mantendo textos, legenda e comportamento pensados para quem não conhece
 * relacionamento de documentos: cada caixa é uma versão, as setas dizem
 * "veio de" (tracejada) e "virou" (cheia). Sem jargão na interface.
 *
 * Cores adaptadas ao design existente "Clinical Light Governance"
 * (tema claro, verde-petróleo, sem neon). As caixas mostram só dados de
 * cadastro das versões — nunca texto clínico.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import dagre from '@dagrejs/dagre';
import { HelpCircle, Loader2, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';

import { cn, formatDateBR } from '@/lib/utils';
import type {
  DocumentVersion,
  LineageRelationType,
  LineageVersionLink,
  LinhagemVersoesResponse,
  MigrationStatus,
} from '@/types/linhagem-versoes.types';

/* ------------------------------------------------------------------ */
/* Situação da migração: rótulo, cor e explicação em linguagem simples */
/* ------------------------------------------------------------------ */

const STATUS_META: Record<
  MigrationStatus,
  { label: string; color: string; badgeClass: string; explain: string }
> = {
  migrado: {
    label: 'Já migrada',
    color: '#0F8B6D',
    badgeClass: 'bg-[#E2F3E9] text-[#14532D]',
    explain:
      'A migração desta versão já foi concluída. Ela já está no editor novo ou já gerou a versão nova.',
  },
  'em-migracao': {
    label: 'Em migração',
    color: '#C87D1A',
    badgeClass: 'bg-[#FBF0D9] text-[#7C4A03]',
    explain: 'Esta versão está passando pela migração neste momento.',
  },
  pendente: {
    label: 'Ainda não migrada',
    color: '#98A2B3',
    badgeClass: 'bg-[#ECEFF3] text-[#3D4753]',
    explain: 'Esta versão ainda está no editor antigo e aguarda a vez de migrar.',
  },
};

const STATUS_ORDER: MigrationStatus[] = ['migrado', 'em-migracao', 'pendente'];

/** Bolinha de cada hospital, na paleta clínica do app. */
const HOSPITAL_PALETTE = ['#155259', '#0F8B6D', '#C87D1A', '#5B7C99', '#1D6E76', '#8E5409'];

const EDGE_COLORS: Record<LineageRelationType, { stroke: string; label: string }> = {
  virou: { stroke: '#1D6E76', label: '#0F4C52' },
  veio: { stroke: '#93A3B5', label: '#5D6B7D' },
};

const NODE_W = 238;
const NODE_H = 108;

/* ------------------------------------------------------------------ */
/* Relações entre versões                                              */
/* ------------------------------------------------------------------ */

interface Relation {
  version: DocumentVersion;
  type: LineageRelationType;
}

function predecessorsOf(
  id: string,
  links: LineageVersionLink[],
  byId: Map<string, DocumentVersion>
): Relation[] {
  return links
    .filter((link) => link.to === id)
    .flatMap((link) => {
      const version = byId.get(link.from);
      return version ? [{ version, type: link.type }] : [];
    });
}

function successorsOf(
  id: string,
  links: LineageVersionLink[],
  byId: Map<string, DocumentVersion>
): Relation[] {
  return links
    .filter((link) => link.from === id)
    .flatMap((link) => {
      const version = byId.get(link.to);
      return version ? [{ version, type: link.type }] : [];
    });
}

/** Todas as versões ligadas a esta, para trás e para a frente. */
function chainOf(id: string, links: LineageVersionLink[]): Set<string> {
  const set = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const link of links) {
      if (link.from === current && !set.has(link.to)) {
        set.add(link.to);
        queue.push(link.to);
      }
      if (link.to === current && !set.has(link.from)) {
        set.add(link.from);
        queue.push(link.from);
      }
    }
  }
  return set;
}

/* ------------------------------------------------------------------ */
/* Caixa de versão e seta com rótulo                                   */
/* ------------------------------------------------------------------ */

interface VersionNodeData extends Record<string, unknown> {
  version: DocumentVersion;
  hospitalColor: string;
  dim: boolean;
  selected: boolean;
}

type VersionNodeType = Node<VersionNodeData, 'version'>;

function StatusBadge({ status }: { status: MigrationStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
        meta.badgeClass
      )}
      title={`${meta.label} — ${meta.explain}`}
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}

function EditorBadge({ editor }: { editor: DocumentVersion['editor'] }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
        editor === '3.0' ? 'bg-[#E7F4F3] text-[#0F3D42]' : 'bg-[#EFF4F4] text-[#465B5E]'
      )}
      title={`Editor ${editor}`}
    >
      Editor {editor}
    </span>
  );
}

const VersionNode = React.memo(function VersionNode({ data }: NodeProps<VersionNodeType>) {
  const { version, hospitalColor, dim, selected } = data;
  const meta = STATUS_META[version.status];
  const dateBR = formatDateBR(version.date);
  const fullTitle = `${version.doc} — ${version.ver} · ${version.hosp} · Editor ${version.editor} · ${meta.label} · criada em ${dateBR}`;

  return (
    <div
      className={cn(
        'w-[238px] cursor-pointer rounded-xl border border-[#DCE7E5] border-l-[5px] bg-white px-3 pt-2.5 pb-3 text-[#0F2022] shadow-[0_1px_3px_rgba(15,32,34,0.10)] transition-[opacity,box-shadow] duration-200',
        selected && 'shadow-[0_0_0_2.5px_#0F4C52,0_6px_16px_rgba(15,32,34,0.16)]',
        dim && 'opacity-30'
      )}
      style={{ borderLeftColor: meta.color }}
      title={fullTitle}
    >
      <Handle type="target" position={Position.Left} className="!h-[9px] !w-[9px] !border-2 !border-white !bg-[#9FB2C5]" />
      <div className="flex items-start justify-between gap-2">
        <span
          className="line-clamp-2 min-w-0 text-[14.5px] leading-snug font-bold break-words"
          title={version.doc}
        >
          {version.doc}
        </span>
        <span
          className="shrink-0 rounded-md bg-[#EFF4F4] px-1.5 py-0.5 text-[11.5px] font-extrabold whitespace-nowrap"
          title={version.ver}
        >
          {version.ver.replace('Versão ', 'v')}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-[#465B5E]">
        <span
          className="h-[9px] w-[9px] shrink-0 rounded-full"
          style={{ background: hospitalColor }}
        />
        <span className="min-w-0 truncate" title={version.hosp}>
          {version.hosp}
        </span>
        <span
          className="ml-auto shrink-0 whitespace-nowrap tabular-nums"
          title={`Criada em ${dateBR}`}
        >
          {dateBR}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <EditorBadge editor={version.editor} />
        <StatusBadge status={version.status} />
      </div>
      <Handle type="source" position={Position.Right} className="!h-[9px] !w-[9px] !border-2 !border-white !bg-[#9FB2C5]" />
    </div>
  );
});

interface VersionEdgeData extends Record<string, unknown> {
  fullLabel: string;
  labelColor: string;
}

type VersionEdgeType = Edge<VersionEdgeData, 'version-link'>;

function VersionEdge(props: EdgeProps<VersionEdgeType>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
  });
  const fullLabel = props.data?.fullLabel ?? props.label;
  const labelColor = props.data?.labelColor ?? '#0F2022';

  return (
    <>
      <BaseEdge id={props.id} path={edgePath} markerEnd={props.markerEnd} style={props.style} />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-auto absolute cursor-help rounded-md border border-[#DCE7E5] bg-white px-1.5 py-0.5 text-[12.5px] leading-tight font-bold whitespace-nowrap"
          title={typeof fullLabel === 'string' ? fullLabel : undefined}
          style={{
            color: labelColor,
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
        >
          {props.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { version: VersionNode };
const edgeTypes = { 'version-link': VersionEdge };

/* ------------------------------------------------------------------ */
/* Desenho: posição de cada caixa e cada seta (dagre)                  */
/* ------------------------------------------------------------------ */

function buildLayout(
  visible: DocumentVersion[],
  links: LineageVersionLink[],
  byId: Map<string, DocumentVersion>,
  hospitalColors: Map<string, string>,
  chain: Set<string> | null,
  selectedId: string | null
): { nodes: VersionNodeType[]; edges: VersionEdgeType[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 42, ranksep: 92, marginx: 14, marginy: 14 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const version of visible) {
    graph.setNode(version.id, { width: NODE_W, height: NODE_H });
  }
  const visibleIds = new Set(visible.map((version) => version.id));
  const visibleLinks = links.filter(
    (link) => visibleIds.has(link.from) && visibleIds.has(link.to)
  );
  for (const link of visibleLinks) {
    graph.setEdge(link.from, link.to);
  }
  dagre.layout(graph);

  const nodes: VersionNodeType[] = visible.map((version) => {
    const point = graph.node(version.id);
    return {
      id: version.id,
      type: 'version',
      position: { x: point.x - NODE_W / 2, y: point.y - NODE_H / 2 },
      data: {
        version,
        hospitalColor: hospitalColors.get(version.hosp) ?? HOSPITAL_PALETTE[0],
        dim: chain ? !chain.has(version.id) : false,
        selected: version.id === selectedId,
      },
    };
  });

  const edges: VersionEdgeType[] = visibleLinks.map((link) => {
    const isVirou = link.type === 'virou';
    const colors = EDGE_COLORS[link.type];
    const inChain = chain ? chain.has(link.from) && chain.has(link.to) : true;
    const from = byId.get(link.from);
    const to = byId.get(link.to);
    const fullLabel =
      from && to
        ? isVirou
          ? `virou — ${from.doc} (${from.ver}, ${from.hosp}) foi migrada e virou ${to.doc} (${to.ver}, ${to.hosp}) no editor 3.0`
          : `veio de — ${to.doc} (${to.ver}, ${to.hosp}) foi criada a partir de ${from.doc} (${from.ver}, ${from.hosp})`
        : link.type;
    return {
      id: `${link.from}>${link.to}`,
      type: 'version-link',
      source: link.from,
      target: link.to,
      label: isVirou ? 'virou' : 'veio de',
      data: { fullLabel, labelColor: colors.label },
      className: inChain ? undefined : 'opacity-10',
      style: {
        stroke: colors.stroke,
        strokeWidth: chain && inChain ? 3 : 2,
        strokeDasharray: isVirou ? undefined : '7 5',
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: colors.stroke, width: 16, height: 16 },
    };
  });

  return { nodes, edges };
}

/* ------------------------------------------------------------------ */
/* Legenda (sempre visível)                                            */
/* ------------------------------------------------------------------ */

function Legend({
  hospitals,
  hospitalColors,
}: {
  hospitals: string[];
  hospitalColors: Map<string, string>;
}) {
  return (
    <section
      aria-label="Legenda do grafo"
      className="flex flex-wrap gap-x-8 gap-y-4 rounded-2xl border border-[#DCE7E5] bg-white p-4 shadow-[var(--shadow-sm)]"
    >
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="mb-2 text-[13px] font-bold text-[#6C8285]">
          Situação da migração (cor da faixa da caixa)
        </h3>
        <ul className="flex flex-col gap-1.5">
          {STATUS_ORDER.map((status) => (
            <li key={status}>
              <StatusBadge status={status} />
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="mb-2 text-[13px] font-bold text-[#6C8285]">Editor</h3>
        <ul className="flex flex-col gap-1.5 text-[13.5px]">
          <li className="flex items-center gap-2">
            <EditorBadge editor="2.0" />
            <span className="text-[12.5px] text-[#6C8285]">versão antiga do editor</span>
          </li>
          <li className="flex items-center gap-2">
            <EditorBadge editor="3.0" />
            <span className="text-[12.5px] text-[#6C8285]">versão nova do editor</span>
          </li>
        </ul>
      </div>
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="mb-2 text-[13px] font-bold text-[#6C8285]">Hospital (bolinha colorida)</h3>
        <ul className="flex flex-col gap-1.5 text-[13.5px] text-[#0F2022]">
          {hospitals.map((hospital) => (
            <li key={hospital} className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: hospitalColors.get(hospital) }}
              />
              <span className="min-w-0 break-words">{hospital}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="mb-2 text-[13px] font-bold text-[#6C8285]">Setas</h3>
        <ul className="flex flex-col gap-1.5 text-[13.5px] text-[#0F2022]">
          <li
            className="flex items-center gap-2"
            title="veio de — foi criada a partir daquela versão"
          >
            <span className="relative inline-block h-0 w-8 shrink-0 border-t-[3px] border-dashed border-[#93A3B5] text-[#93A3B5] after:absolute after:top-[-6px] after:right-[-1px] after:border-y-4 after:border-l-8 after:border-y-transparent after:border-l-current" />
            <span>
              <strong>veio de</strong>{' '}
              <span className="text-[12.5px] text-[#6C8285]">
                = foi criada a partir daquela versão
              </span>
            </span>
          </li>
          <li className="flex items-center gap-2" title="virou — foi migrada para o editor 3.0">
            <span className="relative inline-block h-0 w-8 shrink-0 border-t-[3px] border-[#1D6E76] text-[#1D6E76] after:absolute after:top-[-6px] after:right-[-1px] after:border-y-4 after:border-l-8 after:border-y-transparent after:border-l-current" />
            <span>
              <strong>virou</strong>{' '}
              <span className="text-[12.5px] text-[#6C8285]">= foi migrada para o editor 3.0</span>
            </span>
          </li>
        </ul>
        <p className="mt-2 text-[12.5px] leading-relaxed text-[#6C8285]">
          Passe o mouse sobre uma caixa ou sobre o nome da seta no grafo para ler o texto completo.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Painel de detalhes da versão escolhida                              */
/* ------------------------------------------------------------------ */

function DetailPanel({
  version,
  links,
  byId,
  hospitalColors,
  onJump,
  onCompare,
}: {
  version: DocumentVersion | null;
  links: LineageVersionLink[];
  byId: Map<string, DocumentVersion>;
  hospitalColors: Map<string, string>;
  onJump: (id: string) => void;
  onCompare: () => void;
}) {
  if (!version) {
    return (
      <aside className="w-full min-w-0 self-start rounded-2xl border border-[#DCE7E5] bg-white p-5 break-words shadow-[var(--shadow-sm)] lg:sticky lg:top-4">
        <h3 className="text-lg font-bold text-[#0F2022]">Nenhuma versão escolhida</h3>
        <p className="mt-2 text-sm leading-relaxed text-[#465B5E]">
          Toque em uma caixa do grafo para ver os detalhes dela aqui:{' '}
          <strong className="text-[#0F2022]">
            o que é aquela versão, de onde ela veio e para onde ela foi.
          </strong>
        </p>
        <h4 className="mt-5 mb-2 text-[13px] font-bold text-[#6C8285]">As cores da situação</h4>
        <ul className="flex flex-col gap-3">
          {STATUS_ORDER.map((status) => (
            <li key={status}>
              <StatusBadge status={status} />
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#465B5E]">
                {STATUS_META[status].explain}
              </p>
            </li>
          ))}
        </ul>
      </aside>
    );
  }

  const meta = STATUS_META[version.status];
  const preds = predecessorsOf(version.id, links, byId);
  const succs = successorsOf(version.id, links, byId);
  const dateBR = formatDateBR(version.date);

  const facts: [string, string][] = [
    ['Documento', version.doc],
    ['Versão', version.ver],
    ['Editor', version.editor],
    ['Hospital', version.hosp],
    ['Situação', meta.label],
    ['Data de criação', dateBR],
    ['Campos do formulário', String(version.fields)],
  ];

  return (
    <aside className="w-full min-w-0 self-start rounded-2xl border border-[#DCE7E5] bg-white p-5 break-words shadow-[var(--shadow-sm)] lg:sticky lg:top-4">
      <h3 className="text-lg leading-snug font-bold break-words text-[#0F2022]" title={version.doc}>
        {version.doc}
      </h3>
      <p className="mt-1 text-[13.5px] text-[#465B5E]">
        {version.ver} · criada em {dateBR}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span
          className={cn(
            'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold',
            version.editor === '3.0'
              ? 'bg-[#E7F4F3] text-[#0F3D42]'
              : 'bg-[#EFF4F4] text-[#465B5E]'
          )}
        >
          Editor {version.editor} {version.editor === '3.0' ? '(novo)' : '(antigo)'}
        </span>
        <StatusBadge status={version.status} />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF4F4] px-2 py-0.5 text-[11px] font-bold text-[#0F2022]">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: hospitalColors.get(version.hosp) }}
          />
          {version.hosp}
        </span>
      </div>
      <p className="mt-3 rounded-xl bg-[#F4F7F7] px-3 py-2.5 text-sm leading-relaxed text-[#0F2022]">
        {meta.explain}
      </p>

      <h4 className="mt-5 mb-2 text-[13px] font-bold text-[#6C8285]">Dados desta versão</h4>
      <ul className="flex flex-col gap-2 text-sm">
        {facts.map(([label, value]) => (
          <li key={label} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
            <span className="shrink-0 text-[#6C8285]">{label}</span>
            <b className="min-w-0 text-right font-semibold break-words text-[#0F2022]">{value}</b>
          </li>
        ))}
      </ul>

      <h4 className="mt-5 mb-2 text-[13px] font-bold text-[#6C8285]">De onde ela veio</h4>
      {preds.length === 0 ? (
        <p className="text-sm leading-relaxed text-[#465B5E]">
          É a primeira versão conhecida deste documento. Não há nenhuma versão antes dela.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {preds.map(({ version: pred, type }) => (
            <li key={pred.id}>
              <button
                type="button"
                onClick={() => onJump(pred.id)}
                className="min-h-11 w-full cursor-pointer rounded-xl border border-[#DCE7E5] bg-[#F4F7F7] px-3 py-2.5 text-left text-sm leading-relaxed text-[#0F2022] transition-colors hover:border-[#0F4C52]"
              >
                {type === 'virou'
                  ? `Nasceu quando a ${pred.ver.toLowerCase()} (${pred.hosp}) foi migrada para o editor 3.0.`
                  : `Foi criada a partir da ${pred.ver.toLowerCase()} (${pred.hosp}).`}
                <span className="mt-0.5 block text-[12.5px] font-bold text-[#0F4C52]">
                  Ver esta versão
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h4 className="mt-5 mb-2 text-[13px] font-bold text-[#6C8285]">Para onde ela foi</h4>
      {succs.length === 0 ? (
        <p className="text-sm leading-relaxed text-[#465B5E]">
          Por enquanto, nada veio depois dela. É a versão mais recente desta linha.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {succs.map(({ version: succ, type }) => (
            <li key={succ.id}>
              <button
                type="button"
                onClick={() => onJump(succ.id)}
                className="min-h-11 w-full cursor-pointer rounded-xl border border-[#DCE7E5] bg-[#F4F7F7] px-3 py-2.5 text-left text-sm leading-relaxed text-[#0F2022] transition-colors hover:border-[#0F4C52]"
              >
                {type === 'virou'
                  ? `Depois, ela virou a ${succ.ver.toLowerCase()} (${succ.hosp}) no editor 3.0.`
                  : `Serviu de base para a ${succ.ver.toLowerCase()} (${succ.hosp}).`}
                <span className="mt-0.5 block text-[12.5px] font-bold text-[#0F4C52]">
                  Ver esta versão
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={onCompare}
        className="mt-5 min-h-11 w-full cursor-pointer rounded-xl bg-[#0F3D42] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#155259]"
      >
        Comparar versões
      </button>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Janelas: ajuda e comparação                                         */
/* ------------------------------------------------------------------ */

function ModalShell({
  title,
  wide,
  onClose,
  children,
}: {
  title: string;
  wide?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(9,17,26,0.55)] p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'max-h-[88vh] w-full overflow-auto rounded-2xl bg-white p-5 shadow-2xl',
          wide ? 'max-w-[720px]' : 'max-w-[600px]'
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold break-words text-[#0F2022]">{title}</h3>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#DCE7E5] bg-[#EFF4F4] text-[#0F2022]"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function HelpModal({ onClose }: { onClose: () => void }) {
  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: 'Cada caixa é uma versão de um documento',
      body: 'Dentro da caixa você vê o nome do documento, em qual hospital ela é usada, a data em que foi criada e se ela usa o editor antigo (2.0) ou o novo (3.0).',
    },
    {
      title: 'Siga as setas para contar a história da versão',
      body: (
        <>
          A seta tracejada escrita <strong>“veio de”</strong> mostra a versão que serviu de base
          para criar esta. A seta cheia escrita <strong>“virou”</strong> mostra que a versão foi
          migrada e passou a existir no editor novo (3.0).
        </>
      ),
    },
    {
      title: 'Toque em uma caixa para ver os detalhes',
      body: 'Ao lado do grafo aparece uma explicação simples: o que é aquela versão, de onde ela veio e para onde ela foi. Lá você também pode comparar duas versões do mesmo documento.',
    },
  ];

  return (
    <ModalShell title="Como ler este grafo" onClose={onClose}>
      <ol className="mt-4 flex flex-col gap-4">
        {steps.map((step, index) => (
          <li key={step.title} className="flex items-start gap-3">
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#0F3D42] text-[15px] font-extrabold text-white">
              {index + 1}
            </span>
            <p className="mt-0.5 text-[15px] leading-relaxed text-[#0F2022]">
              <b className="mb-0.5 block">{step.title}</b>
              {step.body}
            </p>
          </li>
        ))}
      </ol>
      <div className="mt-5 text-right">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 cursor-pointer rounded-xl bg-[#0F3D42] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#155259]"
        >
          Entendi
        </button>
      </div>
    </ModalShell>
  );
}

function CompareModal({
  a,
  bId,
  versions,
  onChangeB,
  onClose,
}: {
  a: DocumentVersion;
  bId: string;
  versions: DocumentVersion[];
  onChangeB: (id: string) => void;
  onClose: () => void;
}) {
  const others = versions.filter((version) => version.doc === a.doc && version.id !== a.id);
  const b = others.find((version) => version.id === bId) ?? others[0];
  if (!b) return null;

  const rows: [string, string, string][] = [
    ['Documento', a.doc, b.doc],
    ['Versão', a.ver, b.ver],
    ['Editor', `Editor ${a.editor}`, `Editor ${b.editor}`],
    ['Hospital', a.hosp, b.hosp],
    ['Situação da migração', STATUS_META[a.status].label, STATUS_META[b.status].label],
    ['Data de criação', formatDateBR(a.date), formatDateBR(b.date)],
    ['Campos do formulário', `${a.fields} campos`, `${b.fields} campos`],
  ];

  return (
    <ModalShell title={`Comparar versões de ${a.doc}`} wide onClose={onClose}>
      <div className="mt-4 flex flex-wrap items-center gap-2.5 text-sm text-[#0F2022]">
        <span>
          <strong>{a.ver}</strong> ({a.hosp}) comparada com
        </span>
        <select
          aria-label="Escolher a outra versão"
          value={b.id}
          onChange={(event) => onChangeB(event.target.value)}
          className="max-w-full cursor-pointer rounded-lg border border-[#DCE7E5] bg-[#F4F7F7] px-2.5 py-1.5 text-sm text-[#0F2022]"
        >
          {others.map((version) => (
            <option key={version.id} value={version.id}>
              {version.ver} · {version.hosp} · Editor {version.editor}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-[#6C8285]">
        A comparação mostra só os dados de cadastro das versões, os mesmos que aparecem nas caixas do
        grafo. As linhas destacadas são o que mudou de uma versão para outra.
      </p>
      <div className="w-full overflow-x-auto">
        <table className="mt-3 w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border-b border-[#DCE7E5] px-2.5 py-2 text-left text-[12.5px] font-bold text-[#6C8285]" />
              <th className="border-b border-[#DCE7E5] px-2.5 py-2 text-left text-[12.5px] font-bold text-[#6C8285]">
                {a.ver} · {a.hosp}
              </th>
              <th className="border-b border-[#DCE7E5] px-2.5 py-2 text-left text-[12.5px] font-bold text-[#6C8285]">
                {b.ver} · {b.hosp}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, valueA, valueB]) => {
              const diff = valueA !== valueB;
              return (
                <tr key={label}>
                  <td className="w-[34%] border-b border-[#DCE7E5] px-2.5 py-2 align-top break-words text-[#6C8285]">
                    {label}
                  </td>
                  {[valueA, valueB].map((value, index) => (
                    <td
                      key={index}
                      className={cn(
                        'border-b border-[#DCE7E5] px-2.5 py-2 align-top break-words text-[#0F2022]',
                        diff && 'bg-[#FDF3E0] font-semibold'
                      )}
                    >
                      {value}
                      {diff && (
                        <span className="ml-1.5 inline-block rounded bg-[#EFF4F4] px-1.5 py-px align-middle text-[11px] font-extrabold text-[#0F4C52]">
                          mudou
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-5 text-right">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 cursor-pointer rounded-xl border border-[#DCE7E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F2022] transition-colors hover:border-[#0F4C52]"
        >
          Fechar
        </button>
      </div>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/* Visão completa                                                      */
/* ------------------------------------------------------------------ */

function VersionsGraph({
  nodes,
  edges,
  visibleKey,
  onSelect,
}: {
  nodes: VersionNodeType[];
  edges: VersionEdgeType[];
  visibleKey: string;
  onSelect: (id: string | null) => void;
}) {
  const reactFlow = useReactFlow();

  useEffect(() => {
    const timer = setTimeout(() => {
      reactFlow.fitView({ padding: 0.14, duration: 350 });
    }, 80);
    return () => clearTimeout(timer);
  }, [visibleKey, reactFlow]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodeClick={(_, node) => onSelect(node.id)}
      onPaneClick={() => onSelect(null)}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.14 }}
      minZoom={0.15}
      maxZoom={1.7}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      attributionPosition="top-right"
    >
      <Background color="#C9D8D6" gap={22} size={1.4} />
      <Controls position="bottom-left" />
      <MiniMap
        position="bottom-right"
        pannable
        zoomable
        nodeColor={(node) => STATUS_META[(node as VersionNodeType).data.version.status].color}
      />
    </ReactFlow>
  );
}

export function LineageVersionsView() {
  const router = useRouter();
  const [data, setData] = useState<LinhagemVersoesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hospitalFilter, setHospitalFilter] = useState('todos');
  const [editorFilter, setEditorFilter] = useState('todos');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [compare, setCompare] = useState<{ aId: string; bId: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/oracle/linhagem-versoes');
        if (res.status === 401) {
          router.push('/connect');
          return;
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error || 'Falha ao consultar a linhagem de versões');
        }
        const payload = (await res.json()) as LinhagemVersoesResponse;
        if (cancelled) return;
        setData(payload);
        // Como no protótipo, começa com uma versão escolhida quando ela existe.
        if (payload.versions.some((version) => version.id === 'e2')) {
          setSelectedId('e2');
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Erro ao carregar a linhagem de versões';
        setError(message);
        toast.error(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setHelpOpen(false);
        setCompare(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const versions = useMemo(() => data?.versions ?? [], [data]);
  const links = useMemo(() => data?.links ?? [], [data]);
  const byId = useMemo(
    () => new Map(versions.map((version) => [version.id, version])),
    [versions]
  );

  const hospitals = useMemo(() => {
    const seen: string[] = [];
    for (const version of versions) {
      if (!seen.includes(version.hosp)) seen.push(version.hosp);
    }
    return seen;
  }, [versions]);

  const hospitalColors = useMemo(
    () =>
      new Map(
        hospitals.map((hospital, index) => [
          hospital,
          HOSPITAL_PALETTE[index % HOSPITAL_PALETTE.length],
        ])
      ),
    [hospitals]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return versions.filter((version) => {
      if (hospitalFilter !== 'todos' && version.hosp !== hospitalFilter) return false;
      if (editorFilter !== 'todos' && version.editor !== editorFilter) return false;
      if (q && !version.doc.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [versions, hospitalFilter, editorFilter, query]);

  const selectedVisible = visible.some((version) => version.id === selectedId);
  const selected = selectedVisible && selectedId ? (byId.get(selectedId) ?? null) : null;

  const chain = useMemo(
    () => (selectedId && selectedVisible ? chainOf(selectedId, links) : null),
    [selectedId, selectedVisible, links]
  );

  const layout = useMemo(
    () => buildLayout(visible, links, byId, hospitalColors, chain, selectedId),
    [visible, links, byId, hospitalColors, chain, selectedId]
  );

  const filtersActive = hospitalFilter !== 'todos' || editorFilter !== 'todos' || query.trim() !== '';
  const documentCount = new Set(versions.map((version) => version.doc)).size;
  const migratedCount = versions.filter((version) => version.status === 'migrado').length;

  const clearFilters = useCallback(() => {
    setHospitalFilter('todos');
    setEditorFilter('todos');
    setQuery('');
  }, []);

  const openCompare = useCallback(() => {
    if (!selected) return;
    const preds = predecessorsOf(selected.id, links, byId);
    const succs = successorsOf(selected.id, links, byId);
    let other = preds[0]?.version.id ?? succs[0]?.version.id ?? null;
    if (!other) {
      const sameDoc = versions.filter(
        (version) => version.doc === selected.doc && version.id !== selected.id
      );
      other = sameDoc[0]?.id ?? null;
    }
    if (other) setCompare({ aId: selected.id, bId: other });
  }, [selected, links, byId, versions]);

  if (loading) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[20px] border border-[#DCE7E5] bg-white text-[#6C8285]">
        <Loader2 className="animate-spin text-[#0F3D42]" size={36} />
        <p className="text-xs font-semibold">Carregando a história das versões...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[20px] border border-[#DCE7E5] bg-white p-6 text-center">
        <p className="text-sm font-semibold text-[#0F2022]">
          Não foi possível carregar a história das versões.
        </p>
        <p className="max-w-md text-xs leading-relaxed text-[#6C8285]">
          {error ?? 'Tente atualizar a página. Se o problema continuar, avise a equipe de suporte.'}
        </p>
      </div>
    );
  }

  const chipClass = (active: boolean) =>
    cn(
      'inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold whitespace-normal transition-colors',
      active
        ? 'border-[#0F3D42] bg-[#0F3D42] text-white'
        : 'border-[#DCE7E5] bg-[#EFF4F4] text-[#0F2022] hover:border-[#0F4C52]'
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Explicação em uma frase + ajuda */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-[520px]">
          <h2 className="text-xl font-extrabold tracking-tight break-words text-[#0F2022] sm:text-2xl">
            De onde veio cada documento
          </h2>
          <p className="mt-2 max-w-[680px] text-[15px] leading-relaxed text-[#465B5E]">
            Cada caixa é <strong className="text-[#0F2022]">uma versão de um documento</strong> e
            as setas mostram <strong className="text-[#0F2022]">de onde ela veio</strong> e{' '}
            <strong className="text-[#0F2022]">para onde ela foi</strong>. Assim dá para acompanhar
            a história de cada documento e a migração do editor antigo (2.0) para o novo (3.0).
          </p>
          {data.demo && (
            <span className="mt-3 inline-block max-w-full rounded-full bg-[#EFF4F4] px-3 py-1 text-[12.5px] leading-relaxed break-words text-[#465B5E]">
              Dados de exemplo da demonstração, para validar a leitura antes da ligação com a base
              real.
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F3D42] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#155259] sm:w-auto"
        >
          <HelpCircle size={16} />
          Como ler este grafo
        </button>
      </div>

      {/* Números gerais */}
      <ul className="flex flex-wrap gap-2">
        {[
          [versions.length, 'versões'],
          [documentCount, 'documentos'],
          [hospitals.length, 'hospitais'],
          [migratedCount, 'já migradas'],
          [versions.length - migratedCount, 'em migração ou aguardando'],
        ].map(([count, label]) => (
          <li
            key={label}
            className="rounded-full border border-[#DCE7E5] bg-white px-3.5 py-1.5 text-[13px] text-[#465B5E]"
          >
            <b className="text-[#0F2022]">{count}</b> {label}
          </li>
        ))}
      </ul>

      {/* Filtros */}
      <div
        role="group"
        aria-label="Filtros do grafo"
        className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border border-[#DCE7E5] bg-white p-4 shadow-[var(--shadow-sm)]"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[13px] font-bold text-[#6C8285]">Hospital:</span>
          <button
            type="button"
            aria-pressed={hospitalFilter === 'todos'}
            onClick={() => setHospitalFilter('todos')}
            className={chipClass(hospitalFilter === 'todos')}
          >
            Todos
          </button>
          {hospitals.map((hospital) => (
            <button
              key={hospital}
              type="button"
              aria-pressed={hospitalFilter === hospital}
              onClick={() => setHospitalFilter(hospital)}
              className={chipClass(hospitalFilter === hospital)}
            >
              <span
                className="h-[9px] w-[9px] shrink-0 rounded-full"
                style={{ background: hospitalColors.get(hospital) }}
              />
              {hospital}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[13px] font-bold text-[#6C8285]">Editor:</span>
          <button
            type="button"
            aria-pressed={editorFilter === 'todos'}
            onClick={() => setEditorFilter('todos')}
            className={chipClass(editorFilter === 'todos')}
          >
            Todos
          </button>
          <button
            type="button"
            aria-pressed={editorFilter === '2.0'}
            onClick={() => setEditorFilter('2.0')}
            className={chipClass(editorFilter === '2.0')}
          >
            Editor 2.0 (antigo)
          </button>
          <button
            type="button"
            aria-pressed={editorFilter === '3.0'}
            onClick={() => setEditorFilter('3.0')}
            className={chipClass(editorFilter === '3.0')}
          >
            Editor 3.0 (novo)
          </button>
        </div>

        <div className="flex min-w-0 flex-1 basis-56 items-center gap-2 sm:max-w-[340px]">
          <label htmlFor="busca-versoes" className="text-[13px] font-bold whitespace-nowrap text-[#6C8285]">
            Buscar documento:
          </label>
          <span className="relative min-w-0 flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#6C8285]"
            />
            <input
              id="busca-versoes"
              type="search"
              value={query}
              placeholder="Ex.: prescrição"
              onChange={(event) => setQuery(event.target.value)}
              className="min-h-[38px] w-full min-w-0 rounded-lg border border-[#DCE7E5] bg-[#F4F7F7] py-1.5 pr-2.5 pl-8 text-sm text-[#0F2022] placeholder:text-[#6C8285] focus:border-[#0F4C52] focus:outline-none"
            />
          </span>
        </div>

        <span className="text-[13px] text-[#465B5E] sm:ml-auto">
          Mostrando {visible.length} de {versions.length} versões
          {filtersActive && (
            <>
              {' · '}
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer font-bold text-[#0F4C52] underline"
              >
                limpar filtros
              </button>
            </>
          )}
        </span>
      </div>

      <Legend hospitals={hospitals} hospitalColors={hospitalColors} />

      {/* Grafo + painel */}
      <div className="grid min-w-0 items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_348px]">
        <div className="relative h-[54vh] min-h-[380px] w-full min-w-0 overflow-hidden rounded-2xl border border-[#DCE7E5] bg-white shadow-[var(--shadow-sm)] lg:h-[660px]">
          {visible.length === 0 ? (
            <div
              role="status"
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-auto bg-white p-6 text-center"
            >
              <strong className="block text-[17px] break-words text-[#0F2022]">
                Nenhuma versão foi encontrada
              </strong>
              <p className="max-w-[420px] text-[15px] leading-relaxed text-[#465B5E]">
                Não há nenhuma versão que combine com o hospital, o editor ou o nome que você
                escolheu nos filtros acima.
              </p>
              <p className="max-w-[420px] text-[15px] leading-relaxed text-[#465B5E]">
                Para ver tudo de novo, toque no botão abaixo. Ele limpa os filtros e mostra todas
                as {versions.length} versões.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-11 w-full max-w-[320px] cursor-pointer rounded-xl bg-[#0F3D42] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#155259]"
              >
                Limpar filtros e mostrar tudo
              </button>
            </div>
          ) : (
            <ReactFlowProvider>
              <VersionsGraph
                nodes={layout.nodes}
                edges={layout.edges}
                visibleKey={visible.map((version) => version.id).join(',')}
                onSelect={setSelectedId}
              />
            </ReactFlowProvider>
          )}
        </div>

        <DetailPanel
          version={selected}
          links={links}
          byId={byId}
          hospitalColors={hospitalColors}
          onJump={setSelectedId}
          onCompare={openCompare}
        />
      </div>

      <p className="text-[12.5px] leading-relaxed text-[#6C8285]">
        As caixas mostram só os dados de cadastro de cada versão.
      </p>

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {compare && byId.get(compare.aId) && (
        <CompareModal
          a={byId.get(compare.aId) as DocumentVersion}
          bId={compare.bId}
          versions={versions}
          onChangeB={(id) => setCompare({ aId: compare.aId, bId: id })}
          onClose={() => setCompare(null)}
        />
      )}
    </div>
  );
}
