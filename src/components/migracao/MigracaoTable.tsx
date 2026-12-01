"use client";

import React, { useState, useMemo } from 'react';
import { 
  Database,
  Edit2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DocumentoMigracao } from '@/types/migracao.types';

interface MigracaoTableProps {
  migracoes: DocumentoMigracao[];
  onSelectMigracao: (migracao: DocumentoMigracao) => void;
  searchTerm: string;
  filtroResponsavel: string;
  apenasMinhas: boolean;
}

export function MigracaoTable({
  migracoes,
  onSelectMigracao,
  searchTerm,
  filtroResponsavel,
  apenasMinhas
}: MigracaoTableProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  const filteredItems = useMemo(() => {
    return migracoes.filter(m => {
      const nome = (m.documento_flex?.nome || m.documento_html5?.nome || m.tipo_documento || '').toLowerCase();
      const flexCod = String(m.documento_flex?.cd_documento_mv || m.documento_flex_id || '');
      const lecom = String(m.lecom || '');
      const resp = m.responsavel_dev || m.responsavel || '';
      const respPerfil = m.responsavel_perfil || '';

      const matchSearch = !searchTerm.trim() || 
        nome.includes(searchTerm.toLowerCase()) || 
        flexCod.includes(searchTerm) || 
        lecom.includes(searchTerm);

      let matchResp = filtroResponsavel === 'TODOS' || resp === filtroResponsavel;

      if (apenasMinhas) {
        const meuNomeRegex = /cleiton|wellington|wellguedes/i;
        matchResp = meuNomeRegex.test(resp) || meuNomeRegex.test(respPerfil);
      }

      return matchSearch && matchResp;
    });
  }, [migracoes, searchTerm, filtroResponsavel, apenasMinhas]);

  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1;
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'EM_PRODUCAO':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tone-success border">Produção</span>;
      case 'HOMOLOGACAO':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tone-info border">Homologação</span>;
      case 'DESENVOLVIMENTO':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tone-warning border">Desenvolvimento</span>;
      case 'CONFIGURACAO_PERFIL':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tone-neutral border">Perfil</span>;
      case 'AGENDADO':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E7F4F3] text-[#0F3D42] border border-[#CBE2DF]">Agendado</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tone-neutral border">Pendentes</span>;
    }
  };

  return (
    <div className="bg-white rounded-[20px] border border-[#DCE7E5] shadow-[var(--shadow-sm)] overflow-hidden flex flex-col">
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F4F7F7] text-[#6C8285] text-[11px] font-semibold uppercase tracking-wider select-none border-b border-[#DCE7E5]">
              <th className="py-3.5 px-3.5">Origem Flex (V2)</th>
              <th className="py-3.5 px-3.5">Destino HTML5 (V3)</th>
              <th className="py-3.5 px-3.5 text-center">Status</th>
              <th className="py-3.5 px-3.5 text-center">Esforço</th>
              <th className="py-3.5 px-3.5">LECOM</th>
              <th className="py-3.5 px-3.5">Responsável Dev</th>
              <th className="py-3.5 px-3.5">Previsão</th>
              <th className="py-3.5 px-3.5">Produção</th>
              <th className="py-3.5 px-3.5 text-center w-16">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9F0EF] text-[#0F2022]">
            {paginatedItems.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-16 text-center text-[#6C8285]">
                  <Database size={32} className="mx-auto mb-2 opacity-35 text-[#0F4C52]" />
                  <p className="text-xs font-semibold">Nenhuma demanda encontrada com os filtros atuais.</p>
                </td>
              </tr>
            ) : (
              paginatedItems.map((item, idx) => {
                const flexCod = item.documento_flex?.cd_documento_mv || item.documento_flex_id;
                const html5Cod = item.documento_html5?.cd_documento_mv || item.documento_html5_id;
                const flexNome = item.documento_flex?.nome || item.tipo_documento || 'Flex Sem Nome';
                const html5Nome = item.documento_html5?.nome || 'Ainda não pareado';

                return (
                  <tr 
                    key={item.id || idx} 
                    className="hover:bg-[#F7FAFA] transition-colors group cursor-pointer"
                    onClick={() => onSelectMigracao(item)}
                  >
                    {/* Doc Flex Origem */}
                    <td className="py-3 px-3.5 max-w-xs truncate">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#8E5409] bg-[#FDF4E6] px-1.5 py-0.5 rounded border border-[#F1D9B2]">
                          #{flexCod}
                        </span>
                        <span className="font-semibold text-[#0F2022] group-hover:text-[#0F3D42] transition-colors truncate">
                          {flexNome}
                        </span>
                      </div>
                    </td>

                    {/* Doc HTML5 Pareado */}
                    <td className="py-3 px-3.5 max-w-xs truncate">
                      {html5Cod ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#0F3D42] bg-[#E7F4F3] px-1.5 py-0.5 rounded border border-[#CBE2DF]">
                            #{html5Cod}
                          </span>
                          <span className="text-[#465B5E] font-medium truncate">
                            {html5Nome}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#6C8285] italic text-[11px]">
                          Em desenvolvimento
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-3.5 text-center whitespace-nowrap">
                      {getStatusBadge(item.status)}
                    </td>

                    {/* Esforço */}
                    <td className="py-3 px-3.5 text-center font-mono text-[11px] text-[#465B5E]">
                      {item.complexidade || 'MEDIA'}
                    </td>

                    {/* LECOM */}
                    <td className="py-3 px-3.5 font-mono text-[11px] text-[#0F2022] whitespace-nowrap">
                      {item.lecom || '—'}
                    </td>

                    {/* Responsável Dev */}
                    <td className="py-3 px-3.5 text-[#465B5E] font-medium whitespace-nowrap">
                      {item.responsavel_dev || item.responsavel || '—'}
                    </td>

                    {/* Previsão */}
                    <td className="py-3 px-3.5 font-mono text-[11px] text-[#6C8285] whitespace-nowrap">
                      {formatDate(item.data_conclusao_prevista)}
                    </td>

                    {/* Produção */}
                    <td className="py-3 px-3.5 font-mono text-[11px] text-[#6C8285] whitespace-nowrap">
                      {formatDate(item.data_conclusao_efetiva)}
                    </td>

                    {/* Ações */}
                    <td className="py-3 px-3.5 text-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMigracao(item);
                        }}
                        className="p-1.5 rounded-lg text-[#6C8285] hover:text-[#0F3D42] hover:bg-[#E7F4F3] transition-all cursor-pointer"
                        title="Editar Demanda"
                      >
                        <Edit2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      <div className="p-3.5 border-t border-[#DCE7E5] bg-[#F4F7F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#465B5E]">
        <div>
          Exibindo <b>{paginatedItems.length}</b> de <b>{filteredItems.length}</b> demandas
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5 self-center sm:self-auto">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] hover:bg-[var(--dock-bg)] disabled:opacity-30 disabled:pointer-events-none text-xs font-semibold text-[var(--text-primary)] transition-all shadow-2xs cursor-pointer"
            >
              Anterior
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--card-bg)] border border-[var(--border-subtle)] font-mono font-bold text-[var(--text-primary)] text-xs">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--card-bg)] hover:bg-[var(--dock-bg)] disabled:opacity-30 disabled:pointer-events-none text-xs font-semibold text-[var(--text-primary)] transition-all shadow-2xs cursor-pointer"
            >
              Próxima
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
