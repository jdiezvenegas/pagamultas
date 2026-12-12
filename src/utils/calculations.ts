import type {
  CurrencyCode,
  Expense,
  FamilyBalance,
  Group,
  Member,
  MemberBalance,
  Settlement,
  SimplifiedDebt,
  SplitMode,
} from '../types/finance';
import { convertCurrency, roundAmount } from './currency';

export interface CalculateSharesInput {
  totalAmount: number;
  splitMode: SplitMode;
  participantIds: string[];
  paidById: string;
  exactAmounts?: Record<string, number>;
  fixedAmounts?: Record<string, number>;
}

/**
 * Computes cent-exact shares so sum(shares) === roundAmount(totalAmount).
 */
export function calculateExpenseShares(input: CalculateSharesInput): Record<string, number> {
  const totalCents = Math.round(input.totalAmount * 100);
  const shares: Record<string, number> = {};

  if (totalCents <= 0 || input.participantIds.length === 0) {
    return shares;
  }

  const uniqueParticipants = Array.from(new Set(input.participantIds));

  if (input.splitMode === 'equal') {
    const n = uniqueParticipants.length;
    const base = Math.floor(totalCents / n);
    let remainder = totalCents - base * n;
    for (const id of uniqueParticipants) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      shares[id] = (base + extra) / 100;
    }
    return shares;
  }

  if (input.splitMode === 'for_other') {
    const beneficiaries = uniqueParticipants.filter((id) => id !== input.paidById);
    const targets = beneficiaries.length > 0 ? beneficiaries : uniqueParticipants;
    const n = targets.length;
    const base = Math.floor(totalCents / n);
    let remainder = totalCents - base * n;
    for (const id of targets) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      shares[id] = (base + extra) / 100;
    }
    return shares;
  }

  if (input.splitMode === 'exact') {
    const exact = input.exactAmounts ?? {};
    let assignedCents = 0;
    for (const id of uniqueParticipants) {
      const val = Math.max(0, exact[id] ?? 0);
      const cents = Math.round(val * 100);
      shares[id] = cents / 100;
      assignedCents += cents;
    }
    // If exact entries don't quite match total due to rounding, adjust last participant by +/-1 cent if within 2 cents
    const diff = totalCents - assignedCents;
    if (diff !== 0 && Math.abs(diff) <= 5 && uniqueParticipants.length > 0) {
      const lastId = uniqueParticipants[uniqueParticipants.length - 1];
      shares[lastId] = Math.max(0, roundAmount(shares[lastId] + diff / 100));
    }
    return shares;
  }

  // splitMode === 'fixed_plus_equal'
  // Some people contribute fixed amounts; the rest is split equally among remaining participants.
  const fixed = input.fixedAmounts ?? {};
  let fixedCentsTotal = 0;
  const fixedIds: string[] = [];
  const restIds: string[] = [];

  for (const id of uniqueParticipants) {
    const fVal = fixed[id];
    if (typeof fVal === 'number' && fVal > 0) {
      const fCents = Math.min(totalCents - fixedCentsTotal, Math.round(fVal * 100));
      shares[id] = fCents / 100;
      fixedCentsTotal += fCents;
      fixedIds.push(id);
    } else {
      restIds.push(id);
    }
  }

  const remainingCents = Math.max(0, totalCents - fixedCentsTotal);
  const splitTargets = restIds.length > 0 ? restIds : uniqueParticipants;

  if (remainingCents > 0 && splitTargets.length > 0) {
    const n = splitTargets.length;
    const base = Math.floor(remainingCents / n);
    let remainder = remainingCents - base * n;
    for (const id of splitTargets) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      shares[id] = roundAmount((shares[id] ?? 0) + (base + extra) / 100);
    }
  } else {
    for (const id of restIds) {
      shares[id] = shares[id] ?? 0;
    }
  }

  // Ensure all fixedIds exist in shares
  for (const id of fixedIds) {
    shares[id] = shares[id] ?? 0;
  }

  return shares;
}

/**
 * Gift Mode visibility check:
 * When an expense is marked as a gift for `giftForId`, that person does NOT see it.
 */
export function isExpenseVisibleToViewer(expense: Expense, viewerId?: string): boolean {
  if (!expense.isGift || !expense.giftForId || !viewerId) return true;
  return expense.giftForId !== viewerId;
}

export function calculateMemberBalances(
  group: Group,
  expenses: Expense[],
  settlements: Settlement[]
): MemberBalance[] {
  const map = new Map<string, MemberBalance>();
  for (const m of group.members) {
    map.set(m.id, {
      memberId: m.id,
      paid: 0,
      owed: 0,
      settlementsSent: 0,
      settlementsReceived: 0,
      net: 0,
    });
  }

  for (const exp of expenses) {
    if (exp.groupId !== group.id) continue;
    const payer = map.get(exp.paidById);
    const total = exp.amountInGroupCurrency;
    if (payer) {
      payer.paid = roundAmount(payer.paid + total);
    }
    for (const [memberId, share] of Object.entries(exp.shares)) {
      const entry = map.get(memberId);
      if (entry) {
        entry.owed = roundAmount(entry.owed + share);
      }
    }
  }

  for (const st of settlements) {
    if (st.groupId !== group.id) continue;
    const amountInGroup = convertCurrency(st.amount, st.currency, group.currency);
    const sender = map.get(st.fromId);
    const receiver = map.get(st.toId);
    if (sender) {
      sender.settlementsSent = roundAmount(sender.settlementsSent + amountInGroup);
    }
    if (receiver) {
      receiver.settlementsReceived = roundAmount(receiver.settlementsReceived + amountInGroup);
    }
  }

  const results: MemberBalance[] = [];
  for (const b of map.values()) {
    // Net positive means this person is owed money overall.
    // Net negative means this person owes money overall.
    b.net = roundAmount(b.paid - b.owed + b.settlementsSent - b.settlementsReceived);
    results.push(b);
  }
  return results;
}

/**
 * Greedy minimum-transaction debt simplifier.
 */
export function simplifyDebts(
  balances: Array<{ id: string; net: number }>
): SimplifiedDebt[] {
  const debtors: Array<{ id: string; amount: number }> = [];
  const creditors: Array<{ id: string; amount: number }> = [];

  for (const b of balances) {
    const cents = Math.round(b.net * 100);
    if (cents < -1) {
      debtors.push({ id: b.id, amount: -cents });
    } else if (cents > 1) {
      creditors.push({ id: b.id, amount: cents });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const simplified: SimplifiedDebt[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferCents = Math.min(debtor.amount, creditor.amount);

    if (transferCents > 0) {
      simplified.push({
        fromId: debtor.id,
        toId: creditor.id,
        amount: transferCents / 100,
      });
    }

    debtor.amount -= transferCents;
    creditor.amount -= transferCents;

    if (debtor.amount <= 1) i++;
    if (creditor.amount <= 1) j++;
  }

  return simplified;
}

/**
 * Combines member balances into family/couple units for family settlement view.
 */
export function calculateFamilyBalances(
  group: Group,
  memberBalances: MemberBalance[]
): {
  units: FamilyBalance[];
  simplifiedFamilyDebts: SimplifiedDebt[];
} {
  const balMap = new Map(memberBalances.map((b) => [b.memberId, b.net]));
  const assignedMembers = new Set<string>();
  const units: FamilyBalance[] = [];

  for (const fam of group.families) {
    let net = 0;
    for (const mId of fam.memberIds) {
      assignedMembers.add(mId);
      net = roundAmount(net + (balMap.get(mId) ?? 0));
    }
    units.push({
      familyId: fam.id,
      name: fam.name,
      memberIds: fam.memberIds,
      net,
    });
  }

  for (const m of group.members) {
    if (!assignedMembers.has(m.id)) {
      units.push({
        familyId: m.id,
        name: m.name,
        memberIds: [m.id],
        net: balMap.get(m.id) ?? 0,
      });
    }
  }

  const simplifiedFamilyDebts = simplifyDebts(
    units.map((u) => ({ id: u.familyId, net: u.net }))
  );

  return { units, simplifiedFamilyDebts };
}

/**
 * Computes direct (non-simplified) net balance between two specific people,
 * plus what appears in simplified debts.
 */
export function getDirectPairwiseNet(
  personAId: string,
  personBId: string,
  group: Group,
  expenses: Expense[],
  settlements: Settlement[]
): number {
  // Positive => personB owes personA; Negative => personA owes personB
  let netForA = 0;
  for (const exp of expenses) {
    if (exp.groupId !== group.id) continue;
    if (exp.paidById === personAId && exp.shares[personBId]) {
      netForA += exp.shares[personBId];
    } else if (exp.paidById === personBId && exp.shares[personAId]) {
      netForA -= exp.shares[personAId];
    }
  }

  for (const st of settlements) {
    if (st.groupId !== group.id) continue;
    const amt = convertCurrency(st.amount, st.currency, group.currency);
    if (st.fromId === personAId && st.toId === personBId) {
      netForA += amt; // A paid B, reducing what A owes B
    } else if (st.fromId === personBId && st.toId === personAId) {
      netForA -= amt; // B paid A, reducing what B owes A
    }
  }

  return roundAmount(netForA);
}

export interface MonthlyLedgerRow {
  expenseId: string;
  date: string;
  title: string;
  category: Expense['category'];
  groupId: string;
  groupName: string;
  paidByName: string;
  paidByMe: boolean;
  totalTicket: number;
  myShare: number;
  netImpact: number; // paidByMe ? totalTicket - myShare : -myShare
  currency: CurrencyCode;
}

export interface MonthlySummary {
  rows: MonthlyLedgerRow[];
  totalPaidOutOfPocket: number;
  totalRealShare: number;
  totalBizumsReceived: number;
  totalBizumsSent: number;
  netMonthlyBalance: number;
}

export function computeMonthlySummary(
  groups: Group[],
  expenses: Expense[],
  settlements: Settlement[],
  monthYYYYMM: string,
  targetCurrency: CurrencyCode,
  viewerByGroup?: Record<string, string>
): MonthlySummary {
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const rows: MonthlyLedgerRow[] = [];

  let totalPaidOutOfPocket = 0;
  let totalRealShare = 0;
  let totalBizumsReceived = 0;
  let totalBizumsSent = 0;

  for (const exp of expenses) {
    if (!exp.date.startsWith(monthYYYYMM)) continue;
    const group = groupMap.get(exp.groupId);
    if (!group) continue;

    const myMember = getCurrentUserMember(group, viewerByGroup);
    if (!myMember) continue;
    if (!isExpenseVisibleToViewer(exp, myMember.id)) continue;

    const totalInTarget = convertCurrency(
      exp.amountInGroupCurrency,
      group.currency,
      targetCurrency
    );
    const myShareInGroup = exp.shares[myMember.id] ?? 0;
    const myShareInTarget = convertCurrency(myShareInGroup, group.currency, targetCurrency);
    const paidByMe = exp.paidById === myMember.id;

    // Only include expenses where user paid or participated
    if (!paidByMe && myShareInTarget <= 0) continue;

    if (paidByMe) {
      totalPaidOutOfPocket = roundAmount(totalPaidOutOfPocket + totalInTarget);
    }
    totalRealShare = roundAmount(totalRealShare + myShareInTarget);

    const payerName =
      group.members.find((m) => m.id === exp.paidById)?.name ?? 'Desconocido';

    const netImpact = paidByMe
      ? roundAmount(totalInTarget - myShareInTarget)
      : roundAmount(-myShareInTarget);

    rows.push({
      expenseId: exp.id,
      date: exp.date,
      title: exp.title,
      category: exp.category,
      groupId: group.id,
      groupName: group.name,
      paidByName: payerName,
      paidByMe,
      totalTicket: totalInTarget,
      myShare: myShareInTarget,
      netImpact,
      currency: targetCurrency,
    });
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));

  for (const st of settlements) {
    if (!st.date.startsWith(monthYYYYMM)) continue;
    const group = groupMap.get(st.groupId);
    if (!group) continue;
    const myMember = getCurrentUserMember(group, viewerByGroup);
    if (!myMember) continue;
    const amt = convertCurrency(st.amount, st.currency, targetCurrency);
    if (st.toId === myMember.id) {
      totalBizumsReceived = roundAmount(totalBizumsReceived + amt);
    } else if (st.fromId === myMember.id) {
      totalBizumsSent = roundAmount(totalBizumsSent + amt);
    }
  }

  const netMonthlyBalance = roundAmount(
    totalPaidOutOfPocket - totalRealShare + totalBizumsSent - totalBizumsReceived
  );

  return {
    rows,
    totalPaidOutOfPocket,
    totalRealShare,
    totalBizumsReceived,
    totalBizumsSent,
    netMonthlyBalance,
  };
}

export function getCurrentUserMember(
  group: Group,
  viewerByGroup?: Record<string, string>
): Member | undefined {
  const viewerId = viewerByGroup?.[group.id];
  if (viewerId) {
    const found = group.members.find((m) => m.id === viewerId);
    if (found) return found;
  }
  return group.members.find((m) => m.isCurrentUser) ?? group.members[0];
}

export function buildWhatsAppMessage(params: {
  debtorName: string;
  creditorName: string;
  creditorPhone?: string;
  amount: number;
  currency: CurrencyCode;
  groupName: string;
  paymentLink: string;
}): { text: string; whatsappUrl: string } {
  const formatted = `${params.amount.toFixed(2)} ${params.currency}`;
  const bizumLine = params.creditorPhone
    ? `\nPuedes hacerme un Bizum al *${params.creditorPhone}*.`
    : '';
  const text =
    `Hola ${params.debtorName}, del grupo "${params.groupName}" te corresponde abonar *${formatted}* a ${params.creditorName}.${bizumLine}\n\n` +
    `Confirma tu pago fácilmente aquí:\n${params.paymentLink}`;

  const cleanPhone = (params.debtorName && params.creditorPhone) ? '' : '';
  void cleanPhone;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  return { text, whatsappUrl };
}

export function buildWhatsAppUrlForDebtor(params: {
  debtorPhone?: string;
  debtorName: string;
  creditorName: string;
  creditorPhone?: string;
  amount: number;
  currency: CurrencyCode;
  groupName: string;
  paymentLink: string;
}): { text: string; whatsappUrl: string } {
  const base = buildWhatsAppMessage(params);
  if (params.debtorPhone) {
    const digits = params.debtorPhone.replace(/[^0-9]/g, '');
    const intl = digits.length === 9 ? `34${digits}` : digits;
    if (intl.length >= 9) {
      return {
        text: base.text,
        whatsappUrl: `https://wa.me/${intl}?text=${encodeURIComponent(base.text)}`,
      };
    }
  }
  return base;
}
