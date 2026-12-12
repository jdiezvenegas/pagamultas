import type { CategoryId } from '../types/finance';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
  colorClass: string;
  barColor: string;
}

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  bares: {
    id: 'bares',
    label: 'Bares y restaurantes',
    shortLabel: 'Bares',
    colorClass: 'text-amber-700 dark:text-amber-400',
    barColor: '#D97706',
  },
  supermercado: {
    id: 'supermercado',
    label: 'Supermercado y hogar',
    shortLabel: 'Supermercado',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    barColor: '#16A34A',
  },
  transporte: {
    id: 'transporte',
    label: 'Transporte y peajes',
    shortLabel: 'Transporte',
    colorClass: 'text-sky-700 dark:text-sky-400',
    barColor: '#0284C7',
  },
  facturas: {
    id: 'facturas',
    label: 'Facturas y suministros',
    shortLabel: 'Facturas',
    colorClass: 'text-indigo-700 dark:text-indigo-400',
    barColor: '#4F46E5',
  },
  multas: {
    id: 'multas',
    label: 'Multas y tasas',
    shortLabel: 'Multas',
    colorClass: 'text-rose-700 dark:text-rose-400',
    barColor: '#DC2626',
  },
  ocio: {
    id: 'ocio',
    label: 'Ocio y viajes',
    shortLabel: 'Ocio',
    colorClass: 'text-teal-700 dark:text-teal-400',
    barColor: '#0D9488',
  },
  compras: {
    id: 'compras',
    label: 'Compras',
    shortLabel: 'Compras',
    colorClass: 'text-slate-700 dark:text-slate-300',
    barColor: '#475569',
  },
  regalos: {
    id: 'regalos',
    label: 'Regalos y sorpresas',
    shortLabel: 'Regalos',
    colorClass: 'text-pink-700 dark:text-pink-400',
    barColor: '#DB2777',
  },
  salud: {
    id: 'salud',
    label: 'Salud y farmacia',
    shortLabel: 'Salud',
    colorClass: 'text-cyan-700 dark:text-cyan-400',
    barColor: '#0891B2',
  },
  otros: {
    id: 'otros',
    label: 'Otros gastos',
    shortLabel: 'Otros',
    colorClass: 'text-neutral-700 dark:text-neutral-300',
    barColor: '#64748B',
  },
};

export const CATEGORY_LIST: CategoryMeta[] = Object.values(CATEGORIES);
