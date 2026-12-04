import {
  isAuthorizedApiRequest,
  sendJson,
  setCorsHeaders,
  verifyPayMongoCheckoutSession,
} from './_paymongo.js';
import { getActiveGatewayInfo, verifyXenditInvoice } from './_xendit.js';

export default async function handler(req, res) {
  setCorsHeaders(res, 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' }, 'GET, OPTIONS');
  }

  if (!isAuthorizedApiRequest(req)) {
    return sendJson(
      res,
      401,
      { success: false, error: 'Unauthorized API key.' },
      'GET, OPTIONS'
    );
  }

  const parsedUrl = new URL(req.url || '/', `https://${req.headers?.host || 'localhost'}`);
  const sessionId =
    (typeof req.query?.session_id === 'string' && req.query.session_id) ||
    parsedUrl.searchParams.get('session_id') ||
    '';
  const invoiceId =
    (typeof req.query?.invoice_id === 'string' && req.query.invoice_id) ||
    parsedUrl.searchParams.get('invoice_id') ||
    null;
  const requestedProvider = (
    (typeof req.query?.provider === 'string' && req.query.provider) ||
    parsedUrl.searchParams.get('provider') ||
    ''
  ).toLowerCase();

  try {
    const gw = getActiveGatewayInfo();
    const isPayMongoSession = sessionId.startsWith('cs_');
    const useXendit =
      requestedProvider === 'xendit' ||
      (!isPayMongoSession && requestedProvider !== 'paymongo' && gw.provider === 'xendit');

    const verified = useXendit
      ? await verifyXenditInvoice(sessionId, invoiceId)
      : await verifyPayMongoCheckoutSession(sessionId, invoiceId);

    return sendJson(res, 200, verified, 'GET, OPTIONS');
  } catch (err) {
    return sendJson(
      res,
      400,
      {
        success: false,
        error: err instanceof Error ? err.message : 'Unable to verify payment checkout.',
      },
      'GET, OPTIONS'
    );
  }
}
