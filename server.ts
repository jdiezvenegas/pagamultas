import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ActiveEventRegistry, ActiveSessionStore } from './server/sessions.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SERVER_PASSCODE = (process.env.SERVER_PASSCODE || '').trim();
const SESSION_TTL_HOURS = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 24));
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const PUBLIC_SERVER_URL =
  (process.env.PUBLIC_SERVER_URL || '').trim() || 'https://cuentas.aescote.es';

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    'capacitor://localhost',
    'https://localhost',
    'http://localhost',
    'http://127.0.0.1',
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
  ]);

  const rawList = [
    process.env.ALLOWED_ORIGINS || '',
    PUBLIC_SERVER_URL,
  ]
    .join(',')
    .split(',');

  for (const item of rawList) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entry
    }
  }
  return origins;
}

const allowedOrigins = buildAllowedOrigins();

const sessionStore = new ActiveSessionStore({
  signingSecret: SESSION_SECRET,
  ttlMs: SESSION_TTL_HOURS * 60 * 60 * 1000,
});
const eventRegistry = new ActiveEventRegistry(SESSION_TTL_HOURS * 60 * 60 * 1000);

function constantTimeMatch(input: string, expected: string): boolean {
  const h1 = crypto.createHash('sha256').update(input).digest();
  const h2 = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(h1, h2);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

function isLoopbackOnlyRequest(req: Request): boolean {
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']) {
    return false;
  }
  const remote = req.socket.remoteAddress ?? '';
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers compatible with Cloudflare Tunnel, Caddy :8443, and Capacitor APK
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)');
    next();
  });

  // Explicit origin allowlist for cross-origin APK / public domain calls (never wildcard *)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      const host = req.get('host');
      let sameHost = false;
      try {
        sameHost = Boolean(host && new URL(origin).host === host);
      } catch {
        sameHost = false;
      }

      if (sameHost || allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
      if (req.method === 'OPTIONS') {
        res.status(sameHost || allowedOrigins.has(origin) ? 204 : 403).end();
        return;
      }
    }
    next();
  });

  // Block any /api/admin* path from remote or proxied Internet traffic
  app.use('/api/admin', (req: Request, res: Response, next: NextFunction) => {
    if (!isLoopbackOnlyRequest(req)) {
      res.status(403).json({ error: 'Acceso administrativo bloqueado desde Internet.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storageMode: 'sessions-only',
      localDataOnly: true,
      activeSessions: sessionStore.getActiveCount(),
      requiresPasscode: Boolean(SERVER_PASSCODE),
      sessionTtlHours: SESSION_TTL_HOURS,
      ...(PUBLIC_SERVER_URL ? { publicServerUrl: PUBLIC_SERVER_URL } : {}),
    });
  });

  app.post('/api/sessions', (req: Request, res: Response) => {
    if (SERVER_PASSCODE) {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!passcode || !constantTimeMatch(passcode, SERVER_PASSCODE)) {
        res.status(401).json({ error: 'Clave de acceso al servidor incorrecta.' });
        return;
      }
    }

    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim()
        : 'Dispositivo local';

    const created = sessionStore.createSession(displayName);
    res.status(201).json({
      ok: true,
      token: created.token,
      session: created.session,
    });
  });

  app.get('/api/sessions/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'No hay sesión activa.' });
      return;
    }
    const session = sessionStore.verifyAndTouchSession(token);
    if (!session) {
      res.status(401).json({ error: 'La sesión ha expirado o no es válida.' });
      return;
    }
    res.json({ ok: true, active: true, session });
  });

  app.delete('/api/sessions/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'No hay sesión activa.' });
      return;
    }
    sessionStore.revokeSession(token);
    res.json({ ok: true, active: false });
  });

  app.post('/api/events/:eventId/register', (req: Request, res: Response) => {
    const eventId = String(req.params.eventId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(eventId)) {
      res.status(400).json({ error: 'Identificador de evento no válido.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Introduce tu nombre para registrarte en el evento.' });
      return;
    }
    const result = eventRegistry.registerAttendee(eventId, { name, phone });
    res.status(201).json({
      ok: true,
      attendee: result.attendee,
      attendees: result.attendees,
    });
  });

  app.get('/api/events/:eventId/registrations', (req: Request, res: Response) => {
    const eventId = String(req.params.eventId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(eventId)) {
      res.status(400).json({ error: 'Identificador de evento no válido.' });
      return;
    }
    const attendees = eventRegistry.getAttendees(eventId);
    res.json({ ok: true, attendees });
  });

  const cleanupInterval = setInterval(() => {
    sessionStore.pruneExpired();
    eventRegistry.pruneExpired();
  }, 30 * 60 * 1000);
  cleanupInterval.unref();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pagamultas session server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
