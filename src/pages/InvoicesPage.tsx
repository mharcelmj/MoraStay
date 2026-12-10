import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Loader2,
  Plus,
  Printer,
  ReceiptText,
  ScanLine,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  createInvoice,
  deleteInvoice,
  fetchInvoices,
  fetchLeases,
  fetchRoomsWithUtilities,
  updateInvoice,
} from '../lib/api';
import {
  analyzeReceiptImage,
  prepareImageForAi,
  type ReceiptAnalysisResult,
} from '../lib/aiApi';
import {
  checkPaymentApiHealth,
  clearPendingCheckoutSession,
  formatGatewayProviderLabel,
  formatPaymentMethodLabel,
  isExternalPaymentApiConfigured,
  loadPendingCheckoutSession,
  ONLINE_PAYMENT_CHANNELS,
  paymentApiBaseUrl,
  processPaymentViaApi,
  savePendingCheckoutSession,
  verifyGatewayCheckout,
  type PaymentChannel,
  type PaymentGatewayProvider,
} from '../lib/paymentApi';
import {
  buildCsv,
  formatCurrency,
  formatDate,
  getCurrentBillingMonth,
  getDefaultDueDateForMonth,
  getTodayIsoDate,
} from '../lib/format';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useLiveSync } from '../hooks/useLiveSync';
import type {
  InvoiceDetail,
  InvoiceStatus,
  Lease,
  PaymentMethod,
  RoomWithUtilities,
} from '../types/database';

export function InvoicesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [invoices, setInvoices] = useState<InvoiceDetail[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');

  // External Payment API & Online Gateway (Xendit / PayMongo) Health Indicator
  const [apiStatus, setApiStatus] = useState<'checking' | 'connected' | 'offline' | 'unconfigured'>(
    isExternalPaymentApiConfigured ? 'checking' : 'unconfigured'
  );
  const [gatewayProvider, setGatewayProvider] = useState<PaymentGatewayProvider | null>(null);
  const [gatewayMode, setGatewayMode] = useState<'test' | 'live' | null>(null);
  const [gatewayChannels, setGatewayChannels] = useState<PaymentChannel[]>(
    ONLINE_PAYMENT_CHANNELS.map((c) => c.id)
  );
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [verifyingCheckout, setVerifyingCheckout] = useState(false);

  const gatewayLabel = formatGatewayProviderLabel(gatewayProvider);
  const isOnlineGatewayEnabled = Boolean(gatewayProvider && gatewayMode);

  // Create / Edit Modal (Admin)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceDetail | null>(null);
  const [form, setForm] = useState({
    lease_id: '',
    billing_month: getCurrentBillingMonth(),
    due_date: '2026-12-05',
    rent_amount: 5500,
    utilities_amount: 1350,
    status: 'unpaid' as InvoiceStatus,
    payment_method: 'gcash' as PaymentMethod,
    payment_reference: '',
  });
  const [saving, setSaving] = useState(false);

  // Unified Payment Modal (Xendit/PayMongo Online Checkout or Manual Cash)
  const [payTarget, setPayTarget] = useState<InvoiceDetail | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('xendit');
  const [channelChoice, setChannelChoice] = useState<'all' | PaymentChannel>('all');
  const [gcashMobile, setGcashMobile] = useState('');
  const [gcashReference, setGcashReference] = useState('');
  const [cashReceiptNo, setCashReceiptNo] = useState('');
  const [cashReceivedBy, setCashReceivedBy] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [receiptScan, setReceiptScan] = useState<ReceiptAnalysisResult | null>(null);

  const handleAnalyzeReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !payTarget) return;
    setScanningReceipt(true);
    setReceiptScan(null);
    try {
      const prepared = await prepareImageForAi(file);
      const result = await analyzeReceiptImage({
        imageBase64: prepared.base64,
        mimeType: prepared.mimeType,
        expectedAmount: payTarget.total_amount,
      });
      setReceiptScan(result);
      if (result.payment_method === 'cash') {
        setPayMethod('cash');
        if (result.reference_number) setCashReceiptNo(result.reference_number);
      } else {
        setPayMethod(gatewayProvider ?? 'gcash');
        if (result.reference_number) setGcashReference(result.reference_number);
        if (
          result.sender_or_mobile &&
          /^(\+?63|0)9\d{9}$/.test(result.sender_or_mobile.replace(/[\s-]/g, ''))
        ) {
          setGcashMobile(result.sender_or_mobile);
        }
      }
      showToast('Receipt scanned by Gemini AI — review the pre-filled details.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not scan receipt image.', 'error');
    } finally {
      setScanningReceipt(false);
    }
  };

  // Delete Confirmation & Printable Receipt Modal
  const [deleteTarget, setDeleteTarget] = useState<InvoiceDetail | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<InvoiceDetail | null>(null);

  const handlePrintReceipt = (inv: InvoiceDetail) => {
    const popup = window.open('', '_blank', 'width=640,height=760');
    if (!popup) {
      window.print();
      return;
    }
    const safe = (v: string) =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    popup.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MoraStay Official Receipt — ${safe(inv.billing_month)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1f1212; padding: 32px; max-width: 560px; margin: 0 auto; }
    .header { border-bottom: 2px solid #991b1b; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; }
    .brand { font-size: 22px; font-weight: 800; color: #7f1d1d; }
    .badge { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; font-size: 13px; margin-bottom: 20px; }
    .label { color: #7c5a5a; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .val { font-weight: 600; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; }
    td { padding: 10px 4px; border-bottom: 1px solid #f0e0e0; }
    .amt { text-align: right; font-weight: 600; }
    .total td { border-top: 2px solid #1f1212; border-bottom: none; font-size: 16px; font-weight: 800; color: #991b1b; padding-top: 14px; }
    .footer { margin-top: 28px; font-size: 11px; color: #7c5a5a; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div style="display:flex;align-items:center;gap:12px;">
      <img src="${window.location.origin}/morastay-logo.jpg" alt="MoraStay logo" style="width:44px;height:44px;border-radius:10px;object-fit:cover;border:1px solid #ecd6d6;" />
      <div>
        <div class="brand">MoraStay</div>
        <div style="font-size:12px;color:#6b4b4b;">Boarding House Official Payment Receipt</div>
      </div>
    </div>
    <span class="badge">PAID</span>
  </div>
  <div class="grid">
    <div><div class="label">Tenant</div><div class="val">${safe(inv.tenant_name)}</div></div>
    <div><div class="label">Room</div><div class="val">Room ${safe(inv.room_number)}</div></div>
    <div><div class="label">Billing Month</div><div class="val">${safe(inv.billing_month)}</div></div>
    <div><div class="label">Paid On</div><div class="val">${safe(formatDate(inv.paid_at))}</div></div>
    <div><div class="label">Payment Method</div><div class="val">${safe(formatPaymentMethodLabel(inv.payment_method))}</div></div>
    <div><div class="label">Reference No.</div><div class="val">${safe(inv.payment_reference || '—')}</div></div>
  </div>
  <table>
    <tr><td>Monthly Room Rent</td><td class="amt">${safe(formatCurrency(inv.rent_amount))}</td></tr>
    <tr><td>Assigned Room Utilities</td><td class="amt">${safe(formatCurrency(inv.utilities_amount))}</td></tr>
    <tr class="total"><td>Total Amount Paid</td><td class="amt">${safe(formatCurrency(inv.total_amount))}</td></tr>
  </table>
  <div style="font-size:11px;color:#6b4b4b;">Transaction ID: ${safe(inv.payment_transaction_id || inv.id)}</div>
  <div class="footer">Generated by MoraStay Boarding House Management System</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
    popup.document.close();
  };

  const refreshPaymentApiHealth = useCallback(async () => {
    const res = await checkPaymentApiHealth();
    if (res.reachable) {
      setApiStatus('connected');
      setGatewayProvider(res.gateway_enabled ? res.gateway_provider ?? null : null);
      setGatewayMode(res.gateway_enabled ? res.gateway_mode ?? 'test' : null);
      if (res.gateway_channels && res.gateway_channels.length > 0) {
        setGatewayChannels(res.gateway_channels);
      }
      setWebhookConfigured(Boolean(res.webhook_configured));
    } else {
      setApiStatus(isExternalPaymentApiConfigured ? 'offline' : 'unconfigured');
      setGatewayProvider(null);
      setGatewayMode(null);
      setWebhookConfigured(false);
    }
    return res;
  }, []);

  useEffect(() => {
    refreshPaymentApiHealth();
  }, [refreshPaymentApiHealth]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [invRows, leaseRows, roomRows] = await Promise.all([
          fetchInvoices(user, { search, status: statusFilter, method: methodFilter }),
          isAdmin ? fetchLeases(user, { status: 'active' }) : Promise.resolve([]),
          isAdmin ? fetchRoomsWithUtilities() : Promise.resolve([]),
        ]);
        setInvoices(invRows);
        setLeases(leaseRows);
        setRooms(roomRows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load invoices.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, search, statusFilter, methodFilter, isAdmin, showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['invoices', 'leases', 'rooms'],
    onSync: () => loadData(true),
  });

  // Verify completed Xendit or PayMongo Checkout after redirect back to /invoices
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const redirectStatus = params.get('payment_status') || params.get('paymongo_status');
    const urlProvider = params.get('provider') as PaymentGatewayProvider | null;
    const urlInvoiceId = params.get('invoice_id');
    if (!redirectStatus) return;

    const cleanUrl = () => {
      window.history.replaceState({}, '', window.location.pathname);
    };

    if (redirectStatus === 'cancelled') {
      clearPendingCheckoutSession(urlInvoiceId);
      cleanUrl();
      const label = urlProvider ? formatGatewayProviderLabel(urlProvider) : 'Online';
      showToast(`${label} checkout was cancelled.`, 'info');
      return;
    }

    if (redirectStatus === 'success') {
      const pending = loadPendingCheckoutSession(urlInvoiceId);
      const sessionId = pending?.sessionId;
      const invoiceId = urlInvoiceId || pending?.invoiceId;
      const provider = urlProvider || pending?.provider || null;
      const providerName = formatGatewayProviderLabel(provider);

      if (!sessionId || !invoiceId) {
        cleanUrl();
        loadData();
        showToast(
          `Returned from ${providerName}. Refreshing your invoice status...`,
          'info'
        );
        return;
      }

      setVerifyingCheckout(true);
      verifyGatewayCheckout(sessionId, invoiceId, provider)
        .then(async (verified) => {
          if (verified.paid) {
            if (!verified.synced_to_supabase) {
              try {
                await updateInvoice(invoiceId, {
                  status: 'paid',
                  payment_method: verified.method,
                  payment_transaction_id: verified.transaction_id,
                  paid_at: verified.paid_at,
                  payment_reference: verified.reference_number,
                });
              } catch (updateErr) {
                // Backwards compatibility if Supabase CHECK constraint hasn't been migrated yet
                const msg = updateErr instanceof Error ? updateErr.message : '';
                if (msg.includes('invoices_payment_method_check') && verified.method !== 'gcash') {
                  await updateInvoice(invoiceId, {
                    status: 'paid',
                    payment_method: 'gcash',
                    payment_transaction_id: verified.transaction_id,
                    paid_at: verified.paid_at,
                    payment_reference: `${verified.reference_number} (${verified.method.toUpperCase()})`,
                  });
                } else {
                  throw updateErr;
                }
              }
            }
            const resolvedProvider = formatGatewayProviderLabel(verified.provider || provider);
            const methodLabel = formatPaymentMethodLabel(verified.method);
            showToast(
              `${resolvedProvider} ${methodLabel} payment verified (${verified.reference_number})!`
            );
            await loadData();
          } else {
            showToast(`${providerName} payment is still pending confirmation.`, 'info');
          }
        })
        .catch((err) => {
          showToast(
            err instanceof Error ? err.message : `Unable to verify ${providerName} payment.`,
            'error'
          );
        })
        .finally(() => {
          clearPendingCheckoutSession(invoiceId);
          cleanUrl();
          setVerifyingCheckout(false);
        });
    }
  }, [user, loadData, showToast]);

  const getRoomUtilFee = (roomId: string) => {
    const r = rooms.find((x) => x.id === roomId);
    return r ? r.total_utilities_fee : 0;
  };

  const openCreate = () => {
    const firstLease = leases[0];
    const utilTotal = firstLease ? getRoomUtilFee(firstLease.room_id) : 0;
    const currentMonth = getCurrentBillingMonth();
    setEditingInvoice(null);
    setForm({
      lease_id: firstLease?.id ?? '',
      billing_month: currentMonth,
      due_date: getDefaultDueDateForMonth(currentMonth),
      rent_amount: firstLease?.monthly_rent ?? 5500,
      utilities_amount: utilTotal,
      status: 'unpaid',
      payment_method: 'gcash',
      payment_reference: '',
    });
    setModalOpen(true);
  };

  const openEdit = (inv: InvoiceDetail) => {
    setEditingInvoice(inv);
    setForm({
      lease_id: inv.lease_id,
      billing_month: inv.billing_month,
      due_date: inv.due_date,
      rent_amount: inv.rent_amount,
      utilities_amount: inv.utilities_amount,
      status: inv.status,
      payment_method: inv.payment_method ?? 'cash',
      payment_reference: inv.payment_reference ?? '',
    });
    setModalOpen(true);
  };

  const openPaymentModal = (inv: InvoiceDetail) => {
    setPayTarget(inv);
    setPayMethod(gatewayProvider ?? 'gcash');
    setChannelChoice('all');
    setGcashMobile(user?.phone ?? '');
    setGcashReference('');
    setCashReceiptNo('');
    setCashReceivedBy(isAdmin ? user?.full_name ?? 'Landlord' : 'Property Office');
    setPayNotes('');
    setReceiptScan(null);

    if (!isOnlineGatewayEnabled) {
      refreshPaymentApiHealth().then((res) => {
        if (res.reachable && res.gateway_enabled && res.gateway_provider) {
          setPayMethod(res.gateway_provider);
        }
      });
    }
  };

  const handleLeaseChange = (leaseId: string) => {
    const l = leases.find((x) => x.id === leaseId);
    const utilTotal = l ? getRoomUtilFee(l.room_id) : 0;
    setForm((prev) => ({
      ...prev,
      lease_id: leaseId,
      rent_amount: l ? l.monthly_rent : prev.rent_amount,
      utilities_amount: utilTotal,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice && !form.lease_id) {
      showToast('Select an active lease to generate an invoice.', 'error');
      return;
    }
    const todayIso = getTodayIsoDate();
    if (!editingInvoice && form.status === 'unpaid' && form.due_date < todayIso) {
      showToast(
        `Due date (${formatDate(form.due_date)}) cannot be in the past. Choose today (${formatDate(todayIso)}) or a future date.`,
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      if (editingInvoice) {
        await updateInvoice(editingInvoice.id, {
          due_date: form.due_date,
          rent_amount: form.rent_amount,
          utilities_amount: form.utilities_amount,
          status: form.status,
          payment_method: form.status === 'paid' ? form.payment_method : null,
          paid_at:
            form.status === 'paid' ? editingInvoice.paid_at ?? new Date().toISOString() : null,
          payment_reference: form.payment_reference.trim() || null,
        });
        showToast('Invoice updated.');
      } else {
        await createInvoice(form);
        showToast(`Invoice for ${form.billing_month} generated.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleProcessPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      const isOnline = payMethod !== 'cash';
      const effectiveMethod: PaymentMethod = !isOnline
        ? 'cash'
        : isOnlineGatewayEnabled
          ? channelChoice === 'all'
            ? gatewayProvider || 'xendit'
            : channelChoice
          : 'gcash';

      const apiResult = await processPaymentViaApi({
        invoice_id: payTarget.id,
        billing_month: payTarget.billing_month,
        room_number: payTarget.room_number,
        tenant_name: payTarget.tenant_name,
        tenant_email: payTarget.tenant_email,
        amount: payTarget.total_amount,
        currency: 'PHP',
        method: effectiveMethod,
        payment_method_types:
          isOnline && isOnlineGatewayEnabled
            ? channelChoice === 'all'
              ? gatewayChannels
              : [channelChoice]
            : undefined,
        gcash_mobile: isOnline ? gcashMobile : undefined,
        gcash_reference: isOnline ? gcashReference : undefined,
        cash_receipt_no: !isOnline ? cashReceiptNo : undefined,
        cash_received_by: !isOnline ? cashReceivedBy : undefined,
        return_url: `${window.location.origin}/invoices`,
        notes: payNotes,
      });

      // Hosted Checkout flow (Xendit or PayMongo): redirect to authorize, then verify on return
      if (apiResult.status === 'pending_checkout' && apiResult.checkout_url) {
        const activeProv: PaymentGatewayProvider =
          apiResult.provider === 'xendit' || apiResult.provider === 'paymongo'
            ? apiResult.provider
            : gatewayProvider || 'xendit';

        savePendingCheckoutSession({
          sessionId: apiResult.checkout_session_id || apiResult.transaction_id,
          invoiceId: payTarget.id,
          referenceNumber: apiResult.reference_number,
          provider: activeProv,
        });
        showToast(`Redirecting to ${formatGatewayProviderLabel(activeProv)} Checkout...`, 'info');
        window.location.href = apiResult.checkout_url;
        return;
      }

      await updateInvoice(payTarget.id, {
        status: 'paid',
        payment_method: apiResult.method,
        payment_transaction_id: apiResult.transaction_id,
        paid_at: apiResult.paid_at,
        payment_reference: apiResult.reference_number,
      });

      showToast(
        `${formatPaymentMethodLabel(apiResult.method)} payment confirmed (${apiResult.reference_number})!`
      );
      setPayTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment processing failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteInvoice(deleteTarget.id);
      showToast('Invoice deleted.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (invoices.length === 0) {
      showToast('No invoices to export for the current filter.', 'info');
      return;
    }
    const csv = buildCsv(
      [
        'Billing Month',
        'Room',
        'Tenant',
        'Tenant Email',
        'Due Date',
        'Rent (PHP)',
        'Utilities (PHP)',
        'Total (PHP)',
        'Status',
        'Payment Method',
        'Reference No.',
        'Transaction ID',
        'Paid At',
      ],
      invoices.map((inv) => [
        inv.billing_month,
        `Room ${inv.room_number}`,
        inv.tenant_name,
        inv.tenant_email,
        inv.due_date,
        inv.rent_amount.toFixed(2),
        inv.utilities_amount.toFixed(2),
        inv.total_amount.toFixed(2),
        inv.status,
        inv.payment_method ? formatPaymentMethodLabel(inv.payment_method) : '',
        inv.payment_reference ?? '',
        inv.payment_transaction_id ?? '',
        inv.paid_at ?? '',
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `morastay-invoices-${getTodayIsoDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${invoices.length} invoice(s) to CSV.`);
  };

  const totalCollected = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.total_amount, 0);
  const totalOutstanding = invoices
    .filter((i) => i.status !== 'paid')
    .reduce((sum, i) => sum + i.total_amount, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            {isAdmin ? 'Billing & Monthly Payments' : 'My Monthly Billing'}
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Itemized monthly billing supporting Xendit Checkout (GCash, Maya, Card, GrabPay, QRPh) and Cash payments.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          {(isExternalPaymentApiConfigured || apiStatus === 'connected') && (
            <span
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold ${
                apiStatus === 'connected'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : apiStatus === 'offline'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-[#EFE0E0] bg-white text-[#6B4B4B]'
              }`}
              title={`Payment API: ${paymentApiBaseUrl || '/api/payments'}${
                isOnlineGatewayEnabled
                  ? ` | Provider: ${gatewayLabel} | Channels: ${gatewayChannels.join(', ')}${
                      webhookConfigured ? ' | Webhook Active' : ''
                    }`
                  : ''
              }`}
            >
              {isOnlineGatewayEnabled ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Server className="h-3.5 w-3.5 shrink-0" />
              )}
              {apiStatus === 'connected'
                ? isOnlineGatewayEnabled
                  ? `${gatewayLabel} Checkout (${gatewayMode === 'live' ? 'Live' : 'Test'})`
                  : 'Payment API Connected'
                : apiStatus === 'offline'
                  ? 'Payment API Unreachable'
                  : 'Checking Payment API...'}
            </span>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E5CFCF] bg-white px-3.5 text-sm font-semibold text-[#5C3D3D] shadow-xs transition hover:bg-crimson-50 hover:text-crimson-700"
            title="Export filtered invoices to CSV"
          >
            <Download className="h-4 w-4 shrink-0" />
            Export CSV
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Generate Invoice
            </button>
          )}
        </div>
      </div>

      {/* Live Gateway Verification Banner */}
      {verifyingCheckout && (
        <div className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-900">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Verifying your {gatewayLabel} payment and updating your invoice...
        </div>
      )}

      {/* Quick Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
              {isAdmin ? 'Collected (Filtered View)' : 'Total Paid'}
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">
              {formatCurrency(totalCollected)}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
              {isAdmin ? 'Outstanding Balance' : 'Amount Due'}
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-crimson-700">
              {formatCurrency(totalOutstanding)}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
            <ReceiptText className="h-5 w-5" />
          </span>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by billing month, tenant, room, receipt or transaction ID..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter invoices by status"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="overdue">Overdue</option>
            <option value="paid">Paid</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            aria-label="Filter invoices by payment method"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Methods</option>
            <option value="gcash">GCash</option>
            <option value="paymaya">Maya</option>
            <option value="card">Card</option>
            <option value="grab_pay">GrabPay</option>
            <option value="qrph">QRPh</option>
            <option value="xendit">Xendit</option>
            <option value="paymongo">PayMongo</option>
            <option value="cash">Cash</option>
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="overflow-hidden rounded-2xl border border-[#EFE0E0] bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-[#EFE0E0] bg-crimson-50/70 text-xs font-bold tracking-wide text-crimson-900 uppercase">
              <tr>
                <th className="px-5 py-3.5">Period & Room</th>
                <th className="px-5 py-3.5">Tenant</th>
                <th className="px-5 py-3.5">Breakdown</th>
                <th className="px-5 py-3.5">Total Due</th>
                <th className="px-5 py-3.5">Payment Status & Method</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4E6E6]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#7C5A5A]">
                    Loading invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#7C5A5A]">
                    No invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-crimson-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-display font-bold text-[#1F1212]">
                        {inv.billing_month} • Room {inv.room_number}
                      </p>
                      <p className="text-xs text-[#6B4B4B]">Due {formatDate(inv.due_date)}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#1F1212]">{inv.tenant_name}</p>
                      <p className="text-xs text-[#6B4B4B]">{inv.tenant_email}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#4F3535]">
                      <p>Rent: {formatCurrency(inv.rent_amount)}</p>
                      <p>Utilities: {formatCurrency(inv.utilities_amount)}</p>
                    </td>
                    <td className="px-5 py-3.5 font-display text-base font-extrabold text-crimson-700">
                      {formatCurrency(inv.total_amount)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge value={inv.status} />
                        {inv.payment_method && <StatusBadge value={inv.payment_method} />}
                      </div>
                      {inv.payment_reference && (
                        <p className="mt-1 text-[11px] font-medium text-[#6B4B4B]">
                          Ref: {inv.payment_reference}
                        </p>
                      )}
                      {inv.payment_transaction_id && (
                        <p className="text-[10px] text-[#8D6A6A]">
                          TXN: {inv.payment_transaction_id}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {inv.status === 'paid' && (
                          <button
                            type="button"
                            onClick={() => setReceiptTarget(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                            title="View printable receipt"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Receipt
                          </button>
                        )}
                        {!isAdmin && inv.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(inv)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-crimson-700"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Pay Now
                          </button>
                        )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(inv)}
                              className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                              title="Edit invoice"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(inv)}
                              className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                              title="Delete invoice"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Invoice Modal (Admin) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingInvoice
            ? `Edit Invoice (${editingInvoice.billing_month})`
            : 'Generate Monthly Invoice'
        }
        subtitle="Automatically fills monthly rent and assigned room utility fees from the active lease"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editingInvoice && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Active Lease *
              </label>
              <select
                value={form.lease_id}
                onChange={(e) => handleLeaseChange(e.target.value)}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              >
                <option value="">Select active lease...</option>
                {leases.map((l) => (
                  <option key={l.id} value={l.id}>
                    Room {l.room_number} — {l.tenant_name} ({formatCurrency(l.monthly_rent)}/mo)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Billing Month (YYYY-MM) *
              </label>
              <input
                type="month"
                value={form.billing_month}
                disabled={Boolean(editingInvoice)}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    billing_month: nextMonth,
                    due_date: editingInvoice
                      ? prev.due_date
                      : getDefaultDueDateForMonth(nextMonth),
                  }));
                }}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600 disabled:bg-stone-100"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Due Date *
              </label>
              <input
                type="date"
                value={form.due_date}
                min={!editingInvoice && form.status === 'unpaid' ? getTodayIsoDate() : undefined}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Rent Amount (PHP) *
              </label>
              <input
                type="number"
                min={0}
                step="10"
                value={form.rent_amount}
                onChange={(e) => setForm({ ...form, rent_amount: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Utilities Amount (PHP) *
              </label>
              <input
                type="number"
                min={0}
                step="10"
                value={form.utilities_amount}
                onChange={(e) => setForm({ ...form, utilities_amount: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-crimson-50 px-4 py-3">
            <span className="text-xs font-bold text-crimson-900 uppercase">Total Due</span>
            <span className="font-display text-lg font-extrabold text-crimson-700">
              {formatCurrency(Number(form.rent_amount) + Number(form.utilities_amount))}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as InvoiceStatus })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="unpaid">Unpaid</option>
                <option value="overdue">Overdue</option>
                <option value="paid">Paid</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Method</label>
              <select
                value={form.status === 'paid' ? form.payment_method : ''}
                disabled={form.status !== 'paid'}
                onChange={(e) =>
                  setForm({ ...form, payment_method: e.target.value as PaymentMethod })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600 disabled:bg-stone-100 disabled:text-[#7C5A5A]"
              >
                {form.status !== 'paid' && <option value="">Set upon payment</option>}
                <option value="gcash">GCash</option>
                <option value="paymaya">Maya</option>
                <option value="card">Card</option>
                <option value="grab_pay">GrabPay</option>
                <option value="qrph">QRPh</option>
                <option value="xendit">Xendit</option>
                <option value="paymongo">PayMongo</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Reference No.
              </label>
              <input
                type="text"
                value={form.payment_reference}
                onChange={(e) => setForm({ ...form, payment_reference: e.target.value })}
                placeholder="GCASH / OR #"
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingInvoice ? 'Update Invoice' : 'Generate Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Unified GCash / Cash Payment Checkout Modal (External Payment Server API) */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Process Invoice Payment"
        subtitle={
          payTarget
            ? `Room ${payTarget.room_number} • ${payTarget.billing_month} • ${payTarget.tenant_name}`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {payTarget && (
          <form onSubmit={handleProcessPayment} className="space-y-5">
            {/* Amount Summary */}
            <div className="flex items-center justify-between rounded-xl bg-crimson-50 px-4 py-3.5">
              <div>
                <p className="text-xs font-semibold text-[#6B4B4B]">Total Payable</p>
                <p className="text-[11px] text-[#856262]">
                  Rent {formatCurrency(payTarget.rent_amount)} + Utilities{' '}
                  {formatCurrency(payTarget.utilities_amount)}
                </p>
              </div>
              <span className="font-display text-2xl font-extrabold text-crimson-700">
                {formatCurrency(payTarget.total_amount)}
              </span>
            </div>

            {/* AI Document Analyzer: GCash / Official Receipt Scanner (Gemini Vision) */}
            <div className="rounded-xl border border-crimson-200 bg-gradient-to-r from-[#FFF7F7] to-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-crimson-600" />
                  <div>
                    <p className="text-xs font-bold text-[#1F1212]">
                      AI Receipt Scanner (Gemini Vision)
                    </p>
                    <p className="text-[11px] text-[#6B4B4B]">
                      Upload a GCash screenshot or cash receipt to auto-fill reference &amp; verify amount.
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700">
                  {scanningReceipt ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Scanning...
                    </>
                  ) : (
                    <>
                      <ScanLine className="h-3.5 w-3.5" />
                      Scan Receipt
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={scanningReceipt}
                    onChange={handleAnalyzeReceipt}
                    className="hidden"
                  />
                </label>
              </div>
              {receiptScan && (
                <div
                  className={`mt-2.5 rounded-lg border px-3 py-2 text-[11px] ${
                    receiptScan.warning || receiptScan.amount_matches === false
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-bold">
                    {receiptScan.warning || receiptScan.amount_matches === false ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    )}
                    {receiptScan.summary}
                  </p>
                  {receiptScan.amount_detected !== null && (
                    <p className="mt-0.5">
                      Detected Amount: <strong>{formatCurrency(receiptScan.amount_detected)}</strong>
                      {receiptScan.reference_number ? ` • Ref: ${receiptScan.reference_number}` : ''}
                    </p>
                  )}
                  {receiptScan.warning && <p className="mt-0.5 font-semibold">{receiptScan.warning}</p>}
                </div>
              )}
            </div>

            {/* Payment Method Selector: Online via Xendit/PayMongo or Manual Cash */}
            <div>
              <label className="mb-2 block text-xs font-bold tracking-wide text-[#5C3D3D] uppercase">
                Select Payment Method
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPayMethod(gatewayProvider ?? 'gcash')}
                  className={`flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                    payMethod !== 'cash'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                      : 'border-[#EFE0E0] bg-white text-[#5C3D3D] hover:border-indigo-300'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      payMethod !== 'cash'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-indigo-50 text-indigo-600'
                    }`}
                  >
                    {isOnlineGatewayEnabled ? (
                      <CreditCard className="h-5 w-5" />
                    ) : (
                      <Smartphone className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <p className="font-display text-sm font-extrabold">
                      {isOnlineGatewayEnabled ? `${gatewayLabel} Online` : 'GCash / Online'}
                    </p>
                    <p className="text-[11px] opacity-80">
                      {isOnlineGatewayEnabled ? 'GCash, Maya, Card, QRPh' : 'E-Wallet / Xendit'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPayMethod('cash')}
                  className={`flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                    payMethod === 'cash'
                      ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                      : 'border-[#EFE0E0] bg-white text-[#5C3D3D] hover:border-emerald-300'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      payMethod === 'cash'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-600'
                    }`}
                  >
                    <Banknote className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-extrabold">Cash</p>
                    <p className="text-[11px] opacity-80">On-Site / Receipt</p>
                  </div>
                </button>
              </div>
            </div>

            {/* Method-Specific Fields */}
            {payMethod !== 'cash' ? (
              isOnlineGatewayEnabled ? (
                <div className="space-y-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                      <ShieldCheck className="h-4 w-4 text-indigo-600" />
                      {gatewayLabel} Hosted Checkout
                    </div>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-800 uppercase">
                      {gatewayMode === 'live' ? 'Live Mode' : 'Test Sandbox'}
                    </span>
                  </div>

                  {/* Online Payment Channel Picker */}
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold text-[#3C2A4D]">
                      Choose Checkout Channel
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setChannelChoice('all')}
                        className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                          channelChoice === 'all'
                            ? 'border-indigo-600 bg-indigo-600 font-bold text-white shadow-xs'
                            : 'border-indigo-200 bg-white font-semibold text-[#2E1A1A] hover:border-indigo-400'
                        }`}
                      >
                        <p className="leading-tight">All Options</p>
                        <p
                          className={`text-[10px] ${
                            channelChoice === 'all' ? 'text-indigo-100' : 'text-[#7C5A5A]'
                          }`}
                        >
                          Pick on {gatewayLabel}
                        </p>
                      </button>
                      {ONLINE_PAYMENT_CHANNELS.filter((ch) => gatewayChannels.includes(ch.id)).map(
                        (ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setChannelChoice(ch.id)}
                            className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                              channelChoice === ch.id
                                ? 'border-indigo-600 bg-indigo-600 font-bold text-white shadow-xs'
                                : 'border-indigo-200 bg-white font-semibold text-[#2E1A1A] hover:border-indigo-400'
                            }`}
                          >
                            <p className="leading-tight">{ch.label}</p>
                            <p
                              className={`text-[10px] ${
                                channelChoice === ch.id ? 'text-indigo-100' : 'text-[#7C5A5A]'
                              }`}
                            >
                              {ch.shortDesc}
                            </p>
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#2E1A1A]">
                      Your Mobile Number (Optional — payer contact for {gatewayLabel})
                    </label>
                    <input
                      type="tel"
                      value={gcashMobile}
                      onChange={(e) => setGcashMobile(e.target.value)}
                      placeholder="0917 123 4567"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-600"
                    />
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#4E3A63]">
                    You will be redirected to {gatewayLabel}&apos;s secure hosted checkout page to
                    authorize this payment. Once completed, you&apos;ll return here automatically
                    and your invoice will be marked as <strong>Paid</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/35 p-4">
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    <strong>Online Checkout not active yet:</strong> Add{' '}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                      XENDIT_SECRET_KEY
                    </code>{' '}
                    (Test Mode — no KYC needed) to <code className="font-mono">.env.local</code> or
                    Vercel Env Vars to enable hosted GCash, Maya, Card, GrabPay &amp; QRPh checkout.
                    Recording direct GCash payment below instead.
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#2E1A1A]">
                      GCash Mobile Number *
                    </label>
                    <input
                      type="tel"
                      value={gcashMobile}
                      onChange={(e) => setGcashMobile(e.target.value)}
                      placeholder="0917 123 4567"
                      className="w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#2E1A1A]">
                      GCash Reference Number (Optional — auto-generated if blank)
                    </label>
                    <input
                      type="text"
                      value={gcashReference}
                      onChange={(e) => setGcashReference(e.target.value)}
                      placeholder="e.g., GCASH-9028412"
                      className="w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/35 p-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#2E1A1A]">
                    Official Receipt / Cash Slip No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={cashReceiptNo}
                    onChange={(e) => setCashReceiptNo(e.target.value)}
                    placeholder="e.g., CASH-OR-2041"
                    className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#2E1A1A]">
                    Received By / Office Counter
                  </label>
                  <input
                    type="text"
                    value={cashReceivedBy}
                    onChange={(e) => setCashReceivedBy(e.target.value)}
                    placeholder="Landlord or Front Desk Staff"
                    className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Payment Notes (Optional)
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Any remarks for this payment..."
                className="w-full rounded-xl border border-[#E5CFCF] px-3.5 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>

            {isExternalPaymentApiConfigured && (
              <p className="flex items-center gap-1.5 text-[11px] text-[#6B4B4B]">
                <Server className="h-3.5 w-3.5 text-crimson-600" />
                Processed via external Payment API:{' '}
                <span className="font-mono font-semibold text-[#1F1212]">
                  {paymentApiBaseUrl}/api/payments/charge
                </span>
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-white shadow-sm transition disabled:opacity-50 ${
                  payMethod === 'cash'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : isOnlineGatewayEnabled
                      ? 'bg-indigo-600 hover:bg-indigo-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {payMethod !== 'cash' && isOnlineGatewayEnabled ? (
                  <ExternalLink className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {saving
                  ? payMethod !== 'cash' && isOnlineGatewayEnabled
                    ? `Opening ${gatewayLabel}...`
                    : 'Processing Payment...'
                  : payMethod === 'cash'
                    ? `Confirm ${formatCurrency(payTarget.total_amount)} Cash Payment`
                    : isOnlineGatewayEnabled
                      ? channelChoice === 'all'
                        ? `Pay ${formatCurrency(payTarget.total_amount)} via ${gatewayLabel}`
                        : `Pay ${formatCurrency(payTarget.total_amount)} via ${formatPaymentMethodLabel(channelChoice)}`
                      : `Pay ${formatCurrency(payTarget.total_amount)} via GCash`}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Official Receipt Modal */}
      <Modal
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title="Official Payment Receipt"
        subtitle={
          receiptTarget
            ? `MoraStay • Room ${receiptTarget.room_number} • ${receiptTarget.billing_month}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {receiptTarget && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <div>
                <p className="text-[11px] font-bold tracking-wide text-emerald-800 uppercase">
                  Payment Confirmed
                </p>
                <p className="text-xs text-emerald-700">
                  Paid on {formatDate(receiptTarget.paid_at)} via{' '}
                  <strong>{formatPaymentMethodLabel(receiptTarget.payment_method)}</strong>
                </p>
              </div>
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-4 text-xs">
              <div>
                <dt className="text-[#7C5A5A]">Resident</dt>
                <dd className="mt-0.5 font-semibold text-[#1F1212]">{receiptTarget.tenant_name}</dd>
              </div>
              <div>
                <dt className="text-[#7C5A5A]">Room</dt>
                <dd className="mt-0.5 font-semibold text-[#1F1212]">
                  Room {receiptTarget.room_number}
                </dd>
              </div>
              <div>
                <dt className="text-[#7C5A5A]">Reference No.</dt>
                <dd className="mt-0.5 font-mono font-semibold text-[#1F1212]">
                  {receiptTarget.payment_reference || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#7C5A5A]">Transaction ID</dt>
                <dd className="mt-0.5 truncate font-mono text-[11px] text-[#4F3535]">
                  {receiptTarget.payment_transaction_id || receiptTarget.id}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 rounded-xl border border-[#EFE0E0] p-4 text-sm">
              <div className="flex justify-between text-[#5C3D3D]">
                <span>Monthly Rent</span>
                <span className="font-semibold">{formatCurrency(receiptTarget.rent_amount)}</span>
              </div>
              <div className="flex justify-between text-[#5C3D3D]">
                <span>Utilities</span>
                <span className="font-semibold">
                  {formatCurrency(receiptTarget.utilities_amount)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#EFE0E0] pt-2 font-display text-base font-extrabold text-crimson-700">
                <span>Total Paid</span>
                <span>{formatCurrency(receiptTarget.total_amount)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setReceiptTarget(null)}
                className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handlePrintReceipt(receiptTarget)}
                className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-crimson-700"
              >
                <Printer className="h-4 w-4" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Invoice?"
        message={`Permanently delete invoice ${deleteTarget?.billing_month} for Room ${deleteTarget?.room_number}?`}
      />
    </div>
  );
}
