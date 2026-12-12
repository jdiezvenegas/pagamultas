import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExpenseShares,
  calculateFamilyBalances,
  calculateMemberBalances,
  computeMonthlySummary,
  getDirectPairwiseNet,
  isExpenseVisibleToViewer,
  simplifyDebts,
} from './calculations';
import { extractTotalFromReceiptText } from './receiptOcr';
import { parseChatCommand } from './smartChatParser';
import { decodePaymentToken, decodeQrJoinToken, encodePaymentLink, encodeQrJoinUrl } from './shareLinks';
import { createSeedState } from '../data/seedData';

test('equal split handles indivisible cents accurately', () => {
  const shares = calculateExpenseShares({
    totalAmount: 100,
    splitMode: 'equal',
    participantIds: ['a', 'b', 'c'],
    paidById: 'a',
  });
  const sum = Object.values(shares).reduce((acc, v) => acc + v, 0);
  assert.equal(Math.round(sum * 100), 10000);
  assert.equal(shares.a, 33.34);
  assert.equal(shares.b, 33.33);
  assert.equal(shares.c, 33.33);
});

test('fixed_plus_equal split assigns fixed contribution and divides rest equally', () => {
  const shares = calculateExpenseShares({
    totalAmount: 100,
    splitMode: 'fixed_plus_equal',
    participantIds: ['a', 'b', 'c'],
    paidById: 'a',
    fixedAmounts: { a: 40 },
  });
  assert.equal(shares.a, 40);
  assert.equal(shares.b, 30);
  assert.equal(shares.c, 30);
});

test('for_other split excludes payer from owing anything', () => {
  const shares = calculateExpenseShares({
    totalAmount: 36,
    splitMode: 'for_other',
    participantIds: ['payer', 'friend1', 'friend2'],
    paidById: 'payer',
  });
  assert.equal(shares.payer, undefined);
  assert.equal(shares.friend1, 18);
  assert.equal(shares.friend2, 18);
});

test('simplifyDebts minimizes transactions and preserves zero-sum invariant', () => {
  const simplified = simplifyDebts([
    { id: 'a', net: 50 },
    { id: 'b', net: -20 },
    { id: 'c', net: -30 },
  ]);
  assert.equal(simplified.length, 2);
  const totalTransferred = simplified.reduce((acc, s) => acc + s.amount, 0);
  assert.equal(totalTransferred, 50);
});

test('family balances combine couple members into single unit', () => {
  const seed = createSeedState();
  const bares = seed.groups[0];
  const memberBalances = calculateMemberBalances(bares, seed.expenses, seed.settlements);
  const { units } = calculateFamilyBalances(bares, memberBalances);
  const couple = units.find((u) => u.familyId === 'fam-lm');
  assert.ok(couple);
  assert.deepEqual(couple.memberIds, ['m-laura', 'm-marcos']);
});

test('gift mode hides gift expense from the recipient', () => {
  const seed = createSeedState();
  const giftExp = seed.expenses.find((e) => e.isGift);
  assert.ok(giftExp);
  assert.equal(isExpenseVisibleToViewer(giftExp, 'm-sofia'), false);
  assert.equal(isExpenseVisibleToViewer(giftExp, 'm-carlos'), true);
});

test('monthly summary counts 100 EUR split by 4 as 25 EUR real spend', () => {
  const seed = createSeedState();
  const baresOnly = [seed.groups[0]];
  const cenaOnly = [seed.expenses[0]]; // 100 EUR paid by Carlos, 4 participants => 25 EUR share
  const summary = computeMonthlySummary(baresOnly, cenaOnly, [], '2026-12', 'EUR');
  assert.equal(summary.totalPaidOutOfPocket, 100);
  assert.equal(summary.totalRealShare, 25);
  assert.equal(summary.rows[0].myShare, 25);
  assert.equal(summary.rows[0].totalTicket, 100);
});

test('receipt OCR text extractor finds TOTAL line over subtotal/base', () => {
  const sample = `
    BAR LA ESQUINA SL
    NIF B12345678
    BASE IMPONIBLE 38,02
    IVA 10% 3,80
    TOTAL A PAGAR 41,82 €
  `;
  const parsed = extractTotalFromReceiptText(sample);
  assert.equal(parsed.total, 41.82);
});

test('smartChatParser parses Spanish expense and Bizum confirmation without AI', () => {
  const seed = createSeedState();
  const bares = seed.groups[0];
  const carlos = bares.members[0];

  const expIntent = parseChatCommand('Pagué 48€ en bares con Laura y Ana', bares, carlos);
  assert.equal(expIntent.kind, 'add_expense');
  if (expIntent.kind === 'add_expense') {
    assert.equal(expIntent.amount, 48);
    assert.equal(expIntent.category, 'bares');
    assert.ok(expIntent.participantIds.includes('m-laura'));
    assert.ok(expIntent.participantIds.includes('m-ana'));
  }

  const bizumIntent = parseChatCommand('Bizum recibido de Marcos 15€', bares, carlos);
  assert.equal(bizumIntent.kind, 'add_settlement');
  if (bizumIntent.kind === 'add_settlement') {
    assert.equal(bizumIntent.fromId, 'm-marcos');
    assert.equal(bizumIntent.toId, 'm-carlos');
    assert.equal(bizumIntent.amount, 15);
    assert.equal(bizumIntent.method, 'bizum');
  }
});

test('QR session and WhatsApp payment links round-trip encode/decode cleanly', () => {
  const qrUrl = encodeQrJoinUrl({
    id: 'qr-1',
    title: 'Ronda Bar',
    groupId: 'grp-bares',
    hostId: 'm-carlos',
    amount: 60,
    currency: 'EUR',
    category: 'bares',
    participantIds: ['m-carlos', 'm-laura'],
    createdAt: '2026-12-12T10:00:00Z',
  }, 'https://example.com');
  const decodedQr = decodeQrJoinToken(qrUrl);
  assert.ok(decodedQr);
  assert.equal(decodedQr.amount, 60);

  const payUrl = encodePaymentLink({
    groupId: 'grp-bares',
    groupName: 'Cenas y Bares',
    fromId: 'm-ana',
    fromName: 'Ana',
    toId: 'm-carlos',
    toName: 'Carlos',
    toPhone: '612345678',
    amount: 23,
    currency: 'EUR',
  }, 'https://example.com');
  const token = new URL(payUrl).searchParams.get('pay') ?? '';
  const decodedPay = decodePaymentToken(token);
  assert.ok(decodedPay);
  assert.equal(decodedPay.amount, 23);
  assert.equal(decodedPay.fromName, 'Ana');
});

test('getDirectPairwiseNet reflects expenses and settlements', () => {
  const seed = createSeedState();
  const bares = seed.groups[0];
  // In seed: Ana owes Carlos 25 (exp-1) + 18 (exp-3) - 20 (stl-1) = 23
  const net = getDirectPairwiseNet('m-carlos', 'm-ana', bares, seed.expenses, seed.settlements);
  assert.equal(net, 23);
});
