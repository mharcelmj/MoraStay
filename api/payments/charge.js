import crypto from 'node:crypto';
import {
  createPayMongoCheckoutSession,
  isAuthorizedApiRequest,
  parseJsonBody,
  sendJson,
  setCorsHeaders,
  SUPPORTED_PAYMENT_METHODS,
} from './_paymongo.js';
import { createXenditInvoiceCheckout, getActiveGatewayInfo } from './_xendit.js';

export default async function handler(req, res) {
  setCorsHeaders(res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' }, 'POST, OPTIONS');
  }

  if (!isAuthorizedApiRequest(req)) {
    return sendJson(
      res,
      401,
      { success: false, error: 'Unauthorized API key.' },
      'POST, OPTIONS'
    );
  }

  try {
    const body = await parseJsonBody(req);
    const {
      invoice_id,
      billing_month,
      room_number,
      tenant_name,
      tenant_email,
      amount,
      currency = 'PHP',
      method,
      payment_method_types,
      gcash_mobile,
      gcash_reference,
      cash_receipt_no,
      cash_received_by,
      return_url,
      notes,
    } = body;

    if (!invoice_id || !amount || Number(amount) <= 0) {
      return sendJson(
        res,
        400,
        {
          success: false,
          error: 'invoice_id and a positive amount are required.',
        },
        'POST, OPTIONS'
      );
    }

    if (!SUPPORTED_PAYMENT_METHODS.includes(method)) {
      return sendJson(
        res,
        400,
        {
          success: false,
          error: `Unsupported payment method "${method}".`,
        },
        'POST, OPTIONS'
      );
    }

    const gw = getActiveGatewayInfo();
    const isOnlineMethod = method !== 'cash';

    // Validate PH mobile number if provided, or when recording manual GCash without an online gateway
    if (isOnlineMethod && gcash_mobile) {
      const cleanedMobile = String(gcash_mobile).replace(/[\s-]/g, '');
      if (cleanedMobile && !/^(\+?63|0)9\d{9}$/.test(cleanedMobile)) {
        return sendJson(
          res,
          400,
          {
            success: false,
            error: 'Enter a valid Philippine mobile number (e.g., 09171234567).',
          },
          'POST, OPTIONS'
        );
      }
    }

    if (method === 'gcash' && !gw.enabled) {
      const cleanedMobile = String(gcash_mobile || '').replace(/[\s-]/g, '');
      if (!cleanedMobile) {
        return sendJson(
          res,
          400,
          {
            success: false,
            error: 'Enter a valid Philippine GCash mobile number (e.g., 09171234567).',
          },
          'POST, OPTIONS'
        );
      }
    }

    const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const prefix = gw.provider === 'xendit' ? 'XND' : 'PM';
    const reference_number =
      method === 'cash'
        ? String(cash_receipt_no || '').trim() || `CASH-OR-${shortCode}`
        : String(gcash_reference || '').trim() ||
          `${prefix}-${method.toUpperCase()}-${shortCode}${Date.now().toString().slice(-4)}`;

    // Online Hosted Checkout via active gateway (Xendit or PayMongo)
    if (isOnlineMethod) {
      if (!gw.enabled && method !== 'gcash') {
        return sendJson(
          res,
          503,
          {
            success: false,
            error:
              'Online payment gateway is not configured. Add XENDIT_SECRET_KEY (or PAYMONGO_SECRET_KEY) to .env.local or Vercel Environment Variables.',
          },
          'POST, OPTIONS'
        );
      }

      if (gw.enabled) {
        const host = req.headers?.host || 'localhost:5173';
        const proto =
          req.headers?.['x-forwarded-proto'] || (host.includes('localhost') ? 'http' : 'https');
        const resolvedReturnUrl =
          typeof return_url === 'string' && /^https?:\/\//i.test(return_url)
            ? return_url.split('?')[0]
            : `${proto}://${host}/invoices`;

        if (gw.provider === 'xendit') {
          const checkout = await createXenditInvoiceCheckout({
            invoice_id,
            billing_month,
            room_number,
            tenant_name,
            tenant_email,
            phone: gcash_mobile,
            amount,
            method,
            payment_method_types,
            reference_number,
            return_url: resolvedReturnUrl,
            notes,
          });

          return sendJson(
            res,
            200,
            {
              success: true,
              provider: 'xendit',
              status: 'pending_checkout',
              method,
              payment_method_types: checkout.payment_method_types,
              checkout_session_id: checkout.checkout_session_id,
              checkout_url: checkout.checkout_url,
              transaction_id: checkout.checkout_session_id,
              reference_number: checkout.reference_number,
              paid_at: new Date().toISOString(),
            },
            'POST, OPTIONS'
          );
        }

        const checkout = await createPayMongoCheckoutSession({
          invoice_id,
          billing_month,
          room_number,
          tenant_name,
          tenant_email,
          phone: gcash_mobile,
          amount,
          method,
          payment_method_types,
          reference_number,
          return_url: resolvedReturnUrl,
          notes,
        });

        return sendJson(
          res,
          200,
          {
            success: true,
            provider: 'paymongo',
            status: 'pending_checkout',
            method,
            payment_method_types: checkout.payment_method_types,
            checkout_session_id: checkout.checkout_session_id,
            checkout_url: checkout.checkout_url,
            transaction_id: checkout.checkout_session_id,
            reference_number: checkout.reference_number,
            paid_at: new Date().toISOString(),
          },
          'POST, OPTIONS'
        );
      }
    }

    // Standard direct confirmation (Cash, or fallback manual GCash when no gateway key is configured)
    const transaction_id = `TXN-${method.toUpperCase()}-${Date.now().toString().slice(-6)}-${shortCode}`;
    return sendJson(
      res,
      200,
      {
        success: true,
        provider: 'standard',
        transaction_id,
        reference_number,
        invoice_id,
        billing_month: billing_month || null,
        room_number: room_number || null,
        tenant_name: tenant_name || null,
        amount: Number(amount),
        currency,
        method,
        gcash_mobile: method === 'gcash' ? gcash_mobile || null : null,
        cash_received_by: method === 'cash' ? cash_received_by || 'Front Desk' : null,
        notes: notes || null,
        status: 'paid',
        paid_at: new Date().toISOString(),
      },
      'POST, OPTIONS'
    );
  } catch (err) {
    return sendJson(
      res,
      400,
      {
        success: false,
        error: err instanceof Error ? err.message : 'Unable to process payment.',
      },
      'POST, OPTIONS'
    );
  }
}
