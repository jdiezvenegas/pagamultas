import test from 'node:test';
import assert from 'node:assert/strict';
import { ActiveEventRegistry, ActiveSessionStore } from './sessions.ts';

test('ActiveSessionStore creates, verifies, touches, and revokes active sessions in memory', () => {
  const store = new ActiveSessionStore({
    signingSecret: 'test-session-secret',
    ttlMs: 60_000,
  });

  const t0 = 1_000_000;
  const created = store.createSession('Miguel', t0);
  assert.equal(store.getActiveCount(t0), 1);
  assert.equal(created.session.displayName, 'Miguel');

  const verified = store.verifyAndTouchSession(created.token, t0 + 10_000);
  assert.ok(verified);
  assert.equal(verified.id, created.session.id);

  // Tampered token must fail
  assert.equal(store.verifyAndTouchSession(`${created.token}aa`, t0 + 10_000), null);

  // Revoke removes active session
  assert.equal(store.revokeSession(created.token), true);
  assert.equal(store.getActiveCount(t0 + 10_000), 0);
  assert.equal(store.verifyAndTouchSession(created.token, t0 + 10_000), null);
});

test('ActiveSessionStore automatically prunes expired sessions', () => {
  const store = new ActiveSessionStore({
    signingSecret: 'test-session-secret',
    ttlMs: 5_000,
  });

  const t0 = 2_000_000;
  const { token } = store.createSession('Usuario', t0);
  assert.equal(store.getActiveCount(t0 + 4_999), 1);
  assert.equal(store.getActiveCount(t0 + 5_000), 0);
  assert.equal(store.verifyAndTouchSession(token, t0 + 5_000), null);
});

test('ActiveEventRegistry registers attendees with phone, deduplicates, and expires with TTL', () => {
  const registry = new ActiveEventRegistry(10_000);
  const t0 = 3_000_000;

  const r1 = registry.registerAttendee('evt-cena-1', { name: 'Lucía', phone: '611222333' }, t0);
  assert.equal(r1.attendees.length, 1);
  assert.equal(r1.attendee.phone, '611222333');

  // Re-registering with same phone updates name cleanly without duplicating
  const r2 = registry.registerAttendee('evt-cena-1', { name: 'Lucía G.', phone: '611 222 333' }, t0 + 1_000);
  assert.equal(r2.attendees.length, 1);
  assert.equal(r2.attendees[0].name, 'Lucía G.');

  assert.equal(registry.getAttendees('evt-cena-1', t0 + 5_000).length, 1);
  assert.equal(registry.getAttendees('evt-cena-1', t0 + 12_000).length, 0);
});

