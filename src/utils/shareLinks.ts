import type { CurrencyCode, QuickQrSession } from '../types/finance';

export interface PaymentLinkPayload {
  groupId: string;
  groupName: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toPhone?: string;
  amount: number;
  currency: CurrencyCode;
}

function toBase64Url(jsonStr: string): string {
  const bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeQrJoinUrl(session: QuickQrSession, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://cuentas.aescote.es');
  const token = toBase64Url(JSON.stringify(session));
  return `${base}/?join=${token}`;
}

export function decodeQrJoinToken(rawInput: string): QuickQrSession | null {
  try {
    let token = rawInput.trim();
    if (token.includes('join=')) {
      const url = new URL(token);
      token = url.searchParams.get('join') ?? token;
    }
    const parsed = JSON.parse(fromBase64Url(token));
    if (parsed && parsed.id && parsed.groupId && Array.isArray(parsed.participantIds)) {
      return parsed as QuickQrSession;
    }
    return null;
  } catch {
    return null;
  }
}

export interface AttendeeCheckinPayload {
  eventId: string;
  name: string;
  phone?: string;
}

export function encodeAttendeeCheckinUrl(
  payload: AttendeeCheckinPayload,
  origin?: string
): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://cuentas.aescote.es');
  const token = toBase64Url(JSON.stringify(payload));
  return `${base}/?checkin=${token}`;
}

export function decodeAttendeeCheckinToken(rawInput: string): AttendeeCheckinPayload | null {
  try {
    let token = rawInput.trim();
    if (token.includes('checkin=')) {
      const url = new URL(token);
      token = url.searchParams.get('checkin') ?? token;
    }
    const parsed = JSON.parse(fromBase64Url(token));
    if (parsed && typeof parsed.eventId === 'string' && typeof parsed.name === 'string') {
      return {
        eventId: parsed.eventId,
        name: parsed.name.trim(),
        ...(typeof parsed.phone === 'string' && parsed.phone.trim()
          ? { phone: parsed.phone.trim() }
          : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function encodePaymentLink(payload: PaymentLinkPayload, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://cuentas.aescote.es');
  const token = toBase64Url(JSON.stringify(payload));
  return `${base}/?pay=${token}`;
}

export function decodePaymentToken(token: string): PaymentLinkPayload | null {
  try {
    const parsed = JSON.parse(fromBase64Url(token));
    if (parsed && parsed.groupId && parsed.fromId && parsed.toId && typeof parsed.amount === 'number') {
      return parsed as PaymentLinkPayload;
    }
    return null;
  } catch {
    return null;
  }
}

