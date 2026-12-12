import type { CategoryId, Group, Member, SplitMode } from '../types/finance';
import { formatMoney } from './currency';

export interface ParsedExpenseIntent {
  kind: 'add_expense';
  title: string;
  amount: number;
  category: CategoryId;
  paidById: string;
  participantIds: string[];
  splitMode: SplitMode;
}

export interface ParsedSettlementIntent {
  kind: 'add_settlement';
  fromId: string;
  toId: string;
  amount: number;
  method: 'bizum' | 'transfer' | 'cash';
}

export interface ParsedQueryIntent {
  kind: 'query_balance';
  targetMemberId?: string;
}

export interface ParsedHelpIntent {
  kind: 'help';
}

export interface ParsedUnknownIntent {
  kind: 'unknown';
  originalText: string;
}

export type ChatIntent =
  | ParsedExpenseIntent
  | ParsedSettlementIntent
  | ParsedQueryIntent
  | ParsedHelpIntent
  | ParsedUnknownIntent;

const CATEGORY_KEYWORDS: Array<{ category: CategoryId; words: string[] }> = [
  { category: 'bares', words: ['bar', 'bares', 'caña', 'cañas', 'cerveza', 'copas', 'cena', 'comida', 'restaurante', 'tapas', 'desayuno', 'café', 'cafe'] },
  { category: 'supermercado', words: ['super', 'supermercado', 'compra', 'mercadona', 'carrefour', 'lidl', 'aldi', 'despensa'] },
  { category: 'transporte', words: ['taxi', 'uber', 'cabify', 'gasolina', 'peaje', 'metro', 'bus', 'tren', 'ave', 'vuelo', 'parking', 'transporte'] },
  { category: 'facturas', words: ['luz', 'agua', 'gas', 'internet', 'wifi', 'alquiler', 'factura', 'facturas', 'recibo'] },
  { category: 'multas', words: ['multa', 'multas', 'sancion', 'sanción', 'grua', 'grúa'] },
  { category: 'ocio', words: ['cine', 'concierto', 'entrada', 'entradas', 'viaje', 'hotel', 'ocio', 'fiesta'] },
  { category: 'regalos', words: ['regalo', 'regalos', 'cumple', 'cumpleaños', 'sorpresa'] },
  { category: 'salud', words: ['farmacia', 'medico', 'médico', 'salud'] },
  { category: 'compras', words: ['amazon', 'tienda', 'ropa', 'compras'] },
];

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function detectCategory(normalizedText: string): CategoryId {
  for (const entry of CATEGORY_KEYWORDS) {
    for (const word of entry.words) {
      const normWord = normalize(word);
      const regex = new RegExp(`\\b${normWord}\\b`, 'i');
      if (regex.test(normalizedText)) {
        return entry.category;
      }
    }
  }
  return 'otros';
}

function extractAmount(text: string): number | null {
  const match = text.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?|eur|\$|usd|£)?/i);
  if (!match) return null;
  const val = parseFloat(match[1].replace(',', '.'));
  return !Number.isNaN(val) && val > 0 ? val : null;
}

function findMentionedMembers(normalizedText: string, members: Member[]): Member[] {
  const found: Member[] = [];
  for (const m of members) {
    const firstWord = normalize(m.name.replace(/\(.*\)/g, '').trim()).split(/\s+/)[0];
    if (!firstWord || firstWord.length < 2) continue;
    const regex = new RegExp(`\\b${firstWord}\\b`, 'i');
    if (regex.test(normalizedText)) {
      found.push(m);
    }
  }
  return found;
}

/**
 * Rule-based deterministic Spanish command parser (no AI / no LLM).
 */
export function parseChatCommand(
  rawText: string,
  group: Group,
  currentUser: Member
): ChatIntent {
  const text = rawText.trim();
  const norm = normalize(text);

  if (!norm) {
    return { kind: 'help' };
  }

  if (/\b(ayuda|comandos|que puedes hacer|ejemplos)\b/.test(norm)) {
    return { kind: 'help' };
  }

  // 1. Balance query
  if (
    /\b(cuanto|saldo|deuda|debo|debe|resumen|balance)\b/.test(norm) &&
    !/\b(pague|pago|gasto|gaste|bizum recibido|confirmar|anadir|añadir)\b/.test(norm)
  ) {
    const mentioned = findMentionedMembers(norm, group.members).filter(
      (m) => m.id !== currentUser.id
    );
    return {
      kind: 'query_balance',
      targetMemberId: mentioned[0]?.id,
    };
  }

  const amount = extractAmount(text);

  // 2. Bizum / Settlement confirmation
  const isSettlementPhrase =
    /\b(bizum|me ha pagado|me pago|ya pago|recibido|confirmar pago|he pagado a|le hice un bizum|transferencia recibida)\b/.test(
      norm
    );

  if (isSettlementPhrase && amount !== null) {
    const mentioned = findMentionedMembers(norm, group.members).filter(
      (m) => m.id !== currentUser.id
    );
    const other = mentioned[0];
    if (other) {
      const isOutgoing =
        /\b(he hecho|le hice|envie|mande|pague a|he pagado a)\b/.test(norm);
      return {
        kind: 'add_settlement',
        fromId: isOutgoing ? currentUser.id : other.id,
        toId: isOutgoing ? other.id : currentUser.id,
        amount,
        method: /\btransferencia\b/.test(norm)
          ? 'transfer'
          : /\befectivo\b/.test(norm)
            ? 'cash'
            : 'bizum',
      };
    }
  }

  // 3. Expense creation
  if (amount !== null) {
    const category = detectCategory(norm);
    const mentioned = findMentionedMembers(norm, group.members);

    // Check "X pagó 30€ por Y"
    const payForOtherMatch = norm.match(/\bpor\s+([a-záéíóúñ]+)/i);
    let paidById = currentUser.id;
    let splitMode: SplitMode = 'equal';
    let participantIds: string[] = [];

    // Check if another member is stated as payer: "Laura pagó 40..."
    for (const m of mentioned) {
      const firstWord = normalize(m.name.replace(/\(.*\)/g, '').trim()).split(/\s+/)[0];
      if (new RegExp(`\\b${firstWord}\\s+(?:pago|ha pagado|puso)\\b`).test(norm)) {
        paidById = m.id;
        break;
      }
    }

    if (/\b(todos|entre todos|a escote|todo el grupo)\b/.test(norm)) {
      participantIds = group.members.map((m) => m.id);
    } else if (payForOtherMatch && mentioned.length > 0) {
      const beneficiaryWord = normalize(payForOtherMatch[1]);
      const beneficiary = group.members.find((m) =>
        normalize(m.name).startsWith(beneficiaryWord)
      );
      if (beneficiary && beneficiary.id !== paidById) {
        splitMode = 'for_other';
        participantIds = [beneficiary.id];
      }
    }

    if (participantIds.length === 0) {
      if (mentioned.length > 0) {
        participantIds = Array.from(new Set([paidById, ...mentioned.map((m) => m.id)]));
      } else {
        participantIds = group.members.map((m) => m.id);
      }
    }

    // Build clean concept title
    const categoryLabels: Record<CategoryId, string> = {
      bares: 'Bares y cena',
      supermercado: 'Supermercado',
      transporte: 'Transporte',
      facturas: 'Facturas',
      multas: 'Multa',
      ocio: 'Ocio',
      compras: 'Compras',
      regalos: 'Regalo',
      salud: 'Salud',
      otros: 'Gasto rápido',
    };

    const title = categoryLabels[category];

    return {
      kind: 'add_expense',
      title,
      amount,
      category,
      paidById,
      participantIds,
      splitMode,
    };
  }

  return { kind: 'unknown', originalText: text };
}

export function formatIntentFeedback(intent: ChatIntent, group: Group): string {
  if (intent.kind === 'add_expense') {
    const payer = group.members.find((m) => m.id === intent.paidById)?.name ?? 'Alguien';
    const peopleCount = intent.participantIds.length;
    return `Gasto añadido: "${intent.title}" de ${formatMoney(intent.amount, group.currency)}, pagado por ${payer} (${peopleCount} ${peopleCount === 1 ? 'persona' : 'personas'}).`;
  }
  if (intent.kind === 'add_settlement') {
    const from = group.members.find((m) => m.id === intent.fromId)?.name ?? 'Alguien';
    const to = group.members.find((m) => m.id === intent.toId)?.name ?? 'Alguien';
    return `Pago registrado (${intent.method.toUpperCase()}): ${from} → ${to} por ${formatMoney(intent.amount, group.currency)}.`;
  }
  return '';
}
