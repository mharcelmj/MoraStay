-- ============================================================================
-- Migration: Expand invoices.payment_method for Xendit & PayMongo Checkout
-- Safe & idempotent: run in Supabase SQL Editor for existing CrimsonStay DBs.
-- ============================================================================

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_payment_method_check;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_payment_method_check
  CHECK (
    payment_method IS NULL
    OR payment_method IN (
      'gcash',
      'paymaya',
      'card',
      'grab_pay',
      'qrph',
      'xendit',
      'paymongo',
      'cash'
    )
  );

-- Partial index for fast, idempotent gateway transaction/webhook lookups
CREATE INDEX IF NOT EXISTS idx_invoices_payment_transaction_id
  ON public.invoices (payment_transaction_id)
  WHERE payment_transaction_id IS NOT NULL;
