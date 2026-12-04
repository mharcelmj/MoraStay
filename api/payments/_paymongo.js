/**
 * Shared server-side PayMongo REST & Webhook helper for CrimsonStay BHMS.
 * Compatible with Vercel Serverless Functions, Vite Dev Middleware, and Node HTTP server.
 *
 * Server-side env vars ONLY (NEVER prefix secrets with VITE_):
 *   PAYMONGO_SECRET_KEY        - sk_test_... or sk_live_...
 *   PAYMONGO_WEBHOOK_SECRET    - whsk_... (from PayMongo Dashboard -> Webhooks)
 *   PAYMONGO_PAYMENT_METHODS   - Optional CSV (default: gcash,paymaya,card,grab_pay,qrph)
 *   PAYMENT_API_KEY            - Optional Bearer / X-API-Key guard
 *   SUPABASE_URL               - Falls back to VITE_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  - Optional; enables server-side DB sync on webhook/verify
 */
import crypto from 'node:crypto';

export const PAYMONGO_API_BASE = 'https://api.paymongo.com/v1';

export const ALL_PAYMONGO_CHANNELS = ['gcash', 'paymaya', 'card', 'grab_pay', 'qrph'];
export const SUPPORTED_PAYMENT_METHODS = ['xendit', 'paymongo', ...ALL_PAYMONGO_CHANNELS, 'cash'];

export function getPayMongoConfig() {
  const secretKey = (process.env.PAYMONGO_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.PAYMONGO_WEBHOOK_SECRET || '').trim();
  const apiKey = (process.env.PAYMENT_API_KEY || '').trim();
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const rawChannels = (process.env.PAYMONGO_PAYMENT_METHODS || '')
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c) => ALL_PAYMONGO_CHANNELS.includes(c));

  const channels = rawChannels.length > 0 ? rawChannels : [...ALL_PAYMONGO_CHANNELS];

  return {
    secretKey,
    webhookSecret,
    apiKey,
    enabled: Boolean(secretKey),
    mode: secretKey ? (secretKey.startsWith('sk_live_') ? 'live' : 'test') : null,
    channels,
    webhookConfigured: Boolean(webhookSecret),
    supabaseUrl,
    supabaseServiceRoleKey,
    serverSyncEnabled: Boolean(supabaseUrl && supabaseServiceRoleKey),
  };
}

export function setCorsHeaders(res, methods = 'GET, POST, OPTIONS') {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-API-Key, Paymongo-Signature, x-callback-token'
  );
}

export function sendJson(res, statusCode, payload, methods) {
  setCorsHeaders(res, methods);
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

export function isAuthorizedApiRequest(req) {
  const { apiKey } = getPayMongoConfig();
  if (!apiKey) return true;
  const authHeader = req.headers?.authorization || '';
  const xApiKey = req.headers?.['x-api-key'] || '';
  return authHeader === `Bearer ${apiKey}` || xApiKey === apiKey;
}

export async function readRawBody(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object' && req.readableEnded) {
    return JSON.stringify(req.body);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > 2_000_000) {
        reject(new Error('Request payload too large.'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

export async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON payload.');
  }
}

export function getPayMongoAuthHeader(secretKey) {
  const token = Buffer.from(`${secretKey}:`).toString('base64');
  return `Basic ${token}`;
}

export function normalizePayMongoMethod(rawType) {
  const normalized = String(rawType || '')
    .trim()
    .toLowerCase();
  if (normalized === 'gcash') return 'gcash';
  if (normalized === 'paymaya' || normalized === 'maya') return 'paymaya';
  if (normalized === 'card') return 'card';
  if (normalized === 'grab_pay') return 'grab_pay';
  if (normalized === 'qrph') return 'qrph';
  return 'paymongo';
}

export function isPayMongoMethod(method) {
  return method === 'paymongo' || ALL_PAYMONGO_CHANNELS.includes(method);
}

/**
 * Resolves the PayMongo `payment_method_types` array for a checkout session.
 */
export function resolveCheckoutPaymentMethodTypes(requestedMethod, configuredChannels) {
  if (requestedMethod === 'paymongo') {
    return configuredChannels.length > 0 ? [...configuredChannels] : [...ALL_PAYMONGO_CHANNELS];
  }
  if (ALL_PAYMONGO_CHANNELS.includes(requestedMethod)) {
    return [requestedMethod];
  }
  return configuredChannels.length > 0 ? [...configuredChannels] : ['gcash', 'paymaya', 'card'];
}

/**
 * Creates a hosted PayMongo Checkout Session supporting GCash, Maya, Card, GrabPay, and QRPh.
 */
export async function createPayMongoCheckoutSession({
  invoice_id,
  billing_month,
  room_number,
  tenant_name,
  tenant_email,
  phone,
  amount,
  method = 'paymongo',
  payment_method_types,
  reference_number,
  return_url,
  notes,
}) {
  const config = getPayMongoConfig();
  if (!config.secretKey) {
    throw new Error('PAYMONGO_SECRET_KEY is not configured on the server.');
  }

  const amountCentavos = Math.round(Number(amount) * 100);
  if (amountCentavos < 2000) {
    throw new Error('PayMongo Checkout requires a minimum amount of PHP 20.00.');
  }

  const requestedTypes =
    Array.isArray(payment_method_types) && payment_method_types.length > 0
      ? payment_method_types.filter((m) => ALL_PAYMONGO_CHANNELS.includes(m))
      : resolveCheckoutPaymentMethodTypes(method, config.channels);

  const methodTypes = requestedTypes.length > 0 ? requestedTypes : ['gcash', 'paymaya', 'card'];

  if (methodTypes.length === 1 && methodTypes[0] === 'card' && amountCentavos < 10000) {
    throw new Error('PayMongo Card payments require a minimum amount of PHP 100.00.');
  }

  const baseReturnUrl =
    typeof return_url === 'string' && /^https?:\/\//i.test(return_url)
      ? return_url.split('?')[0]
      : 'http://localhost:5173/invoices';

  const successUrl = `${baseReturnUrl}?paymongo_status=success&invoice_id=${encodeURIComponent(invoice_id)}`;
  const cancelUrl = `${baseReturnUrl}?paymongo_status=cancelled&invoice_id=${encodeURIComponent(invoice_id)}`;

  const description = `MoraStay Room ${room_number || ''} — ${billing_month || 'Monthly Bill'}${
    notes ? ` (${notes})` : ''
  }`;

  const buildPayload = (types) => ({
    data: {
      attributes: {
        billing: {
          name: tenant_name || 'MoraStay Resident',
          email: tenant_email || 'resident@crimsonstay.app',
          ...(phone ? { phone: String(phone).trim() } : {}),
        },
        send_email_receipt: true,
        show_description: true,
        show_line_items: true,
        description,
        reference_number,
        metadata: {
          invoice_id: String(invoice_id),
          billing_month: String(billing_month || ''),
          room_number: String(room_number || ''),
          reference_number: String(reference_number || ''),
        },
        line_items: [
          {
            currency: 'PHP',
            amount: amountCentavos,
            name: `Room ${room_number || ''} Rent & Utilities (${billing_month || 'Invoice'})`,
            description: `Monthly boarding house invoice (${billing_month || 'Current'})`,
            quantity: 1,
          },
        ],
        payment_method_types: types,
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
    },
  });

  const postSession = async (types) => {
    const response = await fetch(`${PAYMONGO_API_BASE}/checkout_sessions`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: getPayMongoAuthHeader(config.secretKey),
      },
      body: JSON.stringify(buildPayload(types)),
    });
    const result = await response.json().catch(() => ({}));
    return { response, result, types };
  };

  let attempt = await postSession(methodTypes);

  // If multi-method checkout failed because an optional channel (e.g. qrph or grab_pay)
  // isn't enabled yet on the merchant's PayMongo account, retry automatically with core channels.
  if (!attempt.response.ok && method === 'paymongo' && methodTypes.length > 1) {
    const errText = JSON.stringify(attempt.result?.errors || []).toLowerCase();
    const filtered = methodTypes.filter((ch) => !errText.includes(ch));
    const fallbackTypes =
      filtered.length > 0 && filtered.length < methodTypes.length
        ? filtered
        : ['gcash', 'paymaya', 'card'];
    attempt = await postSession(fallbackTypes);
  }

  if (!attempt.response.ok || !attempt.result?.data?.attributes?.checkout_url) {
    const detail =
      attempt.result?.errors?.[0]?.detail ||
      attempt.result?.errors?.[0]?.code ||
      `PayMongo returned HTTP ${attempt.response.status}`;
    throw new Error(`PayMongo Checkout Error: ${detail}`);
  }

  return {
    checkout_session_id: attempt.result.data.id,
    checkout_url: attempt.result.data.attributes.checkout_url,
    reference_number: attempt.result.data.attributes.reference_number || reference_number,
    payment_method_types: attempt.types,
  };
}

/**
 * Extracts normalized settlement info from a PayMongo checkout_session resource.
 */
export function extractCheckoutSettlement(sessionData) {
  const attrs = sessionData?.attributes || {};
  const payments = Array.isArray(attrs.payments) ? attrs.payments : [];
  const paidPayment =
    payments.find((p) => p?.attributes?.status === 'paid') || payments[0] || null;
  const intentStatus = attrs.payment_intent?.attributes?.status || '';
  const isPaid =
    intentStatus === 'succeeded' ||
    paidPayment?.attributes?.status === 'paid' ||
    attrs.status === 'paid';

  const sessionId = sessionData?.id || '';
  const transaction_id = paidPayment?.id || sessionId;
  const detectedSourceType =
    paidPayment?.attributes?.source?.type ||
    attrs.payment_method_used ||
    (Array.isArray(attrs.payment_method_types) && attrs.payment_method_types.length === 1
      ? attrs.payment_method_types[0]
      : 'paymongo');
  const method = normalizePayMongoMethod(detectedSourceType);

  const reference_number =
    attrs.reference_number ||
    paidPayment?.attributes?.source?.id ||
    `PM-${method.toUpperCase()}-${sessionId.slice(-6).toUpperCase()}`;

  const paid_at = paidPayment?.attributes?.paid_at
    ? new Date(paidPayment.attributes.paid_at * 1000).toISOString()
    : new Date().toISOString();

  const amount = paidPayment?.attributes?.amount
    ? paidPayment.attributes.amount / 100
    : null;

  const invoice_id =
    attrs.metadata?.invoice_id ||
    paidPayment?.attributes?.metadata?.invoice_id ||
    null;

  return {
    paid: isPaid,
    checkout_session_id: sessionId,
    transaction_id,
    reference_number,
    method,
    amount,
    paid_at,
    invoice_id,
    status: isPaid ? 'paid' : 'pending_checkout',
  };
}

/**
 * Updates an unpaid/overdue invoice in Supabase using the server-side Service Role Key.
 * Safe & idempotent: only updates rows where status != 'paid'.
 */
export async function syncPaidInvoiceToSupabase({
  invoiceId,
  method,
  transactionId,
  referenceNumber,
  paidAt,
}) {
  const { supabaseUrl, supabaseServiceRoleKey } = getPayMongoConfig();
  if (!supabaseUrl || !supabaseServiceRoleKey || !invoiceId) {
    return { synced: false, reason: 'not_configured' };
  }

  const url = `${supabaseUrl}/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}&status=neq.paid`;
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      apikey: supabaseServiceRoleKey,
      Authorization: `Bearer ${supabaseServiceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      status: 'paid',
      payment_method: method,
      payment_transaction_id: transactionId,
      payment_reference: referenceNumber,
      paid_at: paidAt,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    // Backwards compatibility if existing Supabase DB hasn't run the new payment_method CHECK migration yet
    if (errBody.includes('invoices_payment_method_check') && method !== 'gcash') {
      const retry = await fetch(url, {
        method: 'PATCH',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          status: 'paid',
          payment_method: 'gcash',
          payment_transaction_id: transactionId,
          payment_reference: `${referenceNumber} (${method.toUpperCase()})`,
          paid_at: paidAt,
        }),
      });
      if (retry.ok) {
        const rows = await retry.json().catch(() => []);
        return { synced: true, updatedCount: Array.isArray(rows) ? rows.length : 0, fallbackMethod: true };
      }
    }
    throw new Error(`Supabase invoice sync failed (HTTP ${response.status}): ${errBody}`);
  }

  const rows = await response.json().catch(() => []);
  return {
    synced: true,
    updatedCount: Array.isArray(rows) ? rows.length : 0,
  };
}

/**
 * Retrieves and verifies a PayMongo Checkout Session directly against PayMongo API.
 */
export async function verifyPayMongoCheckoutSession(sessionId, fallbackInvoiceId = null) {
  const config = getPayMongoConfig();
  if (!config.secretKey) {
    throw new Error('PAYMONGO_SECRET_KEY is not configured on the server.');
  }
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    throw new Error('Invalid PayMongo checkout session ID.');
  }

  const response = await fetch(
    `${PAYMONGO_API_BASE}/checkout_sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: getPayMongoAuthHeader(config.secretKey),
      },
    }
  );

  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.data?.attributes) {
    const detail = result?.errors?.[0]?.detail || `PayMongo returned HTTP ${response.status}`;
    throw new Error(`Unable to verify PayMongo session: ${detail}`);
  }

  const settlement = extractCheckoutSettlement(result.data);
  const targetInvoiceId = settlement.invoice_id || fallbackInvoiceId;

  let synced_to_supabase = false;
  if (settlement.paid && targetInvoiceId && config.serverSyncEnabled) {
    try {
      const syncRes = await syncPaidInvoiceToSupabase({
        invoiceId: targetInvoiceId,
        method: settlement.method,
        transactionId: settlement.transaction_id,
        referenceNumber: settlement.reference_number,
        paidAt: settlement.paid_at,
      });
      synced_to_supabase = syncRes.synced;
    } catch (err) {
      console.error('[PayMongo Verify] Supabase server sync warning:', err);
    }
  }

  return {
    success: true,
    provider: 'paymongo',
    ...settlement,
    invoice_id: targetInvoiceId,
    synced_to_supabase,
  };
}

/**
 * Verifies the `Paymongo-Signature` header using HMAC-SHA256 on `${timestamp}.${rawBody}`.
 * Header format: t=<unix_ts>,te=<test_hmac_hex>,li=<live_hmac_hex>
 */
export function verifyPayMongoWebhookSignature(rawBody, signatureHeader, livemode) {
  const { webhookSecret, mode } = getPayMongoConfig();
  if (!webhookSecret) {
    return { valid: false, reason: 'PAYMONGO_WEBHOOK_SECRET is not configured.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing Paymongo-Signature header.' };
  }

  const parts = {};
  for (const segment of signatureHeader.split(',')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex > 0) {
      const key = segment.slice(0, eqIndex).trim();
      const val = segment.slice(eqIndex + 1).trim();
      parts[key] = val;
    }
  }

  const timestamp = parts.t;
  const isLive = typeof livemode === 'boolean' ? livemode : mode === 'live';
  const candidateSig = isLive ? parts.li : parts.te;

  if (!timestamp || !candidateSig) {
    return {
      valid: false,
      reason: `Incomplete Paymongo-Signature header (missing t or ${isLive ? 'li' : 'te'}).`,
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const candidateBuf = Buffer.from(candidateSig, 'hex');

  if (expectedBuf.length === 0 || expectedBuf.length !== candidateBuf.length) {
    return { valid: false, reason: 'Webhook signature length mismatch.' };
  }

  const valid = crypto.timingSafeEqual(expectedBuf, candidateBuf);
  return { valid, reason: valid ? null : 'Webhook signature mismatch.' };
}
