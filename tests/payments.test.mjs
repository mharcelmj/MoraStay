import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';

process.env.XENDIT_SECRET_KEY = 'xnd_development_test_suite_key';
process.env.XENDIT_WEBHOOK_TOKEN = 'xnd_test_webhook_token_123';
process.env.PAYMONGO_SECRET_KEY = 'sk_test_suite_key_123';
process.env.PAYMONGO_WEBHOOK_SECRET = 'whsk_test_suite_secret_456';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { default: healthHandler } = await import('../api/payments/health.js');
const { default: chargeHandler } = await import('../api/payments/charge.js');
const { default: webhookHandler } = await import('../api/payments/webhook.js');
const { normalizeXenditMethod } = await import('../api/payments/_xendit.js');
const { normalizePayMongoMethod } = await import('../api/payments/_paymongo.js');

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = '';
  return {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    get statusCode() {
      return statusCode;
    },
    set statusCode(v) {
      statusCode = v;
    },
    end(chunk) {
      if (chunk) body += chunk;
    },
    result() {
      return { statusCode, headers, json: body ? JSON.parse(body) : null };
    },
  };
}

function createMockReq(method, url, rawBody = '', headers = {}) {
  const req = Readable.from(rawBody ? [Buffer.from(rawBody, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.headers = headers;
  return req;
}

test('GET /api/payments/health detects Xendit Test Mode', async () => {
  const req = createMockReq('GET', '/api/payments/health');
  const res = createMockRes();
  await healthHandler(req, res);
  const out = res.result();
  assert.equal(out.statusCode, 200);
  assert.equal(out.json.ok, true);
  assert.equal(out.json.service, 'MoraStay Payment API');
  assert.equal(out.json.gateway_provider, 'xendit');
  assert.equal(out.json.gateway_mode, 'test');
  assert.equal(out.json.webhook_configured, true);
});

test('POST /api/payments/charge confirms manual Cash payment', async () => {
  const payload = JSON.stringify({
    invoice_id: 'inv-cash-1',
    billing_month: '2026-12',
    room_number: '101',
    tenant_name: 'Juan Dela Cruz',
    tenant_email: 'juan@example.com',
    amount: 6850,
    method: 'cash',
    cash_receipt_no: 'OR-2026-01',
  });
  const req = createMockReq('POST', '/api/payments/charge', payload, {
    'content-type': 'application/json',
  });
  const res = createMockRes();
  await chargeHandler(req, res);
  const out = res.result();
  assert.equal(out.statusCode, 200);
  assert.equal(out.json.success, true);
  assert.equal(out.json.method, 'cash');
  assert.equal(out.json.reference_number, 'OR-2026-01');
  assert.equal(out.json.status, 'paid');
});

test('POST /api/payments/webhook rejects invalid Xendit callback token', async () => {
  const rawPayload = JSON.stringify({
    id: 'xnd_inv_1',
    external_id: 'crimsonstay:inv-100:ABCDEF',
    status: 'PAID',
    payment_method: 'EWALLET',
    payment_channel: 'GCASH',
  });
  const req = createMockReq('POST', '/api/payments/webhook', rawPayload, {
    'x-callback-token': 'invalid-token',
  });
  const res = createMockRes();
  await webhookHandler(req, res);
  const out = res.result();
  assert.equal(out.statusCode, 401);
  assert.equal(out.json.received, false);
});

test('POST /api/payments/webhook verifies valid Xendit token and parses GCash payment', async () => {
  const rawPayload = JSON.stringify({
    id: 'xnd_inv_2',
    external_id: 'crimsonstay:inv-200:F00BAR',
    status: 'PAID',
    amount: 5500,
    paid_amount: 5500,
    payment_method: 'EWALLET',
    payment_channel: 'GCASH',
  });
  const req = createMockReq('POST', '/api/payments/webhook', rawPayload, {
    'x-callback-token': process.env.XENDIT_WEBHOOK_TOKEN,
  });
  const res = createMockRes();
  await webhookHandler(req, res);
  const out = res.result();
  assert.equal(out.statusCode, 200);
  assert.equal(out.json.received, true);
  assert.equal(out.json.provider, 'xendit');
  assert.equal(out.json.invoice_id, 'inv-200');
  assert.equal(out.json.method, 'gcash');
});

test('POST /api/payments/webhook verifies valid PayMongo HMAC-SHA256 signature', async () => {
  const rawPayload = JSON.stringify({
    data: {
      id: 'evt_pm_1',
      attributes: {
        type: 'checkout_session.payment.paid',
        livemode: false,
        data: {
          id: 'cs_test_001',
          attributes: {
            reference_number: 'PM-REF-001',
            metadata: { invoice_id: 'inv-300' },
            payments: [
              {
                id: 'pay_test_001',
                attributes: {
                  status: 'paid',
                  amount: 685000,
                  paid_at: 1764820000,
                  source: { id: 'src_1', type: 'paymaya' },
                },
              },
            ],
          },
        },
      },
    },
  });
  const ts = '1764820005';
  const sig = crypto
    .createHmac('sha256', process.env.PAYMONGO_WEBHOOK_SECRET)
    .update(`${ts}.${rawPayload}`)
    .digest('hex');

  const req = createMockReq('POST', '/api/payments/webhook', rawPayload, {
    'paymongo-signature': `t=${ts},te=${sig},li=`,
  });
  const res = createMockRes();
  await webhookHandler(req, res);
  const out = res.result();
  assert.equal(out.statusCode, 200);
  assert.equal(out.json.provider, 'paymongo');
  assert.equal(out.json.invoice_id, 'inv-300');
  assert.equal(out.json.method, 'paymaya');
});

test('gateway channel normalizers map PH channels accurately', () => {
  assert.equal(normalizeXenditMethod('GCASH', 'EWALLET'), 'gcash');
  assert.equal(normalizeXenditMethod('PAYMAYA', 'EWALLET'), 'paymaya');
  assert.equal(normalizeXenditMethod('GRABPAY', 'EWALLET'), 'grab_pay');
  assert.equal(normalizeXenditMethod('QRPH', 'QR_CODE'), 'qrph');
  assert.equal(normalizeXenditMethod('VISA', 'CREDIT_CARD'), 'card');
  assert.equal(normalizePayMongoMethod('gcash'), 'gcash');
  assert.equal(normalizePayMongoMethod('paymaya'), 'paymaya');
  assert.equal(normalizePayMongoMethod('qrph'), 'qrph');
});
