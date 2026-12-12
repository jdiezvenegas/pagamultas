import type { CurrencyCode } from '../types/finance';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  rateToEur: number; // 1 unit in EUR
  decimals: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', rateToEur: 1, decimals: 2 },
  USD: { code: 'USD', symbol: '$', name: 'Dólar estadounidense', rateToEur: 0.92, decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'Libra esterlina', rateToEur: 1.17, decimals: 2 },
  CHF: { code: 'CHF', symbol: 'CHF', name: 'Franco suizo', rateToEur: 1.05, decimals: 2 },
  MXN: { code: 'MXN', symbol: 'MX$', name: 'Peso mexicano', rateToEur: 0.046, decimals: 2 },
  COP: { code: 'COP', symbol: 'COL$', name: 'Peso colombiano', rateToEur: 0.00021, decimals: 0 },
  ARS: { code: 'ARS', symbol: 'AR$', name: 'Peso argentino', rateToEur: 0.0009, decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Yen japonés', rateToEur: 0.0061, decimals: 0 },
};

export const CURRENCY_LIST: CurrencyMeta[] = Object.values(CURRENCIES);

export function roundAmount(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode
): number {
  if (from === to) return roundAmount(amount, CURRENCIES[to].decimals);
  const eurAmount = amount * CURRENCIES[from].rateToEur;
  const targetAmount = eurAmount / CURRENCIES[to].rateToEur;
  return roundAmount(targetAmount, CURRENCIES[to].decimals);
}

export function formatMoney(amount: number, currency: CurrencyCode = 'EUR'): string {
  const meta = CURRENCIES[currency] ?? CURRENCIES.EUR;
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: meta.code,
      minimumFractionDigits: meta.decimals,
      maximumFractionDigits: meta.decimals,
    }).format(amount);
  } catch {
    return `${amount.toFixed(meta.decimals)} ${meta.symbol}`;
  }
}
