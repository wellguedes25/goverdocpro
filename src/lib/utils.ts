import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const getToday = () => new Date().toISOString().split('T')[0];

export const get30DaysAgo = () => {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().split('T')[0];
};

/** 
 * Helper robusto para buscar valor de chave independente de case ou aspas 
 * Comum em resultados do oracledb
 */
export const getVal = (row: unknown, key: string): unknown => {
  if (!row || typeof row !== 'object') return undefined;
  const target = key.toUpperCase();
  const record = row as Record<string, unknown>;
  const foundKey = Object.keys(record).find(k => k.replace(/"/g, '').toUpperCase() === target);
  return foundKey ? record[foundKey] : undefined;
};

/**
 * Formata data e hora no padrão DD/MM/YYYY HH24:MI:SS
 */
export function formatDateTime(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';

  const d = val instanceof Date ? val : new Date(val as string | number);
  if (isNaN(d.getTime())) {
    return String(val);
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());

  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
}

/**
 * Formata uma data no padrão local dd/mm/aaaa (sem hora).
 * Usar para "último uso" e demais datas que não precisam da hora;
 * para data + hora, usar formatDateTime.
 */
export function formatDateBR(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  const d = val instanceof Date ? val : new Date(val as string | number | Date);
  if (isNaN(d.getTime())) {
    return String(val);
  }
  return d.toLocaleDateString('pt-BR');
}

/**
 * Detecta se uma coluna ou valor representa uma data/hora
 */
export function isDateLike(val: unknown, colName?: string): boolean {
  if (val === undefined || val === null) return false;
  if (val instanceof Date) return true;
  if (colName) {
    const colUpper = colName.toUpperCase();
    if (
      colUpper.includes('USO') ||
      colUpper.includes('DATA') ||
      colUpper.includes('DH_') ||
      colUpper.includes('CRIACAO') ||
      colUpper.includes('ATUALIZACAO')
    ) {
      return !isNaN(new Date(val as string | number).getTime());
    }
  }
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(val)) {
    return !isNaN(new Date(val).getTime());
  }
  return false;
}

/**
 * Converte strings de data (ISO/SQL ou DD/MM/YYYY[ HH:mm[:ss]]) ou Date em timestamp em ms.
 * Retorna null para números puros, textos comuns ou datas inválidas.
 */
export function parseDateTimestamp(val: unknown): number | null {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.getTime();
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(trimmed);
  if (brMatch) {
    const [, dd, mm, yyyy, hh = '0', mi = '0', ss = '0'] = brMatch;
    const dt = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss));
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }

  if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }

  return null;
}
