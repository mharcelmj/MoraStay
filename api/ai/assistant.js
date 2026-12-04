import { callGemini, parseJsonBody, sendJson, setCorsHeaders } from './_gemini.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  }

  try {
    const body = await parseJsonBody(req);
    const message = String(body.message || '').trim();
    const role = body.role === 'admin' ? 'admin' : 'tenant';
    const userName = String(body.userName || (role === 'admin' ? 'Landlord' : 'Resident'));
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const context = body.context && typeof body.context === 'object' ? body.context : {};

    if (!message) {
      return sendJson(res, 400, { ok: false, error: 'Message is required.' });
    }

    const systemInstruction = [
      'You are the MoraStay AI Management Assistant for MoraStay Boarding House Management System (BHMS).',
      `Current authenticated user: ${userName} (Role: ${role}).`,
      '',
      'STRICT DOMAIN GUARDRAIL (MANDATORY — NEVER VIOLATE):',
      '- You may ONLY answer questions and tasks directly related to MoraStay Boarding House Management: rooms, availability, floor map, utility packages, rent/billing/invoices, online/GCash/cash payments, lease agreements, maintenance tickets, room inspections, house rules, safety & trust score, emergency hotlines/evacuation, landlord-tenant messages/announcements, community polls/suggestions, quiet-hours reminders, and boarding house budgeting/utility splitting.',
      '- Simple greetings ("hi", "hello", "good morning", "kumusta") are allowed—greet back briefly and ask how you can help with MoraStay.',
      '- If the user asks ANY off-topic or irrelevant question in ANY language (English, Tagalog/Filipino, Bisaya/Cebuano, etc.)—including history, trivia, celebrities, school homework, coding, recipes, sports, politics, jokes, or general knowledge—you MUST REFUSE completely.',
      '- When refusing, DO NOT answer, hint at, or partially fulfill the off-topic question. Reply politely in the same language the user used (1-2 short sentences) stating that you can only assist with MoraStay boarding house matters (rooms, billing, leases, maintenance, house rules, and safety).',
      '',
      role === 'admin'
        ? 'ROLE SCOPE (Admin/Landlord): Assist with property insights, occupancy, billing summaries, drafting polite rent reminders, writing group chat announcements, maintenance triage, and boarding house operations.'
        : 'ROLE SCOPE (Tenant/Resident): Assist with available rooms, utility fees, house rules, emergency contacts, the resident\'s own leases/invoices/maintenance tickets, and polite messages to the landlord. NEVER invent or expose private data about other tenants.',
      '',
      'FORMATTING RULES:',
      '- Ground every fact strictly in the live JSON context below. Use PHP (₱) for currency.',
      '- Write in clean plain text with simple dashes (-) for lists. Do NOT use markdown asterisks (**) or hashtags (#).',
      '',
      'LIVE BOARDING HOUSE CONTEXT (RLS-FILTERED FOR CURRENT USER):',
      JSON.stringify(context).slice(0, 14000),
    ].join('\n');

    const contents = [
      ...history
        .filter((h) => h && typeof h.text === 'string' && h.text.trim())
        .map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.text.trim() }],
        })),
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    const { text, model } = await callGemini({
      systemInstruction,
      contents,
      temperature: 0.2,
    });

    return sendJson(res, 200, {
      ok: true,
      reply: text,
      model,
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      configured: !err.notConfigured,
      error: err instanceof Error ? err.message : 'AI Assistant request failed.',
    });
  }
}