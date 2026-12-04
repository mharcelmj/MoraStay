import type { PaymentMethod } from '../types/database';

const EXPLICIT_PAYMENT_API_URL = (
  import.meta.env.VITE_PAYMENT_API_URL as string | undefined
)?.replace(/\/+$/, '');
const PAYMENT_API_KEY = import.meta.env.VITE_PAYMENT_API_KEY as string | undefined;

export const isExternalPaymentApiConfigured = Boolean(EXPLICIT_PAYMENT_API_URL);
export const paymentApiBaseUrl = EXPLICIT_PAYMENT_API_URL || '';

export type PaymentGatewayProvider = 'xendit' | 'paymongo';
export type PaymentChannel = 'gcash' | 'paymaya' | 'card' | 'grab_pay' | 'qrph';
export type PayMongoChannel = PaymentChannel;

export const ONLINE_PAYMENT_CHANNELS: Array<{
  id: PaymentChannel;
  label: string;
  shortDesc: string;
}> = [
  { id: 'gcash', label: 'GCash', shortDesc: 'E-Wallet' },
  { id: 'paymaya', label: 'Maya', shortDesc: 'E-Wallet' },
  { id: 'card', label: 'Card', shortDesc: 'Visa / Mastercard' },
  { id: 'grab_pay', label: 'GrabPay', shortDesc: 'E-Wallet' },
  { id: 'qrph', label: 'QRPh', shortDesc: 'InstaPay QR' },
];

export const PAYMONGO_CHANNELS = ONLINE_PAYMENT_CHANNELS;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  xendit: 'Xendit Online',
  paymongo: 'PayMongo Online',
  gcash: 'GCash',
  paymaya: 'Maya',
  card: 'Credit / Debit Card',
  grab_pay: 'GrabPay',
  qrph: 'QRPh',
  cash: 'Cash',
};

export function formatPaymentMethodLabel(method: PaymentMethod | null | undefined): string {
  if (!method) return '—';
  return PAYMENT_METHOD_LABELS[method] ?? method;
}

export function formatGatewayProviderLabel(provider: PaymentGatewayProvider | null | undefined): string {
  if (provider === 'xendit') return 'Xendit';
  if (provider === 'paymongo') return 'PayMongo';
  return 'Online Gateway';
}

/**
 * Tracks whether same-origin API routes (/api/payments/* via Vite dev middleware
 * or Vercel Serverless Functions) are available when VITE_PAYMENT_API_URL is unset.
 */
let sameOriginApiDetected: boolean | null = null;

export interface PaymentApiHealth {
  reachable: boolean;
  service?: string;
  gateway_provider?: PaymentGatewayProvider | null;
  gateway_enabled?: boolean;
  gateway_mode?: 'test' | 'live' | null;
  gateway_channels?: PaymentChannel[];
  xendit_enabled?: boolean;
  xendit_mode?: 'test' | 'live' | null;
  paymongo_enabled?: boolean;
  paymongo_mode?: 'test' | 'live' | null;
  paymongo_channels?: PaymentChannel[];
  webhook_configured?: boolean;
  server_sync_enabled?: boolean;
}

export interface PaymentChargeRequest {
  invoice_id: string;
  billing_month: string;
  room_number: string;
  tenant_name: string;
  tenant_email: string;
  amount: number;
  currency?: string;
  method: PaymentMethod;
  payment_method_types?: PaymentChannel[];
  gcash_mobile?: string;
  gcash_reference?: string;
  cash_receipt_no?: string;
  cash_received_by?: string;
  return_url?: string;
  notes?: string;
}

export interface PaymentChargeResponse {
  success: boolean;
  transaction_id: string;
  reference_number: string;
  method: PaymentMethod;
  status: 'paid' | 'pending_checkout';
  paid_at: string;
  provider?: PaymentGatewayProvider | 'standard';
  payment_method_types?: PaymentChannel[];
  checkout_session_id?: string;
  checkout_url?: string;
  via_external_api: boolean;
}

export interface GatewayVerifyResponse {
  success: boolean;
  paid: boolean;
  provider?: PaymentGatewayProvider;
  transaction_id: string;
  reference_number: string;
  method: PaymentMethod;
  paid_at: string;
  status: 'paid' | 'pending_checkout';
  invoice_id?: string | null;
  synced_to_supabase?: boolean;
}

export type PayMongoVerifyResponse = GatewayVerifyResponse;

export interface PendingCheckoutSession {
  sessionId: string;
  invoiceId: string;
  referenceNumber: string;
  provider?: PaymentGatewayProvider;
  createdAt: number;
}

const PENDING_LATEST_KEY = 'crimsonstay_payment_pending';
const PENDING_PREFIX = 'crimsonstay_payment_pending_';
const LEGACY_PENDING_KEY = 'crimsonstay_paymongo_pending';
const PENDING_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Persists a pending hosted checkout session in both localStorage and sessionStorage
 * so redirect verification remains resilient across tab switches and mobile redirects.
 */
export function savePendingCheckoutSession(
  pending: Omit<PendingCheckoutSession, 'createdAt'>
): void {
  const record: PendingCheckoutSession = {
    ...pending,
    createdAt: Date.now(),
  };
  const serialized = JSON.stringify(record);
  try {
    localStorage.setItem(PENDING_LATEST_KEY, serialized);
    localStorage.setItem(`${PENDING_PREFIX}${pending.invoiceId}`, serialized);
  } catch {
    // Ignore storage quota errors
  }
  try {
    sessionStorage.setItem(PENDING_LATEST_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingCheckoutSession(
  invoiceId?: string | null
): PendingCheckoutSession | null {
  const candidates: Array<string | null> = [];
  try {
    if (invoiceId) {
      candidates.push(localStorage.getItem(`${PENDING_PREFIX}${invoiceId}`));
    }
    candidates.push(localStorage.getItem(PENDING_LATEST_KEY));
    candidates.push(localStorage.getItem(LEGACY_PENDING_KEY));
  } catch {
    // Ignore storage errors
  }
  try {
    candidates.push(sessionStorage.getItem(PENDING_LATEST_KEY));
    candidates.push(sessionStorage.getItem(LEGACY_PENDING_KEY));
  } catch {
    // Ignore storage errors
  }

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Partial<PendingCheckoutSession>;
      if (!parsed.sessionId) continue;
      if (parsed.createdAt && Date.now() - parsed.createdAt > PENDING_TTL_MS) continue;
      if (invoiceId && parsed.invoiceId && parsed.invoiceId !== invoiceId) continue;
      return {
        sessionId: parsed.sessionId,
        invoiceId: parsed.invoiceId || invoiceId || '',
        referenceNumber: parsed.referenceNumber || '',
        provider: parsed.provider,
        createdAt: parsed.createdAt || Date.now(),
      };
    } catch {
      // Ignore malformed JSON
    }
  }
  return null;
}

export function clearPendingCheckoutSession(invoiceId?: string | null): void {
  try {
    if (invoiceId) {
      localStorage.removeItem(`${PENDING_PREFIX}${invoiceId}`);
    }
    localStorage.removeItem(PENDING_LATEST_KEY);
    localStorage.removeItem(LEGACY_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    sessionStorage.removeItem(PENDING_LATEST_KEY);
    sessionStorage.removeItem(LEGACY_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

// Backwards-compatible aliases
export const savePendingPayMongoSession = savePendingCheckoutSession;
export const loadPendingPayMongoSession = loadPendingCheckoutSession;
export const clearPendingPayMongoSession = clearPendingCheckoutSession;

function buildApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (PAYMENT_API_KEY) {
    headers.Authorization = `Bearer ${PAYMENT_API_KEY}`;
  }
  return headers;
}

function resolveApiBase(): string | null {
  if (EXPLICIT_PAYMENT_API_URL) return EXPLICIT_PAYMENT_API_URL;
  if (sameOriginApiDetected) return '';
  return null;
}

/**
 * Checks whether either the configured external payment API (VITE_PAYMENT_API_URL)
 * OR the built-in API routes (/api/payments/* via Vite dev middleware or Vercel) are reachable.
 */
export async function checkPaymentApiHealth(): Promise<PaymentApiHealth> {
  const baseUrl = EXPLICIT_PAYMENT_API_URL || '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${baseUrl}/api/payments/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      if (!EXPLICIT_PAYMENT_API_URL) sameOriginApiDetected = false;
      return { reachable: false };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!EXPLICIT_PAYMENT_API_URL) sameOriginApiDetected = false;
      return { reachable: false };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      service?: string;
      gateway_provider?: PaymentGatewayProvider | null;
      gateway_enabled?: boolean;
      gateway_mode?: 'test' | 'live' | null;
      gateway_channels?: PaymentChannel[];
      xendit_enabled?: boolean;
      xendit_mode?: 'test' | 'live' | null;
      paymongo_enabled?: boolean;
      paymongo_mode?: 'test' | 'live' | null;
      paymongo_channels?: PaymentChannel[];
      webhook_configured?: boolean;
      server_sync_enabled?: boolean;
    };
    const ok = Boolean(data.ok);
    if (!EXPLICIT_PAYMENT_API_URL) sameOriginApiDetected = ok;

    const gatewayProvider: PaymentGatewayProvider | null =
      data.gateway_provider ??
      (data.xendit_enabled ? 'xendit' : data.paymongo_enabled ? 'paymongo' : null);
    const gatewayEnabled = Boolean(
      data.gateway_enabled ?? data.xendit_enabled ?? data.paymongo_enabled
    );
    const gatewayMode = data.gateway_mode ?? data.xendit_mode ?? data.paymongo_mode ?? null;
    const channels = Array.isArray(data.gateway_channels)
      ? data.gateway_channels
      : Array.isArray(data.paymongo_channels)
        ? data.paymongo_channels
        : ONLINE_PAYMENT_CHANNELS.map((c) => c.id);

    return {
      reachable: ok,
      service: data.service,
      gateway_provider: gatewayProvider,
      gateway_enabled: gatewayEnabled,
      gateway_mode: gatewayMode,
      gateway_channels: channels,
      xendit_enabled: Boolean(data.xendit_enabled),
      xendit_mode: data.xendit_mode ?? null,
      paymongo_enabled: Boolean(data.paymongo_enabled),
      paymongo_mode: data.paymongo_mode ?? null,
      paymongo_channels: channels,
      webhook_configured: Boolean(data.webhook_configured),
      server_sync_enabled: Boolean(data.server_sync_enabled),
    };
  } catch {
    if (!EXPLICIT_PAYMENT_API_URL) sameOriginApiDetected = false;
    return { reachable: false };
  }
}

/**
 * Processes an online hosted checkout (Xendit or PayMongo) or manual Cash payment:
 * 1) Explicit VITE_PAYMENT_API_URL (if configured), or
 * 2) Built-in /api/payments/charge (Vite dev middleware locally, Vercel Serverless in production), or
 * 3) Direct in-app fallback for manual Cash / offline GCash when no payment API is running.
 */
export async function processPaymentViaApi(
  payload: PaymentChargeRequest
): Promise<PaymentChargeResponse> {
  if (payload.gcash_mobile?.trim()) {
    const cleaned = payload.gcash_mobile.replace(/[\s-]/g, '');
    if (!/^(\+?63|0)9\d{9}$/.test(cleaned)) {
      throw new Error('Please enter a valid PH mobile number (e.g., 09171234567).');
    }
  }

  // Probe same-origin API once if not yet checked
  if (!EXPLICIT_PAYMENT_API_URL && sameOriginApiDetected === null) {
    await checkPaymentApiHealth();
  }

  const baseUrl = resolveApiBase();

  if (baseUrl !== null) {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/payments/charge`, {
        method: 'POST',
        headers: buildApiHeaders(),
        body: JSON.stringify({
          ...payload,
          currency: payload.currency ?? 'PHP',
        }),
      });
    } catch {
      throw new Error(
        `Could not reach Payment API server${baseUrl ? ` at ${baseUrl}` : ''}. Verify the server is running.`
      );
    }

    const data = (await response.json().catch(() => ({}))) as Partial<PaymentChargeResponse> & {
      error?: string;
    };

    if (!response.ok || !data.success) {
      throw new Error(data.error || `Payment server returned HTTP ${response.status}.`);
    }

    return {
      success: true,
      transaction_id: data.transaction_id || `TXN-${Date.now()}`,
      reference_number:
        data.reference_number || payload.gcash_reference || payload.cash_receipt_no || 'PAID',
      method: data.method || payload.method,
      status: data.status === 'pending_checkout' ? 'pending_checkout' : 'paid',
      paid_at: data.paid_at || new Date().toISOString(),
      provider: data.provider,
      payment_method_types: data.payment_method_types,
      checkout_session_id: data.checkout_session_id,
      checkout_url: data.checkout_url,
      via_external_api: true,
    };
  }

  // If no backend Payment API is reachable, online-only channels cannot open hosted checkout
  if (payload.method !== 'cash' && payload.method !== 'gcash') {
    throw new Error(
      'Payment API server is unreachable. Run `npm run dev` (or deploy to Vercel) with XENDIT_SECRET_KEY configured.'
    );
  }

  if (payload.method === 'gcash' && !payload.gcash_mobile?.trim()) {
    throw new Error('Please enter a valid PH GCash mobile number (e.g., 09171234567).');
  }

  // Direct local/Supabase fallback for Cash or offline GCash recording
  const randomCode = Math.random().toString(36).slice(2, 8).toUpperCase();
  const transaction_id = `TXN-${payload.method.toUpperCase()}-${Date.now().toString().slice(-6)}-${randomCode}`;
  const reference_number =
    payload.method === 'gcash'
      ? payload.gcash_reference?.trim() || `GCASH-${randomCode}`
      : payload.cash_receipt_no?.trim() || `CASH-OR-${randomCode}`;

  return {
    success: true,
    transaction_id,
    reference_number,
    method: payload.method,
    status: 'paid',
    paid_at: new Date().toISOString(),
    provider: 'standard',
    via_external_api: false,
  };
}

/**
 * Verifies a completed Xendit Invoice or PayMongo Checkout Session after redirect back to /invoices.
 */
export async function verifyGatewayCheckout(
  sessionId: string,
  invoiceId?: string | null,
  provider?: PaymentGatewayProvider | null
): Promise<GatewayVerifyResponse> {
  const baseUrl = EXPLICIT_PAYMENT_API_URL || '';
  const query = new URLSearchParams({ session_id: sessionId });
  if (invoiceId) {
    query.set('invoice_id', invoiceId);
  }
  if (provider) {
    query.set('provider', provider);
  }

  const response = await fetch(`${baseUrl}/api/payments/verify?${query.toString()}`, {
    method: 'GET',
    headers: buildApiHeaders(),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<GatewayVerifyResponse> & {
    error?: string;
  };

  if (!response.ok || !data.success) {
    throw new Error(data.error || `Payment verification failed (HTTP ${response.status}).`);
  }

  const fallbackMethod: PaymentMethod = data.provider === 'xendit' ? 'xendit' : 'paymongo';
  return {
    success: true,
    paid: Boolean(data.paid),
    provider: data.provider,
    transaction_id: data.transaction_id || sessionId,
    reference_number: data.reference_number || `TXN-${sessionId.slice(-6).toUpperCase()}`,
    method: data.method || fallbackMethod,
    paid_at: data.paid_at || new Date().toISOString(),
    status: data.paid ? 'paid' : 'pending_checkout',
    invoice_id: data.invoice_id ?? invoiceId ?? null,
    synced_to_supabase: Boolean(data.synced_to_supabase),
  };
}

export const verifyPayMongoCheckout = verifyGatewayCheckout;
