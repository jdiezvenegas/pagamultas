import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Search, Smartphone, Trash2 } from 'lucide-react';
import type { CategoryId, Expense, Group, Settlement } from '../types/finance';
import { getCurrentUserMember, isExpenseVisibleToViewer } from '../utils/calculations';
import { CATEGORIES, CATEGORY_LIST } from '../utils/categories';
import { convertCurrency, formatMoney } from '../utils/currency';

interface LedgerViewProps {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  viewerByGroup: Record<string, string>;
  retentionMonths?: number;
  expiredCount?: number;
  onPruneOldData?: () => { totalDeleted: number };
  onOpenSettlement: () => void;
  onDeleteSettlement: (id: string) => void;
}

type FilterType = 'all' | 'expenses' | 'income';

export const LedgerView: React.FC<LedgerViewProps> = ({
  groups,
  expenses,
  settlements,
  viewerByGroup,
  retentionMonths = 2,
  expiredCount = 0,
  onPruneOldData,
  onOpenSettlement,
  onDeleteSettlement,
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [pruneNote, setPruneNote] = useState<string | null>(null);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const entries = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'expense' | 'settlement';
      date: string;
      title: string;
      subtitle: string;
      category?: CategoryId;
      groupName: string;
      amount: number;
      currency: Group['currency'];
      isPositive: boolean; // income or reimbursement received
    }> = [];

    for (const exp of expenses) {
      const g = groupMap.get(exp.groupId);
      if (!g) continue;
      const viewer = getCurrentUserMember(g, viewerByGroup);
      if (!isExpenseVisibleToViewer(exp, viewer?.id)) continue;

      const payerName = g.members.find((m) => m.id === exp.paidById)?.name ?? 'Alguien';
      const myShare = viewer ? exp.shares[viewer.id] ?? 0 : 0;
      const paidByMe = viewer ? exp.paidById === viewer.id : false;

      items.push({
        id: exp.id,
        kind: 'expense',
        date: exp.date,
        title: exp.title,
        subtitle: `Pagó ${payerName} · Tu parte ${formatMoney(myShare, g.currency)}`,
        category: exp.category,
        groupName: g.name,
        amount: paidByMe ? exp.amountInGroupCurrency : myShare,
        currency: g.currency,
        isPositive: false,
      });
    }

    for (const st of settlements) {
      const g = groupMap.get(st.groupId);
      if (!g) continue;
      const viewer = getCurrentUserMember(g, viewerByGroup);
      const fromName = g.members.find((m) => m.id === st.fromId)?.name ?? 'Alguien';
      const toName = g.members.find((m) => m.id === st.toId)?.name ?? 'Alguien';
      const receivedByMe = viewer ? st.toId === viewer.id : false;
      const amtInGroup = convertCurrency(st.amount, st.currency, g.currency);

      items.push({
        id: st.id,
        kind: 'settlement',
        date: st.date,
        title: `${st.method === 'bizum' ? 'Bizum' : st.method === 'transfer' ? 'Transferencia' : 'Efectivo'}: ${fromName} → ${toName}`,
        subtitle: st.note || 'Liquidación de saldo',
        groupName: g.name,
        amount: amtInGroup,
        currency: g.currency,
        isPositive: receivedByMe,
      });
    }

    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, settlements, groupMap, viewerByGroup]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterType === 'expenses' && item.kind !== 'expense') return false;
      if (filterType === 'income' && item.kind !== 'settlement') return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.groupName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, filterType, selectedCategory, search]);

  // ING-style Category Breakdown
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<CategoryId, number>();
    let grandTotal = 0;

    for (const exp of expenses) {
      const g = groupMap.get(exp.groupId);
      if (!g) continue;
      const viewer = getCurrentUserMember(g, viewerByGroup);
      if (!isExpenseVisibleToViewer(exp, viewer?.id)) continue;
      const share = viewer ? exp.shares[viewer.id] ?? 0 : exp.amountInGroupCurrency;
      if (share <= 0) continue;
      const eur = convertCurrency(share, g.currency, 'EUR');
      totals.set(exp.category, (totals.get(exp.category) ?? 0) + eur);
      grandTotal += eur;
    }

    return CATEGORY_LIST.map((cat) => ({
      cat,
      amount: totals.get(cat.id) ?? 0,
      pct: grandTotal > 0 ? Math.round(((totals.get(cat.id) ?? 0) / grandTotal) * 100) : 0,
    }))
      .filter((row) => row.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [expenses, groupMap, viewerByGroup]);

  const totalBizumsReceived = entries
    .filter((e) => e.kind === 'settlement' && e.isPositive)
    .reduce((acc, e) => acc + e.amount, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Gastos e Ingresos
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Control unificado de tus gastos compartidos, categorías y Bizums recibidos.
          </p>
          {pruneNote && (
            <p className="text-xs text-teal-700 dark:text-teal-400 mt-1 font-medium">
              {pruneNote}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onPruneOldData && (
            <button
              type="button"
              onClick={() => {
                const res = onPruneOldData();
                setPruneNote(
                  res.totalDeleted > 0
                    ? `Se borraron ${res.totalDeleted} movimientos anteriores a ${retentionMonths} ${retentionMonths === 1 ? 'mes' : 'meses'}.`
                    : `No hay movimientos anteriores a ${retentionMonths} ${retentionMonths === 1 ? 'mes' : 'meses'}.`
                );
              }}
              className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              Borrar antiguos ({expiredCount})
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettlement}
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4" />
            Anotar Bizum recibido
          </button>
        </div>
      </div>

      {/* Category Breakdown ING-style */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tu reparto por categorías
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              Recibidos: {formatMoney(totalBizumsReceived, 'EUR')}
            </span>
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="text-sm text-slate-500">Sin gastos categorizados aún.</p>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map(({ cat, amount, pct }) => (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {cat.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(amount, 'EUR')} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(4, pct)}%`, backgroundColor: cat.barColor }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Combined Filterable Ledger */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Buscar en gastos e ingresos"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar concepto, persona o grupo..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todo' },
                  { id: 'expenses', label: 'Gastos' },
                  { id: 'income', label: 'Bizums' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterType === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtrar por categoría"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as CategoryId | 'all')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="all">Todas las categorías</option>
              {CATEGORY_LIST.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No hay movimientos que coincidan con el filtro.
              </div>
            ) : (
              filtered.map((item) => {
                const catMeta = item.category ? CATEGORIES[item.category] : null;
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          item.kind === 'settlement'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {item.kind === 'settlement' ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.date} · {item.groupName}
                          {catMeta ? ` · ${catMeta.shortLabel}` : ''} · {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          item.kind === 'settlement' && item.isPositive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.kind === 'settlement' && item.isPositive ? '+' : ''}
                        {formatMoney(item.amount, item.currency)}
                      </span>
                      {item.kind === 'settlement' && (
                        <button
                          type="button"
                          onClick={() => onDeleteSettlement(item.id)}
                          aria-label={`Eliminar pago ${item.title}`}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
