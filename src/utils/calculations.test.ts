import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppState } from '../types/finance';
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
import {
  computeRetentionCutoffDate,
  countExpiredLocalRecords,
  pruneExpiredLocalState,
} from './retention';
import { parseChatCommand } from './smartChatParser';
import {
  decodeAttendeeCheckinToken,
  decodePaymentToken,
  decodeQrJoinToken,
  encodeAttendeeCheckinUrl,
  encodePaymentLink,
  encodeQrJoinUrl,
} from './shareLinks';
import {
  DEFAULT_PUBLIC_SERVER_URL,
  getDefaultPublicServerUrl,
  normalizePublicServerUrl,
  resolveShareOrigin,
} from './serverUrl';

function createTestFixtureState(): AppState {
  return {
    activeGroupId: 'grp-1',
    activeViewerByGroup: { 'grp-1': 'm-1' },
    settings: {
      theme: 'light',
      defaultCurrency: 'EUR',
      currentUserName: 'Usuario',
      currentUserPhone: '600000001',
      onboardingCompleted: true,
      retentionMonths: 2,
      publicServerUrl: '',
      groupByFamily: false,
      lock: { enabled: false, method: 'none' },
      visibleMonthlyColumns: [
        'date',
        'title',
        'category',
        'group',
        'paidBy',
        'totalTicket',
        'myShare',
        'netImpact',
      ],
    },
    groups: [
      {
        id: 'grp-1',
        name: 'Cena Grupo',
        type: 'friends',
        currency: 'EUR',
        createdAt: '2026-12-01T10:00:00Z',
        members: [
          { id: 'm-1', name: 'Miguel', phone: '600000001', isCurrentUser: true },
          { id: 'm-2', name: 'Lucía', phone: '600000002', familyId: 'fam-1' },
          { id: 'm-3', name: 'Pedro', phone: '600000003', familyId: 'fam-1' },
          { id: 'm-4', name: 'Elena', phone: '600000004' },
          { id: 'm-5', name: 'Marta', phone: '600000005' },
        ],
        families: [
          {
            id: 'fam-1',
            name: 'Pareja Lucía y Pedro',
            memberIds: ['m-2', 'm-3'],
          },
        ],
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        groupId: 'grp-1',
        title: 'Cena',
        amount: 100,
        currency: 'EUR',
        amountInGroupCurrency: 100,
        category: 'bares',
        date: '2026-12-10',
        paidById: 'm-1',
        splitMode: 'equal',
        participantIds: ['m-1', 'm-2', 'm-3', 'm-4'],
        shares: { 'm-1': 25, 'm-2': 25, 'm-3': 25, 'm-4': 25 },
        createdAt: '2026-12-10T22:00:00Z',
      },
      {
        id: 'exp-2',
        groupId: 'grp-1',
        title: 'Taxi',
        amount: 18,
        currency: 'EUR',
        amountInGroupCurrency: 18,
        category: 'transporte',
        date: '2026-12-11',
        paidById: 'm-1',
        splitMode: 'for_other',
        participantIds: ['m-4'],
        shares: { 'm-4': 18 },
        createdAt: '2026-12-11T23:00:00Z',
      },
      {
        id: 'exp-3',
        groupId: 'grp-1',
        title: 'Regalo sorpresa',
        amount: 60,
        currency: 'EUR',
        amountInGroupCurrency: 60,
        category: 'regalos',
        date: '2026-12-12',
        paidById: 'm-3',
        splitMode: 'equal',
        participantIds: ['m-1', 'm-2', 'm-3'],
        shares: { 'm-1': 20, 'm-2': 20, 'm-3': 20 },
        isGift: true,
        giftForId: 'm-5',
        createdAt: '2026-12-12T10:00:00Z',
      },
    ],
    settlements: [
      {
        id: 'stl-1',
        groupId: 'grp-1',
        fromId: 'm-4',
        toId: 'm-1',
        amount: 20,
        currency: 'EUR',
        method: 'bizum',
        date: '2026-12-11',
        createdAt: '2026-12-11T12:00:00Z',
      },
    ],
  };
}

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
  const fixture = createTestFixtureState();
  const group = fixture.groups[0];
  const memberBalances = calculateMemberBalances(group, fixture.expenses, fixture.settlements);
  const { units } = calculateFamilyBalances(group, memberBalances);
  const couple = units.find((u) => u.familyId === 'fam-1');
  assert.ok(couple);
  assert.deepEqual(couple.memberIds, ['m-2', 'm-3']);
});

test('gift mode hides gift expense from the recipient', () => {
  const fixture = createTestFixtureState();
  const giftExp = fixture.expenses.find((e) => e.isGift);
  assert.ok(giftExp);
  assert.equal(isExpenseVisibleToViewer(giftExp, 'm-5'), false);
  assert.equal(isExpenseVisibleToViewer(giftExp, 'm-1'), true);
});

test('monthly summary counts 100 EUR split by 4 as 25 EUR real spend', () => {
  const fixture = createTestFixtureState();
  const summary = computeMonthlySummary(
    [fixture.groups[0]],
    [fixture.expenses[0]],
    [],
    '2026-12',
    'EUR'
  );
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
  const fixture = createTestFixtureState();
  const group = fixture.groups[0];
  const current = group.members[0];

  const expIntent = parseChatCommand('Pagué 48€ en bares con Lucía y Elena', group, current);
  assert.equal(expIntent.kind, 'add_expense');
  if (expIntent.kind === 'add_expense') {
    assert.equal(expIntent.amount, 48);
    assert.equal(expIntent.category, 'bares');
    assert.ok(expIntent.participantIds.includes('m-2'));
    assert.ok(expIntent.participantIds.includes('m-4'));
  }

  const bizumIntent = parseChatCommand('Bizum recibido de Pedro 15€', group, current);
  assert.equal(bizumIntent.kind, 'add_settlement');
  if (bizumIntent.kind === 'add_settlement') {
    assert.equal(bizumIntent.fromId, 'm-3');
    assert.equal(bizumIntent.toId, 'm-1');
    assert.equal(bizumIntent.amount, 15);
    assert.equal(bizumIntent.method, 'bizum');
  }
});

test('QR session and WhatsApp payment links round-trip encode/decode cleanly', () => {
  const qrUrl = encodeQrJoinUrl(
    {
      id: 'qr-1',
      title: 'Ronda Bar',
      groupId: 'grp-1',
      hostId: 'm-1',
      amount: 60,
      currency: 'EUR',
      category: 'bares',
      participantIds: ['m-1', 'm-2'],
      createdAt: '2026-12-12T10:00:00Z',
    },
    'https://example.com'
  );
  const decodedQr = decodeQrJoinToken(qrUrl);
  assert.ok(decodedQr);
  assert.equal(decodedQr.amount, 60);

  const payUrl = encodePaymentLink(
    {
      groupId: 'grp-1',
      groupName: 'Cena Grupo',
      fromId: 'm-4',
      fromName: 'Elena',
      toId: 'm-1',
      toName: 'Miguel',
      toPhone: '600000001',
      amount: 23,
      currency: 'EUR',
    },
    'https://example.com'
  );
  const token = new URL(payUrl).searchParams.get('pay') ?? '';
  const decodedPay = decodePaymentToken(token);
  assert.ok(decodedPay);
  assert.equal(decodedPay.amount, 23);
  assert.equal(decodedPay.fromName, 'Elena');
});

test('getDirectPairwiseNet reflects expenses and settlements', () => {
  const fixture = createTestFixtureState();
  const group = fixture.groups[0];
  // Elena owes Miguel 25 (exp-1) + 18 (exp-2) - 20 (stl-1) = 23
  const net = getDirectPairwiseNet('m-1', 'm-4', group, fixture.expenses, fixture.settlements);
  assert.equal(net, 23);
});

test('local retention computes cutoff date and prunes old expenses and settlements', () => {
  const ref = new Date('2026-12-12T12:00:00Z');
  assert.equal(computeRetentionCutoffDate(ref, 2), '2026-10-12');
  assert.equal(computeRetentionCutoffDate(ref, 6), '2026-06-12');

  const fixture = createTestFixtureState();
  fixture.expenses.push({
    ...fixture.expenses[0],
    id: 'exp-old',
    date: '2026-09-15',
  });
  fixture.settlements.push({
    ...fixture.settlements[0],
    id: 'stl-old',
    date: '2026-10-11',
  });

  const summary = countExpiredLocalRecords(fixture, 2, ref);
  assert.equal(summary.expiredExpenses, 1);
  assert.equal(summary.expiredSettlements, 1);
  assert.equal(summary.totalExpired, 2);

  const pruned = pruneExpiredLocalState(fixture, 2, ref);
  assert.equal(pruned.totalDeleted, 2);
  assert.equal(pruned.prunedState.expenses.some((e) => e.id === 'exp-old'), false);
  assert.equal(pruned.prunedState.settlements.some((s) => s.id === 'stl-old'), false);
  assert.equal(pruned.prunedState.expenses.length, 3);
});

test('public server URL defaults to https://cuentas.aescote.es and normalizer rejects unsafe schemes', () => {
  assert.equal(DEFAULT_PUBLIC_SERVER_URL, 'https://cuentas.aescote.es');
  assert.equal(getDefaultPublicServerUrl(), 'https://cuentas.aescote.es');
  assert.equal(resolveShareOrigin(''), 'https://cuentas.aescote.es');
  assert.equal(normalizePublicServerUrl('https://cuentas.ejemplo.com/ruta'), 'https://cuentas.ejemplo.com');
  assert.equal(normalizePublicServerUrl('https://mi-casa.duckdns.org:8443/'), 'https://mi-casa.duckdns.org:8443');
  assert.equal(normalizePublicServerUrl('javascript:alert(1)'), '');
  assert.equal(normalizePublicServerUrl('data:text/html,hi'), '');
  assert.equal(resolveShareOrigin('https://mi-casa.duckdns.org:8443/'), 'https://mi-casa.duckdns.org:8443');
});

test('attendee QR check-in round-trips name and phone cleanly', () => {
  const url = encodeAttendeeCheckinUrl(
    { eventId: 'evt-bar-1', name: 'Carlos', phone: '655443322' },
    'https://cuentas.aescote.es'
  );
  assert.ok(url.startsWith('https://cuentas.aescote.es/?checkin='));
  const decoded = decodeAttendeeCheckinToken(url);
  assert.ok(decoded);
  assert.equal(decoded.eventId, 'evt-bar-1');
  assert.equal(decoded.name, 'Carlos');
  assert.equal(decoded.phone, '655443322');
});


