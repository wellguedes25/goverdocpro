"use client";

import React from 'react';
import { ArrowLeftRight, Clock, Layers, FileText } from 'lucide-react';
import { MigracaoKpisData } from '@/types/migracao.types';

interface MigracaoKpisProps {
  kpis: MigracaoKpisData;
}

export function MigracaoKpis({ kpis }: MigracaoKpisProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Progresso Geral da Migração */}
      <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex flex-col justify-between transition-all">
        <div className="flex items-center justify-between text-xs font-semibold mb-2">
          <span className="uppercase tracking-wider text-[11px] text-[#6C8285]">Progresso de Migração</span>
          <div className="p-2 rounded-xl bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]">
            <ArrowLeftRight size={17} />
          </div>
        </div>
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-mono tabular-nums tracking-tight my-1 text-[#0F2022]">
              {kpis.percentualConcluido}%
            </span>
            <span className="text-xs font-bold text-[#0F4C52]">concluído</span>
          </div>
          <p className="text-[11px] text-[#465B5E] mt-1 font-medium">
            <strong className="font-mono">{kpis.totalMigrados}</strong> de <strong className="font-mono">{kpis.totalFlex}</strong> modelos Flex migrados
          </p>
        </div>
        <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-4">
          <div
            className="h-full bg-[#0F3D42] rounded-full transition-all duration-500"
            style={{ width: `${Math.max(Math.min(kpis.percentualConcluido, 100), kpis.totalMigrados > 0 ? 3 : 0)}%` }}
          />
        </div>
      </div>

      {/* 2. Em Andamento */}
      <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex flex-col justify-between transition-all">
        <div className="flex items-center justify-between text-xs font-semibold mb-2">
          <span className="uppercase tracking-wider text-[11px] text-[#6C8285]">Desenvolvimento &amp; Testes</span>
          <div className="p-2 rounded-xl bg-[#FDF4E6] text-[#8E5409] border border-[#F1D9B2]">
            <Clock size={17} />
          </div>
        </div>
        <div>
          <div className="text-3xl font-extrabold font-mono tabular-nums tracking-tight my-1 text-[#0F2022]">
            {kpis.totalEmAndamento + kpis.totalHomologacao}
          </div>
          <p className="text-[11px] text-[#465B5E] mt-1 font-medium flex items-center gap-2">
            <span>Dev: <strong className="font-mono">{kpis.totalEmAndamento}</strong></span>
            <span>•</span>
            <span>Homologação: <strong className="font-mono">{kpis.totalHomologacao}</strong></span>
          </p>
        </div>
        <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-4">
          <div className="h-full bg-[#C87D1A] rounded-full w-2/3" />
        </div>
      </div>

      {/* 3. Fila Pendente */}
      <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex flex-col justify-between transition-all">
        <div className="flex items-center justify-between text-xs font-semibold mb-2">
          <span className="uppercase tracking-wider text-[11px] text-[#6C8285]">Fila Pendente (Backlog Flex)</span>
          <div className="p-2 rounded-xl bg-[#E8F3F5] text-[#13535B] border border-[#C4DFE3]">
            <Layers size={17} />
          </div>
        </div>
        <div>
          <div className="text-3xl font-extrabold font-mono tabular-nums tracking-tight my-1 text-[#0F2022]">
            {kpis.totalPlanejados + kpis.totalNaoIniciados}
          </div>
          <p className="text-[11px] text-[#465B5E] mt-1 font-medium flex items-center gap-2">
            <span>Planejados: <strong className="font-mono">{kpis.totalPlanejados}</strong></span>
            <span>•</span>
            <span>A Iniciar: <strong className="font-mono">{kpis.totalNaoIniciados}</strong></span>
          </p>
        </div>
        <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-4">
          <div className="h-full bg-[#1D6E76] rounded-full w-1/2" />
        </div>
      </div>

      {/* 4. Inventário Geral por Tecnologia */}
      <div className="bg-white border border-[#DCE7E5] shadow-[var(--shadow-sm)] rounded-[20px] p-5 flex flex-col justify-between transition-all">
        <div className="flex items-center justify-between text-xs font-semibold mb-2">
          <span className="uppercase tracking-wider text-[11px] text-[#6C8285]">Inventário do Catálogo</span>
          <div className="p-2 rounded-xl bg-[#E7F6F1] text-[#0B6A52] border border-[#BEE4D8]">
            <FileText size={17} />
          </div>
        </div>
        <div>
          <div className="flex items-baseline gap-4 my-1">
            <div>
              <span className="text-3xl font-extrabold font-mono tabular-nums text-[#0F4C52]">{kpis.totalHtml5}</span>
              <span className="text-[10px] text-[#6C8285] uppercase font-semibold block">V3 (HTML5)</span>
            </div>
            <div className="text-xl font-light text-[#B6C5C7]">/</div>
            <div>
              <span className="text-3xl font-extrabold font-mono tabular-nums text-[#C87D1A]">{kpis.totalFlex}</span>
              <span className="text-[10px] text-[#6C8285] uppercase font-semibold block">V2 (Flex)</span>
            </div>
          </div>
          <p className="text-[11px] text-[#465B5E] mt-1 font-medium">
            Total mapeado no prontuário eletrônico
          </p>
        </div>
        <div className="w-full h-1.5 bg-[#EFF4F4] rounded-full overflow-hidden mt-4">
          <div
            className="h-full bg-gradient-to-r from-[#0F4C52] to-[#C87D1A] rounded-full"
            style={{ width: `${Math.min(((kpis.totalHtml5 + kpis.totalFlex) > 0 ? (kpis.totalHtml5 / (kpis.totalHtml5 + kpis.totalFlex)) * 100 : 0) + 10, 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
