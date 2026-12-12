import type { CurrencyCode, MonthlyColumnKey } from '../types/finance';
import type { MonthlySummary } from './calculations';
import { CATEGORIES } from './categories';
import { formatMoney } from './currency';

export const MONTHLY_COLUMN_LABELS: Record<MonthlyColumnKey, string> = {
  date: 'Fecha',
  title: 'Concepto',
  category: 'Categoría',
  group: 'Grupo',
  paidBy: 'Pagado por',
  totalTicket: 'Total ticket',
  myShare: 'Tu parte real',
  netImpact: 'Diferencia',
};

export interface GeneratedMonthlyPdf {
  blob: Blob;
  file: File;
  blobUrl: string;
  fileName: string;
  whatsappText: string;
  whatsappUrl: string;
}

export function buildMonthlyWhatsAppSummary(params: {
  monthLabel: string;
  summary: MonthlySummary;
  visibleColumns: MonthlyColumnKey[];
  currency: CurrencyCode;
  userName: string;
}): string {
  const { monthLabel, summary, visibleColumns, currency, userName } = params;
  const cols =
    visibleColumns.length > 0
      ? visibleColumns
      : (['date', 'title', 'totalTicket', 'myShare'] as MonthlyColumnKey[]);

  const lines: string[] = [
    `*CuotaClara — Saldo mensual (${monthLabel})*`,
    `Titular: ${userName || 'Usuario'} · Moneda: ${currency}`,
    '',
    `• Tu gasto real (tu parte): ${formatMoney(summary.totalRealShare, currency)}`,
    `• Total adelantado en caja: ${formatMoney(summary.totalPaidOutOfPocket, currency)}`,
    `• Bizums recibidos: +${formatMoney(summary.totalBizumsReceived, currency)}`,
    `• Balance pendiente: ${summary.netMonthlyBalance >= 0 ? '+' : ''}${formatMoney(summary.netMonthlyBalance, currency)}`,
  ];

  if (summary.rows.length > 0) {
    lines.push('', '*Detalle del mes:*');
    const maxRows = 25;
    for (const row of summary.rows.slice(0, maxRows)) {
      const parts: string[] = [];
      if (cols.includes('date')) parts.push(row.date);
      if (cols.includes('title')) parts.push(row.title);
      if (cols.includes('group')) parts.push(`[${row.groupName}]`);
      if (cols.includes('totalTicket')) parts.push(`Ticket ${formatMoney(row.totalTicket, currency)}`);
      if (cols.includes('myShare')) parts.push(`Tu parte ${formatMoney(row.myShare, currency)}`);
      if (cols.includes('netImpact')) {
        parts.push(
          `Dif ${row.netImpact >= 0 ? '+' : ''}${formatMoney(row.netImpact, currency)}`
        );
      }
      lines.push(`- ${parts.join(' · ')}`);
    }
    if (summary.rows.length > maxRows) {
      lines.push(`... y ${summary.rows.length - maxRows} movimientos más en el PDF.`);
    }
  } else {
    lines.push('', `Sin gastos registrados en ${monthLabel}.`);
  }

  return lines.join('\n');
}

export function buildMonthlyWhatsAppUrl(params: {
  monthLabel: string;
  summary: MonthlySummary;
  visibleColumns: MonthlyColumnKey[];
  currency: CurrencyCode;
  userName: string;
}): { text: string; whatsappUrl: string } {
  const text = buildMonthlyWhatsAppSummary(params);
  return {
    text,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
  };
}

export function canSharePdfFile(file?: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const probe =
      file ??
      new File(['%PDF-1.4'], 'cuotaclara-test.pdf', {
        type: 'application/pdf',
      });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blobUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function createMonthlyPdfArtifact(params: {
  monthLabel: string;
  summary: MonthlySummary;
  visibleColumns: MonthlyColumnKey[];
  currency: CurrencyCode;
  userName: string;
}): Promise<GeneratedMonthlyPdf> {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const { monthLabel, summary, visibleColumns, currency, userName } = params;

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`CuotaClara — Saldo mensual (${monthLabel})`, 40, 44);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Titular: ${userName}   ·   Moneda base: ${currency}`, 40, 64);

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  const kpis = [
    `Adelantado en caja: ${formatMoney(summary.totalPaidOutOfPocket, currency)}`,
    `Tu gasto real (tu parte): ${formatMoney(summary.totalRealShare, currency)}`,
    `Bizums recibidos: ${formatMoney(summary.totalBizumsReceived, currency)}`,
    `Bizums enviados: ${formatMoney(summary.totalBizumsSent, currency)}`,
  ];
  doc.text(kpis.join('    |    '), 40, 88);

  const cols =
    visibleColumns.length > 0
      ? visibleColumns
      : (['date', 'title', 'totalTicket', 'myShare'] as MonthlyColumnKey[]);
  const head = [cols.map((c) => MONTHLY_COLUMN_LABELS[c])];

  const body = summary.rows.map((row) =>
    cols.map((col) => {
      switch (col) {
        case 'date':
          return row.date;
        case 'title':
          return row.title;
        case 'category':
          return CATEGORIES[row.category]?.shortLabel ?? row.category;
        case 'group':
          return row.groupName;
        case 'paidBy':
          return row.paidByName;
        case 'totalTicket':
          return formatMoney(row.totalTicket, currency);
        case 'myShare':
          return formatMoney(row.myShare, currency);
        case 'netImpact':
          return `${row.netImpact >= 0 ? '+' : ''}${formatMoney(row.netImpact, currency)}`;
      }
    })
  );

  autoTable(doc, {
    startY: 108,
    head,
    body,
    styles: {
      fontSize: 9,
      cellPadding: 6,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const safeFile = monthLabel.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  const fileName = `cuotaclara-saldo-${safeFile}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  const wa = buildMonthlyWhatsAppUrl(params);

  return {
    blob,
    file,
    blobUrl,
    fileName,
    whatsappText: wa.text,
    whatsappUrl: wa.whatsappUrl,
  };
}

export async function exportMonthlyPdf(params: {
  monthLabel: string;
  summary: MonthlySummary;
  visibleColumns: MonthlyColumnKey[];
  currency: CurrencyCode;
  userName: string;
}): Promise<GeneratedMonthlyPdf> {
  const artifact = await createMonthlyPdfArtifact(params);
  triggerBlobDownload(artifact.blobUrl, artifact.fileName);
  return artifact;
}

export function exportMonthlyCsv(params: {
  monthLabel: string;
  summary: MonthlySummary;
  visibleColumns: MonthlyColumnKey[];
  currency: CurrencyCode;
}): void {
  const { monthLabel, summary, visibleColumns, currency } = params;
  const cols =
    visibleColumns.length > 0
      ? visibleColumns
      : (['date', 'title', 'totalTicket', 'myShare'] as MonthlyColumnKey[]);
  const header = cols.map((c) => `"${MONTHLY_COLUMN_LABELS[c]}"`).join(',');

  const lines = summary.rows.map((row) =>
    cols
      .map((col) => {
        let val = '';
        switch (col) {
          case 'date':
            val = row.date;
            break;
          case 'title':
            val = row.title;
            break;
          case 'category':
            val = CATEGORIES[row.category]?.shortLabel ?? row.category;
            break;
          case 'group':
            val = row.groupName;
            break;
          case 'paidBy':
            val = row.paidByName;
            break;
          case 'totalTicket':
            val = row.totalTicket.toFixed(2);
            break;
          case 'myShare':
            val = row.myShare.toFixed(2);
            break;
          case 'netImpact':
            val = row.netImpact.toFixed(2);
            break;
        }
        return `"${val.replace(/"/g, '""')}"`;
      })
      .join(',')
  );

  const csv = [header, ...lines].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  triggerBlobDownload(url, `cuotaclara-saldo-${monthLabel}-${currency}.csv`);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
