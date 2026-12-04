import {
  sendJson,
  setCorsHeaders,
  SUPPORTED_PAYMENT_METHODS,
} from './_paymongo.js';
import { getActiveGatewayInfo } from './_xendit.js';

export default function handler(req, res) {
  setCorsHeaders(res, 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' }, 'GET, OPTIONS');
  }

  const gw = getActiveGatewayInfo();

  return sendJson(
    res,
    200,
    {
      ok: true,
      service: 'MoraStay Payment API',
      supported_methods: SUPPORTED_PAYMENT_METHODS,
      gateway_provider: gw.provider,
      gateway_enabled: gw.enabled,
      gateway_mode: gw.mode,
      gateway_channels: gw.channels,
      xendit_enabled: gw.xendit.enabled,
      xendit_mode: gw.xendit.mode,
      paymongo_enabled: gw.paymongo.enabled,
      paymongo_mode: gw.paymongo.mode,
      paymongo_channels: gw.channels,
      webhook_configured: gw.webhookConfigured,
      server_sync_enabled: gw.serverSyncEnabled,
      timestamp: new Date().toISOString(),
    },
    'GET, OPTIONS'
  );
}
