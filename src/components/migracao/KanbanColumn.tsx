"use client";

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DocumentoMigracao, StatusMigracao, DocumentoFlexItem } from '@/types/migracao.types';
import { KanbanCard } from './KanbanCard';

interface KanbanColumnProps {
  id: StatusMigracao;
  label: string;
  cor: string;
  limiteWip?: number;
  items: DocumentoMigracao[];
  onSelectMigracao: (migracao: DocumentoMigracao) => void;
  onNovaMigracaoNaEtapa?: (etapaId: StatusMigracao) => void;
  onDropItem?: (id: string, targetStatus: StatusMigracao) => void;
  onDropBacklogDoc?: (doc: DocumentoFlexItem, targetStatus: StatusMigracao) => void;
}

export function KanbanColumn({
  id,
  label,
  limiteWip,
  items,
  onSelectMigracao,
  onNovaMigracaoNaEtapa,
  onDropItem,
  onDropBacklogDoc
}: KanbanColumnProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const isWipExceeded = limiteWip !== undefined && items.length > limiteWip;

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const rawData = e.dataTransfer.getData('text/plain');
    if (!rawData) return;

    try {
      const parsed = JSON.parse(rawData);
      if (parsed.isBacklog && parsed.doc) {
        onDropBacklogDoc?.(parsed.doc, id);
        return;
      }
    } catch {
      // Not JSON, proceed with standard id
    }

    if (onDropItem) {
      onDropItem(rawData, id);
    }
  };

  return (
    <div 
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex flex-col bg-white rounded-[18px] border border-[#DCE7E5] p-3 min-w-[260px] max-w-[280px] shrink-0 h-full max-h-[calc(100vh-280px)] shadow-[var(--shadow-sm)] transition-colors",
        isDragOver && "border-[#0F3D42] bg-[#F2FAF8] ring-2 ring-[#0F3D42]/15"
      )}
    >
      {/* Header da Coluna */}
      <div className="flex items-center justify-between pb-3 mb-2 border-b border-[#E9F0EF]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#0F2022] tracking-wide uppercase">
            {label}
          </span>
          <span className={cn(
            "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border",
            isWipExceeded
              ? "tone-danger"
              : "bg-[#F4F7F7] text-[#465B5E] border-[#DCE7E5]"
          )}>
            {items.length}{limiteWip ? `/${limiteWip}` : ''}
          </span>
        </div>

        {onNovaMigracaoNaEtapa && (
          <button
            onClick={() => onNovaMigracaoNaEtapa(id)}
            className="p-1 rounded-md text-[#6C8285] hover:text-[#0F3D42] hover:bg-[#E7F4F3] transition-all cursor-pointer"
            title={`Adicionar documento em ${label}`}
          >
            <Plus size={14} />
          </button>
        )}
      </div>

      {/* Cards Container */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5 scrollbar-thin">
        {items.length === 0 ? (
          <div className="h-32 border-2 border-dashed border-[var(--border-subtle)] rounded-xl flex items-center justify-center p-4 text-center bg-[var(--dock-bg)]/20">
            <span className="text-[11px] text-[var(--text-muted)] font-medium">
              Arraste itens aqui ou selecione o botão de adição acima
            </span>
          </div>
        ) : (
          items.map(m => (
            <KanbanCard
              key={m.id}
              migracao={m}
              onSelect={onSelectMigracao}
            />
          ))
        )}
      </div>
    </div>
  );
}
