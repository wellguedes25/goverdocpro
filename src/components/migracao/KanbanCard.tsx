"use client";

import React, { useState } from 'react';
import { ArrowRight, GripVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DocumentoMigracao, StatusMigracao } from '@/types/migracao.types';

interface KanbanCardProps {
  migracao: DocumentoMigracao;
  onSelect: (migracao: DocumentoMigracao) => void;
  onMoveToStatus?: (id: string, status: StatusMigracao) => void;
}

export function KanbanCard({
  migracao,
  onSelect
}: KanbanCardProps) {
  const [isDragging, setIsDragging] = useState(false);
  const nomeDoc = migracao.documento_flex?.nome || migracao.documento_html5?.nome || migracao.tipo_documento || 'Documento Sem Nome';
  const flexCod = migracao.documento_flex?.cd_documento_mv || migracao.documento_flex_id;
  const html5Cod = migracao.documento_html5?.cd_documento_mv || migracao.documento_html5_id;
  const resp = migracao.responsavel_dev || migracao.responsavel || 'Não atribuído';

  // Badges de Complexidade
  const complexidadeBadge = {
    BAIXA: { label: 'Baixa', class: 'tone-neutral' },
    MEDIA: { label: 'Média', class: 'tone-warning' },
    ALTA: { label: 'Alta', class: 'tone-danger' }
  }[migracao.complexidade || 'MEDIA'];

  // Formatação de datas
  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      const [year, month, day] = dateStr.slice(0, 10).split('-');
      return `${day}/${month}/${year}`;
    } catch {
      return dateStr;
    }
  };

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData('text/plain', migracao.id);
    e.dataTransfer.effectAllowed = 'move';
    setIsDragging(true);
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onDragEnd={() => setIsDragging(false)}
      onClick={() => onSelect(migracao)}
      className={cn(
        "group bg-[#FAFBFB] hover:bg-white rounded-xl border border-[#DCE7E5] hover:border-[#0F4C52]/40 hover:shadow-md transition-all p-3.5 flex flex-col justify-between cursor-grab active:cursor-grabbing space-y-3 relative text-[#0F2022]",
        isDragging && "opacity-50 ring-2 ring-[#0F3D42]/30"
      )}
    >
      {/* Top Header: Grip + Nome + Complexidade */}
      <div>
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="flex items-start gap-1.5 min-w-0">
            <GripVertical size={13} className="text-[#8CA0A3] group-hover:text-[#0F4C52] mt-0.5 shrink-0 transition-colors" />
            <h4 className="text-xs font-bold text-[#0F2022] group-hover:text-[#0F3D42] transition-colors leading-snug line-clamp-2 normal-case tracking-normal">
              {nomeDoc}
            </h4>
          </div>
          <span className={cn(
            "text-[9px] font-bold px-1.5 py-0.5 rounded-full border uppercase tracking-wider shrink-0",
            complexidadeBadge.class
          )}>
            {complexidadeBadge.label}
          </span>
        </div>

        {/* Tags de Identificação Técnica */}
        <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono font-medium text-[#6C8285] mt-1">
          <span className="bg-[#F4F7F7] px-1.5 py-0.5 rounded text-[#465B5E] border border-[#DCE7E5]">
            Flex: <strong className="text-[#0F2022]">{flexCod}</strong>
          </span>
          {html5Cod && (
            <span className="bg-[#E7F4F3] px-1.5 py-0.5 rounded text-[#0F3D42] border border-[#CBE2DF]">
              HTML5: <strong>{html5Cod}</strong>
            </span>
          )}
          {migracao.lecom && (
            <span className="tone-info px-1.5 py-0.5 rounded border">
              LECOM: <strong>{migracao.lecom}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Datas e Cronograma */}
      <div className="bg-[#F4F7F7] rounded-lg p-2 border border-[#E9F0EF] text-[10px] space-y-1">
        <div className="flex justify-between items-center text-[#6C8285]">
          <span>Limite dev:</span>
          <span className="font-mono font-semibold text-[#0F2022]">
            {formatDate(migracao.data_conclusao_prevista)}
          </span>
        </div>
        <div className="flex justify-between items-center text-[#6C8285]">
          <span>Entrada produção:</span>
          <span className="font-mono font-semibold text-[#0F2022]">
            {formatDate(migracao.data_conclusao_efetiva)}
          </span>
        </div>
      </div>

      {/* Footer: Responsável */}
      <div className="pt-2 border-t border-[#E9F0EF] flex items-center justify-between text-[11px] text-[#465B5E]">
        <div className="flex items-center gap-1.5 truncate">
          <div className="w-5 h-5 rounded-full bg-[#E7F4F3] flex items-center justify-center text-[10px] font-bold text-[#0F3D42] border border-[#CBE2DF] shrink-0">
            {resp.charAt(0).toUpperCase()}
          </div>
          <span className="truncate text-[10px] text-[#465B5E] font-medium">
            {resp}
          </span>
        </div>

        <span className="text-[10px] font-semibold text-[#0F4C52] flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
          Detalhes <ArrowRight size={11} />
        </span>
      </div>
    </div>
  );
}
