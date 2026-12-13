import type { AppState, EventAttendee } from '../types/finance';
import {
  getDefaultPublicServerUrl,
  normalizePublicServerUrl,
  resolveApiBaseUrl,
} from '../utils/serverUrl';

export function createEmptyState(): AppState {
  return {
    activeGroupId: '',
    activeViewerByGroup: {},
    settings: {
      theme: 'dark',
      defaultCurrency: 'EUR',
      currentUserName: '',
      currentUserPhone: '',
      onboardingCompleted: false,
      retentionMonths: 2,
      publicServerUrl: getDefaultPublicServerUrl(),
      groupByFamily: false,
      lock: {
        enabled: false,
        method: 'none',
      },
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
    groups: [],
    expenses: [],
    settlements: [],
  };
}

const STORAGE_KEY = 'cuotaclara_state_v2';

export interface ServerHealthInfo {
  ok: boolean;
  storageMode: 'sessions-only';
  localDataOnly: boolean;
  activeSessions: number;
  requiresPasscode: boolean;
  sessionTtlHours: number;
  publicServerUrl?: string;
}

export interface ServerSessionInfo {
  id: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

/**
 * Loads all user profile, groups, expenses, and settings strictly from local device storage.
 */
export function loadAppState(): AppState {
  if (typeof window === 'undefined') {
    return createEmptyState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const empty = createEmptyState();
    if (!parsed || typeof parsed !== 'object') {
      return empty;
    }

    const groups = Array.isArray(parsed.groups) ? parsed.groups : [];
    const activeGroupId =
      typeof parsed.activeGroupId === 'string' && groups.some((g) => g.id === parsed.activeGroupId)
        ? parsed.activeGroupId
        : groups[0]?.id ?? '';

    const settings = {
      ...empty.settings,
      ...(parsed.settings ?? {}),
      lock: {
        ...empty.settings.lock,
        ...(parsed.settings?.lock ?? {}),
      },
    };

    if (typeof settings.retentionMonths !== 'number' || settings.retentionMonths < 1) {
      settings.retentionMonths = 2;
    }
    if (typeof settings.currentUserPhone !== 'string') {
      settings.currentUserPhone = '';
    }
    if (typeof settings.publicServerUrl !== 'string' || !settings.publicServerUrl.trim()) {
      settings.publicServerUrl = empty.settings.publicServerUrl;
    } else {
      settings.publicServerUrl =
        normalizePublicServerUrl(settings.publicServerUrl) || empty.settings.publicServerUrl;
    }
    if (typeof settings.onboardingCompleted !== 'boolean') {
      settings.onboardingCompleted = Boolean(
        settings.currentUserName?.trim() && settings.currentUserPhone?.trim()
      );
    }

    return {
      groups,
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
      activeGroupId,
      activeViewerByGroup:
        parsed.activeViewerByGroup && typeof parsed.activeViewerByGroup === 'object'
          ? parsed.activeViewerByGroup
          : {},
      settings,
    };
  } catch {
    return createEmptyState();
  }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetAppState(): AppState {
  const empty = createEmptyState();
  saveAppState(empty);
  return empty;
}

export async function fetchServerHealth(baseUrl?: string): Promise<ServerHealthInfo | null> {
  try {
    const apiBase = resolveApiBaseUrl(baseUrl);
    const res = await fetch(`${apiBase}/api/health`);
    if (!res.ok) return null;
    return (await res.json()) as ServerHealthInfo;
  } catch {
    return null;
  }
}

export async function createServerSession(params: {
  displayName?: string;
  passcode?: string;
  baseUrl?: string;
}): Promise<{ token: string; session: ServerSessionInfo }> {
  const apiBase = resolveApiBaseUrl(params.baseUrl);
  const res = await fetch(`${apiBase}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      displayName: params.displayName,
      passcode: params.passcode,
    }),
  });
  if (!res.ok) {
    throw new Error('No se pudo iniciar la sesión en el servidor.');
  }
  const data = (await res.json()) as { token: string; session: ServerSessionInfo };
  return { token: data.token, session: data.session };
}

export async function verifyServerSession(
  token: string,
  baseUrl?: string
): Promise<ServerSessionInfo | null> {
  try {
    const apiBase = resolveApiBaseUrl(baseUrl);
    const res = await fetch(`${apiBase}/api/sessions/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { session?: ServerSessionInfo };
    return data.session ?? null;
  } catch {
    return null;
  }
}

export async function revokeServerSession(token: string, baseUrl?: string): Promise<void> {
  try {
    const apiBase = resolveApiBaseUrl(baseUrl);
    await fetch(`${apiBase}/api/sessions/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Ignore network failures during session close
  }
}

export async function registerEventAttendee(params: {
  eventId: string;
  name: string;
  phone?: string;
  baseUrl?: string;
}): Promise<{ attendee: EventAttendee; attendees: EventAttendee[] }> {
  const apiBase = resolveApiBaseUrl(params.baseUrl);
  const res = await fetch(`${apiBase}/api/events/${encodeURIComponent(params.eventId)}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: params.name,
      phone: params.phone,
    }),
  });
  if (!res.ok) {
    throw new Error('No se pudo registrar en el servidor del evento.');
  }
  const data = (await res.json()) as {
    attendee: EventAttendee;
    attendees: EventAttendee[];
  };
  return { attendee: data.attendee, attendees: data.attendees ?? [] };
}

export async function fetchEventAttendees(
  eventId: string,
  baseUrl?: string
): Promise<EventAttendee[]> {
  try {
    const apiBase = resolveApiBaseUrl(baseUrl);
    const res = await fetch(
      `${apiBase}/api/events/${encodeURIComponent(eventId)}/registrations`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { attendees?: EventAttendee[] };
    return Array.isArray(data.attendees) ? data.attendees : [];
  } catch {
    return [];
  }
}

