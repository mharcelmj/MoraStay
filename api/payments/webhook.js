/**
 * Unified Payment Webhook Endpoint: POST /api/payments/webhook
 *
 * Automatically handles webhooks from BOTH:
 * 1) Xendit Invoice Callback (`x-callback-token` header)
 *    Configure in Xendit Dashboard -> Settings -> Webhooks -> Invoices paid:
 *      URL: https://<your-domain>/api/payments/webhook
 *    Requires XENDIT_WEBHOOK_TOKEN.
 *
 * 2) PayMongo Webhook (`Paymongo-Signature` header)
 *    Configure in PayMongo Dashboard -> Developers -> Webhooks:
 *      URL: https://<your-domain>/api/payments/webhook
 *      Events: checkout_session.payment.paid
 *    Requires PAYMONGO_WEBHOOK_SECRET (whsk_...).
 *
 * Uses SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to settle invoices server-side
 * even if the tenant closes their browser before returning to /invoices.
 */
import {
  extractCheckoutSettlement,
  getPayMongoConfig,
  readRawBody,
  sendJson,
  setCorsHeaders,
  syncPaidInvoiceToSupabase,
  verifyPayMongoWebhookSignature,
} from './_paymongo.js';
import {
  extractXenditSettlement,
  verifyXenditWebhookToken,
} from './_xendit.js';

// Disable automatic body parsing on Vercel so signature verification uses exact raw bytes
export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  setCorsHeaders(res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { received: false, error: 'Method not allowed' }, 'POST, OPTIONS');
  }

  try {
    const rawBody = await readRawBody(req);
    if (!rawBody) {
      return sendJson(res, 400, { received: false, error: 'Empty webhook payload.' }, 'POST, OPTIONS');
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return sendJson(res, 400, { received: false, error: 'Invalid JSON payload.' }, 'POST, OPTIONS');
    }

    const xenditTokenHeader =
      req.headers?.['x-callback-token'] || req.headers?.['X-Callback-Token'] || '';
    const paymongoSigHeader =
      req.headers?.['paymongo-signature'] || req.headers?.['Paymongo-Signature'] || '';

    const pmConfig = getPayMongoConfig();

    // -------------------------------------------------------------------------
    // 1. Xendit Invoice Webhook (`x-callback-token`)
    // -------------------------------------------------------------------------
    if (xenditTokenHeader || (!paymongoSigHeader && payload?.external_id)) {
      const check = verifyXenditWebhookToken(xenditTokenHeader);
      if (!check.valid) {
        return sendJson(
          res,
          401,
          { received: false, provider: 'xendit', error: check.reason || 'Invalid callback token.' },
          'POST, OPTIONS'
        );
      }

      const settlement = extractXenditSettlement(payload);
      if (!settlement.paid) {
        return sendJson(
          res,
          200,
          {
            received: true,
            provider: 'xendit',
            ignored: true,
            status: payload?.status || 'UNKNOWN',
          },
          'POST, OPTIONS'
        );
      }

      if (!settlement.invoice_id) {
        return sendJson(
          res,
          200,
          {
            received: true,
            provider: 'xendit',
            ignored: true,
            reason: 'No CrimsonStay invoice_id found in Xendit invoice metadata or external_id.',
          },
          'POST, OPTIONS'
        );
      }

      if (!pmConfig.serverSyncEnabled) {
        console.warn(
          '[Xendit Webhook] Verified payment for invoice',
          settlement.invoice_id,
          'but SUPABASE_SERVICE_ROLE_KEY is not configured; skipping DB update.'
        );
        return sendJson(
          res,
          200,
          {
            received: true,
            provider: 'xendit',
            synced: false,
            reason: 'SUPABASE_SERVICE_ROLE_KEY not configured on server.',
            invoice_id: settlement.invoice_id,
            transaction_id: settlement.transaction_id,
            method: settlement.method,
          },
          'POST, OPTIONS'
        );
      }

      const syncResult = await syncPaidInvoiceToSupabase({
        invoiceId: settlement.invoice_id,
        method: settlement.method,
        transactionId: settlement.transaction_id,
        referenceNumber: settlement.reference_number,
        paidAt: settlement.paid_at,
      });

      return sendJson(
        res,
        200,
        {
          received: true,
          provider: 'xendit',
          invoice_id: settlement.invoice_id,
          transaction_id: settlement.transaction_id,
          method: settlement.method,
          synced: syncResult.synced,
          updated_rows: syncResult.updatedCount ?? 0,
        },
        'POST, OPTIONS'
      );
    }

    // -------------------------------------------------------------------------
    // 2. PayMongo Webhook (`Paymongo-Signature`)
    // -------------------------------------------------------------------------
    const eventAttrs = payload?.data?.attributes || {};
    const eventType = eventAttrs.type || '';
    const livemode = typeof eventAttrs.livemode === 'boolean' ? eventAttrs.livemode : undefined;

    const verification = verifyPayMongoWebhookSignature(rawBody, paymongoSigHeader, livemode);
    if (!verification.valid) {
      return sendJson(
        res,
        401,
        {
          received: false,
          provider: 'paymongo',
          error: verification.reason || 'Invalid webhook signature.',
        },
        'POST, OPTIONS'
      );
    }

    if (eventType === 'checkout_session.payment.paid') {
      const sessionData = eventAttrs.data;
      const settlement = extractCheckoutSettlement(sessionData);

      if (!settlement.invoice_id) {
        return sendJson(
          res,
          200,
          {
            received: true,
            provider: 'paymongo',
            ignored: true,
            reason: 'No invoice_id in checkout session metadata.',
            event_type: eventType,
          },
          'POST, OPTIONS'
        );
      }

      if (!pmConfig.serverSyncEnabled) {
        console.warn(
          '[PayMongo Webhook] Verified payment for invoice',
          settlement.invoice_id,
          'but SUPABASE_SERVICE_ROLE_KEY is not configured; skipping DB update.'
        );
        return sendJson(
          res,
          200,
          {
            received: true,
            provider: 'paymongo',
            synced: false,
            reason: 'SUPABASE_SERVICE_ROLE_KEY not configured on server.',
            invoice_id: settlement.invoice_id,
            transaction_id: settlement.transaction_id,
            method: settlement.method,
          },
          'POST, OPTIONS'
        );
      }

      const syncResult = await syncPaidInvoiceToSupabase({
        invoiceId: settlement.invoice_id,
        method: settlement.method,
        transactionId: settlement.transaction_id,
        referenceNumber: settlement.reference_number,
        paidAt: settlement.paid_at,
      });

      return sendJson(
        res,
        200,
        {
          received: true,
          provider: 'paymongo',
          event_type: eventType,
          invoice_id: settlement.invoice_id,
          transaction_id: settlement.transaction_id,
          method: settlement.method,
          synced: syncResult.synced,
          updated_rows: syncResult.updatedCount ?? 0,
        },
        'POST, OPTIONS'
      );
    }

    return sendJson(
      res,
      200,
      {
        received: true,
        provider: 'paymongo',
        ignored: true,
        event_type: eventType,
      },
      'POST, OPTIONS'
    );
  } catch (err) {
    console.error('[Payment Webhook] Processing error:', err);
    return sendJson(
      res,
      500,
      {
        received: false,
        error: err instanceof Error ? err.message : 'Webhook processing failed.',
      },
      'POST, OPTIONS'
    );
  }
}
