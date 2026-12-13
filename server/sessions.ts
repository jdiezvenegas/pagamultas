import crypto from 'node:crypto';

export interface ActiveSession {
  id: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

interface InternalSessionRecord extends ActiveSession {
  expiresAtMs: number;
}

export class ActiveSessionStore {
  private readonly sessions = new Map<string, InternalSessionRecord>();
  private readonly signingSecret: string;
  private readonly ttlMs: number;

  constructor(options?: { signingSecret?: string; ttlMs?: number }) {
    this.signingSecret =
      (options?.signingSecret || '').trim() || crypto.randomBytes(32).toString('hex');
    this.ttlMs = Math.max(1000, options?.ttlMs ?? 24 * 60 * 60 * 1000);
  }

  public createSession(
    displayName = 'Dispositivo local',
    nowMs: number = Date.now()
  ): { token: string; session: ActiveSession } {
    this.pruneExpired(nowMs);
    const id = crypto.randomBytes(16).toString('hex');
    const cleanName = displayName.trim().slice(0, 60) || 'Dispositivo local';
    const createdIso = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + this.ttlMs;
    const expiresIso = new Date(expiresAtMs).toISOString();

    const record: InternalSessionRecord = {
      id,
      displayName: cleanName,
      createdAt: createdIso,
      lastSeenAt: createdIso,
      expiresAt: expiresIso,
      expiresAtMs,
    };

    this.sessions.set(id, record);
    return {
      token: this.signSessionId(id),
      session: this.toPublicSession(record),
    };
  }

  public verifyAndTouchSession(
    token: string,
    nowMs: number = Date.now()
  ): ActiveSession | null {
    this.pruneExpired(nowMs);
    const id = this.verifyTokenSignature(token);
    if (!id) return null;

    const existing = this.sessions.get(id);
    if (!existing || existing.expiresAtMs <= nowMs) {
      if (existing) this.sessions.delete(id);
      return null;
    }

    existing.lastSeenAt = new Date(nowMs).toISOString();
    existing.expiresAtMs = nowMs + this.ttlMs;
    existing.expiresAt = new Date(existing.expiresAtMs).toISOString();
    return this.toPublicSession(existing);
  }

  public revokeSession(token: string): boolean {
    const id = this.verifyTokenSignature(token);
    if (!id) return false;
    return this.sessions.delete(id);
  }

  public getActiveCount(nowMs: number = Date.now()): number {
    this.pruneExpired(nowMs);
    return this.sessions.size;
  }

  public pruneExpired(nowMs: number = Date.now()): number {
    let removed = 0;
    for (const [id, rec] of this.sessions.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  private signSessionId(id: string): string {
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(id)
      .digest('hex');
    return `${id}.${sig}`;
  }

  private verifyTokenSignature(token: string): string | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [id, providedSig] = parts;
    if (!id || !providedSig || !/^[a-f0-9]+$/i.test(id) || !/^[a-f0-9]+$/i.test(providedSig)) {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(id)
      .digest('hex');

    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length === 0 || a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
    return id;
  }

  private toPublicSession(rec: InternalSessionRecord): ActiveSession {
    return {
      id: rec.id,
      displayName: rec.displayName,
      createdAt: rec.createdAt,
      lastSeenAt: rec.lastSeenAt,
      expiresAt: rec.expiresAt,
    };
  }
}

export interface RegisteredEventAttendee {
  id: string;
  name: string;
  phone?: string;
  registeredAt: string;
}

interface InternalEventBucket {
  expiresAtMs: number;
  attendees: RegisteredEventAttendee[];
}

export class ActiveEventRegistry {
  private readonly events = new Map<string, InternalEventBucket>();
  private readonly ttlMs: number;

  constructor(ttlMs: number = 24 * 60 * 60 * 1000) {
    this.ttlMs = Math.max(1000, ttlMs);
  }

  public registerAttendee(
    eventId: string,
    input: { name: string; phone?: string },
    nowMs: number = Date.now()
  ): { attendee: RegisteredEventAttendee; attendees: RegisteredEventAttendee[] } {
    this.pruneExpired(nowMs);
    const cleanEventId = eventId.trim();
    const cleanName = input.name.trim().slice(0, 60);
    const cleanPhone = (input.phone ?? '').trim().slice(0, 30);

    let bucket = this.events.get(cleanEventId);
    if (!bucket || bucket.expiresAtMs <= nowMs) {
      bucket = {
        expiresAtMs: nowMs + this.ttlMs,
        attendees: [],
      };
      this.events.set(cleanEventId, bucket);
    } else {
      bucket.expiresAtMs = nowMs + this.ttlMs;
    }

    const existing = bucket.attendees.find((a) => {
      if (cleanPhone && a.phone) {
        return a.phone.replace(/\s+/g, '') === cleanPhone.replace(/\s+/g, '');
      }
      return a.name.toLowerCase() === cleanName.toLowerCase();
    });

    if (existing) {
      existing.name = cleanName || existing.name;
      if (cleanPhone) existing.phone = cleanPhone;
      return {
        attendee: existing,
        attendees: [...bucket.attendees],
      };
    }

    if (bucket.attendees.length >= 100) {
      return {
        attendee: bucket.attendees[bucket.attendees.length - 1],
        attendees: [...bucket.attendees],
      };
    }

    const attendee: RegisteredEventAttendee = {
      id: `att-${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      registeredAt: new Date(nowMs).toISOString(),
    };
    bucket.attendees.push(attendee);
    return {
      attendee,
      attendees: [...bucket.attendees],
    };
  }

  public getAttendees(
    eventId: string,
    nowMs: number = Date.now()
  ): RegisteredEventAttendee[] {
    this.pruneExpired(nowMs);
    const bucket = this.events.get(eventId.trim());
    if (!bucket || bucket.expiresAtMs <= nowMs) {
      return [];
    }
    return [...bucket.attendees];
  }

  public pruneExpired(nowMs: number = Date.now()): number {
    let removed = 0;
    for (const [id, bucket] of this.events.entries()) {
      if (bucket.expiresAtMs <= nowMs) {
        this.events.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}

