/**
 * CrimsonStay Standalone Payment API Server (PayMongo Checkout, Webhook & Cash)
 * Zero-dependency Node.js HTTP server that can run standalone locally or be
 * deployed to Render / Railway / Fly.io / VPS.
 *
 * Run locally: npm run payment-server   (listens on PORT || 4001)
 * Automatically loads .env.local and .env from the project root if present.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

// Load .env.local first, then .env (without overwriting OS env vars)
loadEnvFile(path.join(projectRoot, '.env.local'));
loadEnvFile(path.join(projectRoot, '.env'));

const { default: healthHandler } = await import('../api/payments/health.js');
const { default: chargeHandler } = await import('../api/payments/charge.js');
const { default: verifyHandler } = await import('../api/payments/verify.js');
const { default: webhookHandler } = await import('../api/payments/webhook.js');
const { isAuthorizedApiRequest, sendJson } = await import('../api/payments/_paymongo.js');
const { getActiveGatewayInfo } = await import('../api/payments/_xendit.js');

const PORT = Number(process.env.PORT || 4001);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/payments/health') {
      await healthHandler(req, res);
      return;
    }

    if (pathname === '/api/payments/charge') {
      await chargeHandler(req, res);
      return;
    }

    if (pathname === '/api/payments/verify' || pathname === '/api/payments/paymongo/verify') {
      await verifyHandler(req, res);
      return;
    }

    if (pathname === '/api/payments/webhook') {
      await webhookHandler(req, res);
      return;
    }

    if (pathname === '/api/payments/transactions' && req.method === 'GET') {
      if (!isAuthorizedApiRequest(req)) {
        sendJson(res, 401, { success: false, error: 'Unauthorized API key.' });
        return;
      }
      sendJson(res, 200, {
        success: true,
        message: 'Transactions are persisted in Supabase public.invoices.',
      });
      return;
    }

    sendJson(res, 404, { success: false, error: 'Payment API endpoint not found.' });
  } catch (err) {
    sendJson(res, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Internal Payment API Server error.',
    });
  }
});

const gw = getActiveGatewayInfo();

server.listen(PORT, () => {
  const providerLabel = gw.provider === 'xendit' ? 'Xendit' : gw.provider === 'paymongo' ? 'PayMongo' : 'None';
  console.log(`[MoraStay Payment API] Listening on http://localhost:${PORT}`);
  console.log(
    `  Gateway  : ${
      gw.enabled
        ? `${providerLabel} ENABLED (${gw.mode === 'live' ? 'LIVE' : 'TEST SANDBOX'}) — Channels: ${gw.channels.join(', ')}`
        : 'Not configured (set XENDIT_SECRET_KEY or PAYMONGO_SECRET_KEY in .env.local)'
    }`
  );
  console.log(
    `  Webhook  : ${gw.webhookConfigured ? `ENABLED (${providerLabel} verified)` : 'Not configured (set XENDIT_WEBHOOK_TOKEN or PAYMONGO_WEBHOOK_SECRET)'}`
  );
  console.log(
    `  DB Sync  : ${gw.serverSyncEnabled ? 'ENABLED (Supabase service role)' : 'Frontend/RLS mode'}`
  );
  console.log(`  Health   : GET  http://localhost:${PORT}/api/payments/health`);
  console.log(`  Charge   : POST http://localhost:${PORT}/api/payments/charge`);
  console.log(`  Verify   : GET  http://localhost:${PORT}/api/payments/verify?session_id=...`);
  console.log(`  Webhook  : POST http://localhost:${PORT}/api/payments/webhook`);
});
