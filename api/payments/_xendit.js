/**
 * Server-side Xendit v2 Hosted Invoice Checkout & Webhook helper for CrimsonStay BHMS.
 * Works with Xendit Sandbox (Test Mode: xnd_development_...) and Live (xnd_production_...).
 *
 * Server-side env vars ONLY (NEVER prefix secrets with VITE_):
 *   XENDIT_SECRET_KEY        - xnd_development_... (Test) or xnd_production_... (Live)
 *   XENDIT_WEBHOOK_TOKEN     - Webhook Verification Token from Xendit Dashboard -> Settings -> Webhooks
 *   XENDIT_PAYMENT_METHODS   - Optional CSV (e.g. gcash,paymaya,card,grab_pay,qrph)
 */
import crypto from 'node:crypto';
import {
  ALL_PAYMONGO_CHANNELS,
  getPayMongoConfig,
  syncPaidInvoiceToSupabase,
} from './_paymongo.js';

export const XENDIT_API_BASE = 'https://api.xendit.co/v2';

const CHANNEL_TO_XENDIT = {
  gcash: 'GCASH',
  paymaya: 'PAYMAYA',
  card: 'CREDIT_CARD',
  grab_pay: 'GRABPAY',
  qrph: 'QRPH',
};

export function getXenditConfig() {
  const secretKey = (process.env.XENDIT_SECRET_KEY || '').trim();
  const webhookToken = (process.env.XENDIT_WEBHOOK_TOKEN || '').trim();

  const rawChannels = (process.env.XENDIT_PAYMENT_METHODS || '')
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c) => ALL_PAYMONGO_CHANNELS.includes(c));

  const channels = rawChannels.length > 0 ? rawChannels : [...ALL_PAYMONGO_CHANNELS];
  const explicitChannelsConfigured = rawChannels.length > 0;

  return {
    secretKey,
    webhookToken,
    enabled: Boolean(secretKey),
    mode: secretKey ? (secretKey.startsWith('xnd_production_') ? 'live' : 'test') : null,
    channels,
    explicitChannelsConfigured,
    webhookConfigured: Boolean(webhookToken),
  };
}

/**
 * Resolves the active online payment gateway provider.
 * Uses PAYMENT_PROVIDER if explicitly set; otherwise prefers Xendit when configured,
 * falling back to PayMongo if PAYMONGO_SECRET_KEY is configured.
 */
export function getActiveGatewayInfo() {
  const forced = (process.env.PAYMENT_PROVIDER || '').trim().toLowerCase();
  const xendit = getXenditConfig();
  const paymongo = getPayMongoConfig();

  if (forced === 'paymongo' && paymongo.enabled) {
    return {
      provider: 'paymongo',
      enabled: true,
      mode: paymongo.mode,
      channels: paymongo.channels,
      webhookConfigured: paymongo.webhookConfigured,
      serverSyncEnabled: paymongo.serverSyncEnabled,
      xendit,
      paymongo,
    };
  }

  if (xendit.enabled) {
    return {
      provider: 'xendit',
      enabled: true,
      mode: xendit.mode,
      channels: xendit.channels,
      webhookConfigured: xendit.webhookConfigured,
      serverSyncEnabled: paymongo.serverSyncEnabled,
      xendit,
      paymongo,
    };
  }

  if (paymongo.enabled) {
    return {
      provider: 'paymongo',
      enabled: true,
      mode: paymongo.mode,
      channels: paymongo.channels,
      webhookConfigured: paymongo.webhookConfigured,
      serverSyncEnabled: paymongo.serverSyncEnabled,
      xendit,
      paymongo,
    };
  }

  return {
    provider: null,
    enabled: false,
    mode: null,
    channels: [...ALL_PAYMONGO_CHANNELS],
    webhookConfigured: false,
    serverSyncEnabled: paymongo.serverSyncEnabled,
    xendit,
    paymongo,
  };
}

export function getXenditAuthHeader(secretKey) {
  const token = Buffer.from(`${secretKey}:`).toString('base64');
  return `Basic ${token}`;
}

export function normalizeXenditMethod(paymentChannel, paymentMethod) {
  const channel = String(paymentChannel || '')
    .trim()
    .toUpperCase();
  const method = String(paymentMethod || '')
    .trim()
    .toUpperCase();

  if (channel === 'GCASH' || channel === 'PH_GCASH') return 'gcash';
  if (channel === 'PAYMAYA' || channel === 'MAYA' || channel === 'PH_PAYMAYA') return 'paymaya';
  if (channel === 'GRABPAY' || channel === 'GRAB_PAY' || channel === 'PH_GRABPAY') return 'grab_pay';
  if (channel === 'QRPH' || channel === 'PH_QRPH') return 'qrph';
  if (
    channel === 'CREDIT_CARD' ||
    channel === 'CARD' ||
    channel === 'VISA' ||
    channel === 'MASTERCARD' ||
    channel === 'JCB' ||
    channel === 'AMEX' ||
    method === 'CREDIT_CARD' ||
    method === 'CARD'
  ) {
    return 'card';
  }
  if (method === 'QR_CODE' || method === 'QRPH') return 'qrph';
  return 'xendit';
}

function formatPhMobileForXendit(rawPhone) {
  const cleaned = String(rawPhone || '').replace(/[\s-]/g, '');
  if (!cleaned) return undefined;
  if (/^09\d{9}$/.test(cleaned)) return `+63${cleaned.slice(1)}`;
  if (/^639\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^\+639\d{9}$/.test(cleaned)) return cleaned;
  return undefined;
}

function parseInvoiceIdFromExternalId(externalId) {
  const raw = String(externalId || '');
  if (raw.startsWith('crimsonstay:')) {
    const parts = raw.split(':');
    if (parts.length >= 2 && parts[1]) {
      return parts[1];
    }
  }
  return null;
}

/**
 * Creates a Xendit v2 Hosted Invoice Checkout page (PHP: GCash, Maya, Card, GrabPay, QRPh).
 */
export async function createXenditInvoiceCheckout({
  invoice_id,
  billing_month,
  room_number,
  tenant_name,
  tenant_email,
  phone,
  amount,
  method = 'xendit',
  payment_method_types,
  reference_number,
  return_url,
  notes,
}) {
  const config = getXenditConfig();
  if (!config.secretKey) {
    throw new Error('XENDIT_SECRET_KEY is not configured on the server.');
  }

  const numericAmount = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(numericAmount) || numericAmount < 1) {
    throw new Error('Xendit Checkout requires a positive amount of at least PHP 1.00.');
  }

  const baseReturnUrl =
    typeof return_url === 'string' && /^https?:\/\//i.test(return_url)
      ? return_url.split('?')[0]
      : 'http://localhost:5173/invoices';

  const successRedirectUrl = `${baseReturnUrl}?payment_status=success&provider=xendit&invoice_id=${encodeURIComponent(
    invoice_id
  )}`;
  const failureRedirectUrl = `${baseReturnUrl}?payment_status=cancelled&provider=xendit&invoice_id=${encodeURIComponent(
    invoice_id
  )}`;

  const shortNonce = crypto.randomBytes(3).toString('hex').toUpperCase();
  const externalId = `crimsonstay:${invoice_id}:${shortNonce}`;
  const description = `MoraStay Room ${room_number || ''} — ${billing_month || 'Monthly Bill'}${
    notes ? ` (${notes})` : ''
  }`;

  // Determine requested Xendit payment_methods filter (if user selected a specific channel)
  let xenditPaymentMethods;
  if (method !== 'xendit' && method !== 'paymongo' && CHANNEL_TO_XENDIT[method]) {
    xenditPaymentMethods = [CHANNEL_TO_XENDIT[method]];
  } else if (Array.isArray(payment_method_types) && payment_method_types.length === 1) {
    const mapped = CHANNEL_TO_XENDIT[payment_method_types[0]];
    if (mapped) xenditPaymentMethods = [mapped];
  } else if (config.explicitChannelsConfigured) {
    xenditPaymentMethods = config.channels
      .map((c) => CHANNEL_TO_XENDIT[c])
      .filter(Boolean);
  }

  const mobileFormatted = formatPhMobileForXendit(phone);
  const nameParts = String(tenant_name || 'MoraStay Resident')
    .trim()
    .split(/\s+/);
  const givenNames = nameParts[0] || 'Resident';
  const surname = nameParts.slice(1).join(' ') || 'Resident';

  const buildPayload = (methodsFilter) => {
    const payload = {
      external_id: externalId,
      amount: numericAmount,
      currency: 'PHP',
      description,
      payer_email: tenant_email || 'resident@crimsonstay.app',
      success_redirect_url: successRedirectUrl,
      failure_redirect_url: failureRedirectUrl,
      customer: {
        given_names: givenNames,
        surname,
        email: tenant_email || 'resident@crimsonstay.app',
        ...(mobileFormatted ? { mobile_number: mobileFormatted } : {}),
      },
      items: [
        {
          name: `Room ${room_number || ''} Rent & Utilities (${billing_month || 'Invoice'})`,
          quantity: 1,
          price: numericAmount,
          category: 'Boarding House Rent',
        },
      ],
      metadata: {
        invoice_id: String(invoice_id),
        billing_month: String(billing_month || ''),
        room_number: String(room_number || ''),
        reference_number: String(reference_number || ''),
      },
    };

    if (Array.isArray(methodsFilter) && methodsFilter.length > 0) {
      payload.payment_methods = methodsFilter;
    }

    return payload;
  };

  const postInvoice = async (methodsFilter) => {
    const response = await fetch(`${XENDIT_API_BASE}/invoices`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: getXenditAuthHeader(config.secretKey),
      },
      body: JSON.stringify(buildPayload(methodsFilter)),
    });
    const result = await response.json().catch(() => ({}));
    return { response, result, methodsFilter };
  };

  let attempt = await postInvoice(xenditPaymentMethods);

  // If a specific/configured payment_methods array was rejected (e.g. channel not enabled yet on account),
  // retry automatically without payment_methods so Xendit displays all enabled channels on the account.
  if (!attempt.response.ok && xenditPaymentMethods && xenditPaymentMethods.length > 0) {
    attempt = await postInvoice(undefined);
  }

  if (!attempt.response.ok || !attempt.result?.invoice_url) {
    const detail =
      attempt.result?.message ||
      attempt.result?.error_code ||
      `Xendit returned HTTP ${attempt.response.status}`;
    throw new Error(`Xendit Checkout Error: ${detail}`);
  }

  return {
    checkout_session_id: attempt.result.id,
    checkout_url: attempt.result.invoice_url,
    reference_number: reference_number || attempt.result.external_id || attempt.result.id,
    payment_method_types: config.channels,
  };
}

/**
 * Extracts normalized settlement data from a Xendit Invoice response or webhook payload.
 */
export function extractXenditSettlement(invData) {
  const statusUpper = String(invData?.status || '').toUpperCase();
  const isPaid = statusUpper === 'PAID' || statusUpper === 'SETTLED';
  const xenditId = String(invData?.id || '');
  const method = normalizeXenditMethod(invData?.payment_channel, invData?.payment_method);

  const invoice_id =
    invData?.metadata?.invoice_id ||
    parseInvoiceIdFromExternalId(invData?.external_id) ||
    null;

  const reference_number =
    invData?.metadata?.reference_number ||
    invData?.external_id ||
    `XND-${method.toUpperCase()}-${xenditId.slice(-6).toUpperCase()}`;

  const paid_at = invData?.paid_at || invData?.updated || new Date().toISOString();
  const amount =
    invData?.paid_amount !== undefined && invData?.paid_amount !== null
      ? Number(invData.paid_amount)
      : invData?.amount !== undefined
        ? Number(invData.amount)
        : null;

  return {
    paid: isPaid,
    checkout_session_id: xenditId,
    transaction_id: xenditId,
    reference_number,
    method,
    amount,
    paid_at,
    invoice_id,
    status: isPaid ? 'paid' : 'pending_checkout',
  };
}

/**
 * Retrieves and verifies a Xendit Invoice directly against Xendit API.
 */
export async function verifyXenditInvoice(xenditInvoiceId, fallbackInvoiceId = null) {
  const config = getXenditConfig();
  if (!config.secretKey) {
    throw new Error('XENDIT_SECRET_KEY is not configured on the server.');
  }
  if (!xenditInvoiceId || !/^[A-Za-z0-9_-]{8,64}$/.test(xenditInvoiceId)) {
    throw new Error('Invalid Xendit invoice ID.');
  }

  const response = await fetch(
    `${XENDIT_API_BASE}/invoices/${encodeURIComponent(xenditInvoiceId)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: getXenditAuthHeader(config.secretKey),
      },
    }
  );

  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.id) {
    const detail =
      result?.message || result?.error_code || `Xendit returned HTTP ${response.status}`;
    throw new Error(`Unable to verify Xendit invoice: ${detail}`);
  }

  const settlement = extractXenditSettlement(result);
  const targetInvoiceId = settlement.invoice_id || fallbackInvoiceId;
  const pmConfig = getPayMongoConfig();

  let synced_to_supabase = false;
  if (settlement.paid && targetInvoiceId && pmConfig.serverSyncEnabled) {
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
      console.error('[Xendit Verify] Supabase server sync warning:', err);
    }
  }

  return {
    success: true,
    provider: 'xendit',
    ...settlement,
    invoice_id: targetInvoiceId,
    synced_to_supabase,
  };
}

/**
 * Verifies Xendit's `x-callback-token` webhook header using timing-safe comparison.
 */
export function verifyXenditWebhookToken(callbackTokenHeader) {
  const { webhookToken } = getXenditConfig();
  if (!webhookToken) {
    return { valid: false, reason: 'XENDIT_WEBHOOK_TOKEN is not configured.' };
  }
  if (!callbackTokenHeader || typeof callbackTokenHeader !== 'string') {
    return { valid: false, reason: 'Missing x-callback-token header.' };
  }

  const expectedBuf = Buffer.from(webhookToken, 'utf8');
  const candidateBuf = Buffer.from(callbackTokenHeader.trim(), 'utf8');
  if (expectedBuf.length !== candidateBuf.length) {
    return { valid: false, reason: 'Invalid x-callback-token.' };
  }

  const valid = crypto.timingSafeEqual(expectedBuf, candidateBuf);
  return { valid, reason: valid ? null : 'Invalid x-callback-token.' };
}
