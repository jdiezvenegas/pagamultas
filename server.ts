import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { ActiveSessionStore } from './server/sessions.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SERVER_PASSCODE = (process.env.SERVER_PASSCODE || '').trim();
const SESSION_TTL_HOURS = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 24));
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const sessionStore = new ActiveSessionStore({
  signingSecret: SESSION_SECRET,
  ttlMs: SESSION_TTL_HOURS * 60 * 60 * 1000,
});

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

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storageMode: 'sessions-only',
      localDataOnly: true,
      activeSessions: sessionStore.getActiveCount(),
      requiresPasscode: Boolean(SERVER_PASSCODE),
      sessionTtlHours: SESSION_TTL_HOURS,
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

  // Periodic cleanup of expired in-memory sessions
  const cleanupInterval = setInterval(() => {
    sessionStore.pruneExpired();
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
