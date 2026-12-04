import type {
  ConditionGrade,
  InspectionStatus,
  PaymentMethod,
  TicketPriority,
} from '../types/database';

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiMonitoringRisk {
  severity: 'high' | 'medium' | 'low';
  category: 'Billing' | 'Maintenance' | 'Occupancy' | 'Safety' | 'Community';
  title: string;
  detail: string;
  action: string;
}

export interface AiMonitoringReport {
  health_score: number;
  status_label: 'Excellent' | 'Good' | 'Needs Attention' | 'Critical' | string;
  headline: string;
  risks: AiMonitoringRisk[];
  highlights: string[];
  next_actions: string[];
  generated_at?: string;
  model?: string;
}

export interface ReceiptAnalysisResult {
  payment_method: PaymentMethod;
  reference_number: string;
  amount_detected: number | null;
  payment_date: string | null;
  sender_or_mobile: string;
  amount_matches: boolean | null;
  summary: string;
  warning: string | null;
}

export interface MaintenanceAnalysisResult {
  title: string;
  description: string;
  priority: TicketPriority;
  category: string;
  safety_tip: string;
  summary: string;
}

export interface InspectionAnalysisResult {
  cleanliness_rating: number;
  plumbing_condition: ConditionGrade;
  electrical_condition: ConditionGrade;
  furniture_condition: ConditionGrade;
  overall_status: InspectionStatus;
  notes: string;
  summary: string;
}

async function postAiJson<T>(endpoint: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
  } & T;

  if (!response.ok || !data.ok) {
    throw new Error(
      data.error ||
        `AI service unavailable (HTTP ${response.status}). Ensure GEMINI_API_KEY is set in .env.local or Vercel Environment Variables.`
    );
  }

  return data;
}

/** Component 1: AI Management Assistant */
export async function askAiAssistant(params: {
  message: string;
  history: AiChatTurn[];
  role: 'admin' | 'tenant';
  userName: string;
  context: Record<string, unknown>;
}): Promise<{ reply: string; model: string }> {
  const data = await postAiJson<{ reply: string; model: string }>('/api/ai/assistant', params);
  return { reply: data.reply, model: data.model };
}

/** Component 2: AI Monitoring */
export async function runAiPropertyMonitor(
  snapshot: Record<string, unknown>
): Promise<AiMonitoringReport> {
  const data = await postAiJson<{
    report: AiMonitoringReport;
    model?: string;
    generated_at?: string;
  }>('/api/ai/monitor', { snapshot });

  return {
    ...data.report,
    model: data.model,
    generated_at: data.generated_at,
  };
}

/** Component 3: AI Document & Image Analyzer */
export async function analyzeReceiptImage(params: {
  imageBase64: string;
  mimeType: string;
  expectedAmount?: number;
}): Promise<ReceiptAnalysisResult> {
  const data = await postAiJson<{ result: ReceiptAnalysisResult }>('/api/ai/analyze', {
    mode: 'receipt',
    ...params,
  });
  return data.result;
}

export async function analyzeMaintenancePhoto(params: {
  imageBase64: string;
  mimeType: string;
  roomNumber?: string;
  notes?: string;
}): Promise<MaintenanceAnalysisResult> {
  const data = await postAiJson<{ result: MaintenanceAnalysisResult }>('/api/ai/analyze', {
    mode: 'maintenance',
    ...params,
  });
  return data.result;
}

export async function analyzeInspectionPhoto(params: {
  imageBase64: string;
  mimeType: string;
  roomNumber?: string;
}): Promise<InspectionAnalysisResult> {
  const data = await postAiJson<{ result: InspectionAnalysisResult }>('/api/ai/analyze', {
    mode: 'inspection',
    ...params,
  });
  return data.result;
}

/**
 * Resizes and converts a user-selected image File into a clean JPEG/PNG base64 payload
 * suitable for fast Gemini Vision analysis.
 */
export function prepareImageForAi(
  file: File,
  maxDimension = 1280
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const originalDataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const base64 = originalDataUrl.split(',')[1] || '';
          resolve({ dataUrl: originalDataUrl, base64, mimeType: file.type });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, 0.85);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, base64, mimeType });
      };
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
