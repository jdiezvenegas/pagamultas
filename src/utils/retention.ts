import type { AppState } from '../types/finance';

export interface RetentionSummary {
  cutoffDate: string;
  expiredExpenses: number;
  expiredSettlements: number;
  totalExpired: number;
}

export interface PruneLocalResult {
  prunedState: AppState;
  deletedExpenses: number;
  deletedSettlements: number;
  totalDeleted: number;
  cutoffDate: string;
}

/**
 * Computes the YYYY-MM-DD cutoff date `retentionMonths` calendar months before `referenceDate`.
 * Records with date < cutoffDate are older than the configured local retention window.
 */
export function computeRetentionCutoffDate(
  referenceDate: Date = new Date(),
  retentionMonths = 2
): string {
  const safeMonths = Math.max(1, Math.min(60, Math.floor(retentionMonths || 2)));
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const day = referenceDate.getUTCDate();

  const targetMonthIndex = month - safeMonths;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const mm = String(normalizedMonth + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

function extractRecordDate(dateStr?: string, createdAt?: string): string {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  if (typeof createdAt === 'string' && createdAt.length >= 10) {
    const candidate = createdAt.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
      return candidate;
    }
  }
  return new Date().toISOString().slice(0, 10);
}

export function countExpiredLocalRecords(
  state: AppState,
  retentionMonths: number,
  referenceDate: Date = new Date()
): RetentionSummary {
  const cutoffDate = computeRetentionCutoffDate(referenceDate, retentionMonths);
  let expiredExpenses = 0;
  let expiredSettlements = 0;

  for (const exp of state.expenses) {
    if (extractRecordDate(exp.date, exp.createdAt) < cutoffDate) {
      expiredExpenses += 1;
    }
  }
  for (const st of state.settlements) {
    if (extractRecordDate(st.date, st.createdAt) < cutoffDate) {
      expiredSettlements += 1;
    }
  }

  return {
    cutoffDate,
    expiredExpenses,
    expiredSettlements,
    totalExpired: expiredExpenses + expiredSettlements,
  };
}

export function pruneExpiredLocalState(
  state: AppState,
  retentionMonths: number,
  referenceDate: Date = new Date()
): PruneLocalResult {
  const cutoffDate = computeRetentionCutoffDate(referenceDate, retentionMonths);
  const keptExpenses = state.expenses.filter(
    (exp) => extractRecordDate(exp.date, exp.createdAt) >= cutoffDate
  );
  const keptSettlements = state.settlements.filter(
    (st) => extractRecordDate(st.date, st.createdAt) >= cutoffDate
  );

  const deletedExpenses = state.expenses.length - keptExpenses.length;
  const deletedSettlements = state.settlements.length - keptSettlements.length;

  return {
    prunedState: {
      ...state,
      expenses: keptExpenses,
      settlements: keptSettlements,
    },
    deletedExpenses,
    deletedSettlements,
    totalDeleted: deletedExpenses + deletedSettlements,
    cutoffDate,
  };
}
