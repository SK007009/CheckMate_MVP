/**
 * CheckMate — single-process Node.js server (Embarko / any Node host).
 *
 * One process serves both the built Vite app and the Vision endpoint:
 *   GET  /            → dist/ (static build)
 *   GET  /api/health  → liveness probe for the host
 *   POST /api/scan    → Groq → Gemini vision extraction
 *   GET  /anything    → dist/index.html (SPA fallback)
 *
 * Run locally:  npm run build && npm start
 * Develop:      npm start (API on :3000) + npm run dev (Vite proxies /api here)
 */

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleScanRequest } from './server/visionScan.js';

// ES modules have no __dirname; derive it from this file's URL.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Honour a real PORT from the host; an empty or non-positive value (some
// runners export PORT=0) must fall back to 3000 instead of a random port.
const requestedPort = Number.parseInt(process.env.PORT ?? '', 10);
const PORT = Number.isFinite(requestedPort) && requestedPort > 0 ? requestedPort : 3000;

const app = express();

// A 1280px JPEG arrives as base64 in the JSON body (the client compresses to
// well under 500 KB). 4mb leaves generous headroom while keeping a single
// request's body copies cheap inside Embarko's 256 MB RAM cap.
app.use(express.json({ limit: '4mb' }));

/* ---------------------------------- API ---------------------------------- */

// Cheap liveness probe: no I/O, no allocation beyond the response.
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    uptime: process.uptime(),
    providers: {
      // Presence only — a boolean never leaks the key to a caller.
      groq: Boolean(process.env.GROQ_API_KEY?.trim()),
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
  });
});

app.post('/api/scan', (req, res) => {
  void handleScanRequest(req, res);
});

// Unknown API paths must return JSON, never the SPA HTML.
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Unknown API route.' });
});

/* --------------------------------- static -------------------------------- */

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));

// SPA fallback: everything that is not an API call renders the app shell.
app.get(/^\/(?!api\/).*/, (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

/* --------------------------------- errors -------------------------------- */

app.use((error, _req, res, _next) => {
  const tooLarge = error?.status === 413 || error?.type === 'entity.too.large';
  res.status(tooLarge ? 413 : 400).json({
    ok: false,
    error: tooLarge
      ? 'That screenshot is too large. Compress it to a 1280px JPEG before scanning.'
      : 'Invalid JSON body.',
  });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : PORT;
  // Bound to every interface for the host, but print the loopback URL too:
  // that is the one a Windows browser can open during local testing.
  console.log(
    `CheckMate listening — local: http://localhost:${boundPort} · all interfaces: http://0.0.0.0:${boundPort} (serving ${distDir})`,
  );
});
