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
    const mode = body.mode;
    const rawImage = String(body.imageBase64 || '').trim();
    const mimeType = String(body.mimeType || 'image/jpeg').trim();

    if (!['receipt', 'maintenance', 'inspection'].includes(mode)) {
      return sendJson(res, 400, {
        ok: false,
        error: 'mode must be one of: receipt, maintenance, inspection.',
      });
    }
    if (!rawImage) {
      return sendJson(res, 400, { ok: false, error: 'Please upload an image to analyze.' });
    }

    // Strip optional data URL prefix (e.g. data:image/png;base64,...)
    const base64Data = rawImage.includes(',') ? rawImage.split(',')[1] : rawImage;

    let systemInstruction = '';
    let userPrompt = '';

    if (mode === 'receipt') {
      const expectedAmount =
        body.expectedAmount !== undefined && body.expectedAmount !== null
          ? Number(body.expectedAmount)
          : null;
      systemInstruction = [
        'You are the MoraStay AI Document Analyzer specializing in Philippine GCash screenshots, bank transfers, and paper cash Official Receipts.',
        'Carefully extract payment details from the uploaded image and return ONLY valid JSON:',
        '{',
        '  "payment_method": "gcash" | "cash",',
        '  "reference_number": "extracted reference/OR number string or empty string if unreadable",',
        '  "amount_detected": number or null,',
        '  "payment_date": "YYYY-MM-DD or readable date string or null",',
        '  "sender_or_mobile": "extracted mobile number (e.g. 0917...) or payer name or empty string",',
        '  "amount_matches": boolean or null,',
        '  "summary": "1 concise sentence confirming what was read from the receipt",',
        '  "warning": "null or short warning string if amount mismatches, image is blurry, or does not look like a receipt"',
        '}',
      ].join('\n');
      userPrompt =
        expectedAmount !== null
          ? `Analyze this payment receipt image. Expected invoice amount is PHP ${expectedAmount.toFixed(
              2
            )}. Compare the detected amount against the expected amount and set amount_matches accurately.`
          : 'Analyze this payment receipt image and extract the reference number, method, amount, and date.';
    } else if (mode === 'maintenance') {
      const roomNumber = body.roomNumber ? `Room ${body.roomNumber}` : 'a boarding house room';
      systemInstruction = [
        'You are the MoraStay AI Maintenance Image Analyzer.',
        'Inspect the uploaded repair or issue photo and return ONLY valid JSON:',
        '{',
        '  "title": "Concise 3-7 word maintenance ticket title",',
        '  "description": "Clear 1-2 sentence description of the visible issue and likely repair needed",',
        '  "priority": "low" | "medium" | "high" | "urgent",',
        '  "category": "Plumbing" | "Electrical" | "Structural" | "Furniture" | "Appliance" | "General",',
        '  "safety_tip": "1 short practical safety precaution for the resident before repair",',
        '  "summary": "1 short sentence explaining why this priority was chosen"',
        '}',
        'Use urgent for active leaks near electricity, exposed wires, broken locks, or safety hazards; high for major leaks/outages; medium for standard fixture faults; low for minor cosmetic wear.',
      ].join('\n');
      userPrompt = `Analyze this maintenance photo taken in ${roomNumber}.${
        body.notes ? ` Resident note: ${body.notes}` : ''
      }`;
    } else {
      const roomNumber = body.roomNumber ? `Room ${body.roomNumber}` : 'the boarding house room';
      systemInstruction = [
        'You are the MoraStay AI Digital Room Inspection Analyzer.',
        'Inspect the uploaded room photo and suggest objective condition grades for the landlord to review. Return ONLY valid JSON:',
        '{',
        '  "cleanliness_rating": 1 | 2 | 3 | 4 | 5,',
        '  "plumbing_condition": "good" | "fair" | "needs_repair",',
        '  "electrical_condition": "good" | "fair" | "needs_repair",',
        '  "furniture_condition": "good" | "fair" | "needs_repair",',
        '  "overall_status": "passed" | "minor_issues" | "failed",',
        '  "notes": "Objective 2-sentence room inspection note covering visible walls, floors, lighting, cleanliness, and furniture.",',
        '  "summary": "1 concise summary sentence for the inspector"',
        '}',
        'If plumbing or electrical fixtures are not clearly visible in the photo, default them to "good" and note in notes that they should be verified physically.',
      ].join('\n');
      userPrompt = `Inspect this photo of ${roomNumber} for a digital boarding house room inspection report.`;
    }

    const { text, model } = await callGemini({
      systemInstruction,
      contents: [
        {
          role: 'user',
          parts: [
            { text: userPrompt },
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
          ],
        },
      ],
      responseMimeType: 'application/json',
      temperature: 0.2,
    });

    const result = extractJsonObject(text);
    return sendJson(res, 200, {
      ok: true,
      mode,
      result,
      model,
    });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      ok: false,
      configured: !err.notConfigured,
      error: err instanceof Error ? err.message : 'AI Image Analyzer failed.',
    });
  }
}
