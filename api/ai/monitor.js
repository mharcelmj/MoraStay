import {
  callGemini,
  extractJsonObject,
  parseJsonBody,
  sendJson,
  setCorsHeaders,
} from './_gemini.js';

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
    const snapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : null;

    if (!snapshot) {
      return sendJson(res, 400, { ok: false, error: 'Operational snapshot is required.' });
    }

    const systemInstruction = [
      'You are the MoraStay AI Property Monitoring Engine for a Boarding House Landlord.',
      'Analyze the live JSON operational snapshot (KPIs, rooms, leases, invoices, maintenance tickets, inspections, safety checklist, trust score, quiet nudges, waitlist, reviews, suggestions).',
      'Detect concrete risks, anomalies, overdue/late billing patterns, recurring floor maintenance issues, expiring leases with waitlist demand, unverified safety items, and tenant sentiment trends.',
      'Return ONLY valid JSON matching this exact schema:',
      '{',
      '  "health_score": number (0 to 100 integer reflecting overall property operational health),',
      '  "status_label": "Excellent" | "Good" | "Needs Attention" | "Critical",',
      '  "headline": "One concise sentence summarizing current property health",',
      '  "risks": [',
      '    {',
      '      "severity": "high" | "medium" | "low",',
      '      "category": "Billing" | "Maintenance" | "Occupancy" | "Safety" | "Community",',
      '      "title": "Short alert title",',
      '      "detail": "Specific evidence citing real room numbers, counts, or PHP amounts from the snapshot",',
      '      "action": "Concrete next step for the landlord"',
      '    }',
      '  ],',
      '  "highlights": ["2 to 3 positive operational wins from the data"],',
      '  "next_actions": ["3 short, prioritized landlord tasks for today"]',
      '}',
      'Keep risks to at most 4 prioritized items. Ground every single number and room in the provided JSON—never fabricate records.',
    ].join('\n');

    const { text, model } = await callGemini({
      systemInstruction,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyze this live MoraStay property snapshot and return the JSON report:\n${JSON.stringify(
                snapshot
              ).slice(0, 16000)}`,
            },
          ],
        },
      ],
      responseMimeType: 'application/json',
      temperature: 0.25,
    });

    const parsed = extractJsonObject(text);
    return sendJson(res, 200, {
      ok: true,
      report: {
        health_score: Math.max(0, Math.min(100, Math.round(Number(parsed.health_score) || 80))),
        status_label: parsed.status_label || 'Good',
        headline: parsed.headline || 'Property operations analyzed.',
        risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 3) : [],
        next_actions: Array.isArray(parsed.next_actions) ? parsed.next_actions.slice(0, 4) : [],
      },
      model,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      configured: !err.notConfigured,
      error: err instanceof Error ? err.message : 'AI Monitoring failed.',
    });
  }
}
