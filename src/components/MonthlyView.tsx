import React, { useMemo, useState } from 'react';
import { Columns, Download, FileSpreadsheet } from 'lucide-react';
import type { CurrencyCode, Expense, Group, MonthlyColumnKey, Settlement } from '../types/finance';
import { computeMonthlySummary } from '../utils/calculations';
import { CATEGORIES } from '../utils/categories';
import { CURRENCY_LIST, formatMoney } from '../utils/currency';
import { exportMonthlyCsv, exportMonthlyPdf, MONTHLY_COLUMN_LABELS } from '../utils/pdfExport';

interface MonthlyViewProps {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  viewerByGroup: Record<string, string>;
  defaultCurrency: CurrencyCode;
  userName: string;
  visibleColumns: MonthlyColumnKey[];
  onChangeVisibleColumns: (cols: MonthlyColumnKey[]) => void;
}

const ALL_COLUMNS: MonthlyColumnKey[] = [
  'date',
  'title',
  'category',
  'group',
  'paidBy',
  'totalTicket',
  'myShare',
  'netImpact',
];

export const MonthlyView: React.FC<MonthlyViewProps> = ({
  groups,
  expenses,
  settlements,
  viewerByGroup,
  defaultCurrency,
  userName,
  visibleColumns,
  onChangeVisibleColumns,
}) => {
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [exporting, setExporting] = useState(false);

  const summary = useMemo(
    () =>
      computeMonthlySummary(
        groups,
        expenses,
        settlements,
        selectedMonth,
        currency,
        viewerByGroup
      ),
    [groups, expenses, settlements, selectedMonth, currency, viewerByGroup]
  );

  const toggleColumn = (col: MonthlyColumnKey) => {
    if (visibleColumns.includes(col)) {
      if (visibleColumns.length <= 2) return; // keep at least 2 columns
      onChangeVisibleColumns(visibleColumns.filter((c) => c !== col));
    } else {
      const ordered = ALL_COLUMNS.filter(
        (c) => c === col || visibleColumns.includes(c)
      );
      onChangeVisibleColumns(ordered);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      await exportMonthlyPdf({
        monthLabel: selectedMonth,
        summary,
        visibleColumns,
        currency,
        userName,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = () => {
    exportMonthlyCsv({
      monthLabel: selectedMonth,
      summary,
      visibleColumns,
      currency,
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Saldo Mensual (Tu parte real)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Si pagas 100 € entre cuatro personas, aquí computa únicamente tu parte real de 25 €.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            aria-label="Seleccionar mes"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
          <select
            aria-label="Moneda del resumen mensual"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            {CURRENCY_LIST.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exporting}
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Generando PDF...' : 'Exportar PDF'}
          </button>
        </div>
      </div>

      {/* 4 Monthly KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tu gasto real del mes
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-2">
            {formatMoney(summary.totalRealShare, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Solo tu parte asignada
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total adelantado en caja
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {formatMoney(summary.totalPaidOutOfPocket, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tickets pagados por ti
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bizums recibidos este mes
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-2">
            +{formatMoney(summary.totalBizumsReceived, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Reembolsos de amigos
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Balance pendiente del mes
          </p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-2 ${
              summary.netMonthlyBalance >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {summary.netMonthlyBalance >= 0 ? '+' : ''}
            {formatMoney(summary.netMonthlyBalance, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Diferencia tras repartos y Bizums
          </p>
        </div>
      </div>

      {/* Separable Columns Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mr-2">
          <Columns className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          Columnas visibles (también en PDF):
        </span>
        {ALL_COLUMNS.map((col) => {
          const active = visibleColumns.includes(col);
          return (
            <label
              key={col}
              className="inline-flex items-center gap-1.5 text-xs cursor-pointer text-slate-700 dark:text-slate-300 select-none"
            >
              <input
                type="checkbox"
                checked={active}
                onChange={() => toggleColumn(col)}
                className="w-3.5 h-3.5 accent-teal-700 rounded"
              />
              {MONTHLY_COLUMN_LABELS[col]}
            </label>
          );
        })}
      </div>

      {/* Table with dynamic separable columns */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              {visibleColumns.map((col) => (
                <th
                  key={col}
                  className={`py-3.5 px-4 whitespace-nowrap ${
                    col === 'totalTicket' || col === 'myShare' || col === 'netImpact'
                      ? 'text-right'
                      : ''
                  }`}
                >
                  {MONTHLY_COLUMN_LABELS[col]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {summary.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length}
                  className="py-10 text-center text-slate-500 dark:text-slate-400"
                >
                  No hay gastos registrados en {selectedMonth}.
                </td>
              </tr>
            ) : (
              summary.rows.map((row) => (
                <tr
                  key={row.expenseId}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  {visibleColumns.map((col) => {
                    switch (col) {
                      case 'date':
                        return (
                          <td key={col} className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.date}
                          </td>
                        );
                      case 'title':
                        return (
                          <td key={col} className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {row.title}
                          </td>
                        );
                      case 'category':
                        return (
                          <td key={col} className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {CATEGORIES[row.category]?.shortLabel ?? row.category}
                          </td>
                        );
                      case 'group':
                        return (
                          <td key={col} className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.groupName}
                          </td>
                        );
                      case 'paidBy':
                        return (
                          <td key={col} className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.paidByName}
                          </td>
                        );
                      case 'totalTicket':
                        return (
                          <td key={col} className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {formatMoney(row.totalTicket, currency)}
                          </td>
                        );
                      case 'myShare':
                        return (
                          <td key={col} className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                            {formatMoney(row.myShare, currency)}
                          </td>
                        );
                      case 'netImpact':
                        return (
                          <td
                            key={col}
                            className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                              row.netImpact >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {row.netImpact >= 0 ? '+' : ''}
                            {formatMoney(row.netImpact, currency)}
                          </td>
                        );
                    }
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
