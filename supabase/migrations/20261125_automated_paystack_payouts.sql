-- ==============================================================================
-- Migration: Automated Paystack Payouts + Manual Bank Transfer Synchronization,
--            Anti-Duplicate Locking, Targeted Admin Notifications & Live Sync
-- File: supabase/migrations/20261125_automated_paystack_payouts.sql
-- ==============================================================================

-- ==============================================================================
-- 1. PROFILE & PAYOUTS SCHEMA UPGRADES
-- ==============================================================================

-- 1.1 Profiles: Granular payout permission & cached Paystack recipient code
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS can_process_payouts BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS paystack_recipient_code TEXT NULL;

-- 1.2 Helper function: Super Admin or Admin with can_process_payouts = true
CREATE OR REPLACE FUNCTION public.can_process_payouts(uid UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF uid IS NULL THEN
        RETURN false;
    END IF;
    RETURN EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = uid
          AND (
              role = 'super_admin'
              OR (role = 'admin' AND can_process_payouts = true)
          )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.can_process_payouts(UUID) TO authenticated, service_role;

-- 1.3 Protect new sensitive profile columns from direct client modification
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER AS $$
BEGIN
    IF current_setting('app.bypass_profile_protection', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
        IF (NEW.tier IS DISTINCT FROM OLD.tier) OR
           (NEW.is_pro IS DISTINCT FROM OLD.is_pro) OR
           (NEW.role IS DISTINCT FROM OLD.role) OR
           (NEW.can_manage_pro IS DISTINCT FROM OLD.can_manage_pro) OR
           (NEW.can_manage_monetization_invites IS DISTINCT FROM OLD.can_manage_monetization_invites) OR
           (NEW.can_view_monetization IS DISTINCT FROM OLD.can_view_monetization) OR
           (NEW.can_manage_maintenance IS DISTINCT FROM OLD.can_manage_maintenance) OR
           (NEW.can_process_payouts IS DISTINCT FROM OLD.can_process_payouts) OR
           (NEW.paystack_recipient_code IS DISTINCT FROM OLD.paystack_recipient_code) OR
           (NEW.current_reward_rate IS DISTINCT FROM OLD.current_reward_rate) OR
           (NEW.pending_tier_offer IS DISTINCT FROM OLD.pending_tier_offer) OR
           (NEW.referred_by IS DISTINCT FROM OLD.referred_by) THEN
            RAISE EXCEPTION 'Unauthorized: Modification of protected profile columns is forbidden.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 1.4 Reset paystack_recipient_code whenever bank_code or account_number changes
CREATE OR REPLACE FUNCTION public.track_profile_bank_update_time()
RETURNS TRIGGER AS $$
BEGIN
    IF (OLD.bank_name IS DISTINCT FROM NEW.bank_name) OR
       (OLD.bank_code IS DISTINCT FROM NEW.bank_code) OR
       (OLD.account_number IS DISTINCT FROM NEW.account_number) OR
       (OLD.account_name IS DISTINCT FROM NEW.account_name) THEN
        NEW.bank_updated_at := timezone('utc'::text, now());
        NEW.bank_details_updated_at := timezone('utc'::text, now());
    END IF;

    IF (OLD.bank_code IS DISTINCT FROM NEW.bank_code) OR
       (OLD.account_number IS DISTINCT FROM NEW.account_number) THEN
        NEW.paystack_recipient_code := NULL;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 1.5 Payouts table upgrades: status constraint, method, references, actor attribution
ALTER TABLE public.payouts
    DROP CONSTRAINT IF EXISTS payouts_status_check;

ALTER TABLE public.payouts
    ADD CONSTRAINT payouts_status_check
    CHECK (status IN ('pending', 'processing', 'completed', 'rejected', 'failed'));

ALTER TABLE public.payouts
    ADD COLUMN IF NOT EXISTS payout_method TEXT NULL CHECK (payout_method IS NULL OR payout_method IN ('paystack_auto', 'paystack_admin', 'manual_bank')),
    ADD COLUMN IF NOT EXISTS transfer_reference TEXT UNIQUE NULL,
    ADD COLUMN IF NOT EXISTS paystack_transfer_code TEXT NULL,
    ADD COLUMN IF NOT EXISTS manual_receipt_note TEXT NULL,
    ADD COLUMN IF NOT EXISTS failure_reason TEXT NULL,
    ADD COLUMN IF NOT EXISTS processed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS processed_by_email TEXT NULL,
    ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_payouts_transfer_reference ON public.payouts(transfer_reference);

-- ==============================================================================
-- 2. TARGETED ADMIN PAYOUT NOTIFICATIONS (public.admin_notifications)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.admin_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payout_id UUID NULL REFERENCES public.payouts(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('PAYOUT_LOW_BALANCE', 'PAYOUT_PENDING_REVIEW', 'PAYOUT_FAILED')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('warning', 'critical', 'info')),
    read_by UUID[] NOT NULL DEFAULT '{}'::uuid[],
    is_resolved BOOLEAN NOT NULL DEFAULT false,
    resolved_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    resolved_by_email TEXT NULL,
    resolved_note TEXT NULL,
    resolved_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_resolved_created
    ON public.admin_notifications(is_resolved, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_notifications_payout_id
    ON public.admin_notifications(payout_id);

ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

-- Only Super Admins or Admins with can_process_payouts = true can view admin payout notifications
DROP POLICY IF EXISTS "Payout admins can view admin notifications" ON public.admin_notifications;
CREATE POLICY "Payout admins can view admin notifications"
    ON public.admin_notifications
    FOR SELECT
    TO authenticated
    USING (public.can_process_payouts(auth.uid()));

-- No direct client INSERT/UPDATE/DELETE policies; all mutations go through SECURITY DEFINER RPCs/triggers.

-- 2.1 RPC to mark a notification as read by the current authorized payout admin
CREATE OR REPLACE FUNCTION public.mark_admin_notification_read(p_notification_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF NOT public.can_process_payouts(v_uid) THEN
        RAISE EXCEPTION 'Unauthorized: Payout processing permission required.';
    END IF;

    UPDATE public.admin_notifications
    SET read_by = array_append(read_by, v_uid)
    WHERE id = p_notification_id
      AND NOT (v_uid = ANY(read_by));

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.mark_admin_notification_read(UUID) TO authenticated, service_role;

-- 2.2 AFTER INSERT trigger on public.payouts to notify payout-authorized admins
CREATE OR REPLACE FUNCTION public.notify_admins_on_new_payout()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT;
    v_email TEXT;
BEGIN
    IF NEW.status = 'pending' THEN
        SELECT p.full_name INTO v_name FROM public.profiles p WHERE p.id = NEW.user_id;
        SELECT u.email INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;

        INSERT INTO public.admin_notifications (
            payout_id,
            type,
            title,
            message,
            severity
        ) VALUES (
            NEW.id,
            'PAYOUT_PENDING_REVIEW',
            'New Payout Request: ₦' || TO_CHAR(NEW.amount, 'FM999,999,990.00'),
            COALESCE(v_name, 'Affiliate') ||
            CASE WHEN v_email IS NOT NULL THEN ' (' || v_email || ')' ELSE '' END ||
            ' requested ₦' || TO_CHAR(NEW.amount, 'FM999,999,990.00') ||
            ' to ' || NEW.bank_name || ' (' || NEW.account_number || ' • ' || NEW.account_name || ').',
            'info'
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_admins_on_new_payout ON public.payouts;
CREATE TRIGGER trg_notify_admins_on_new_payout
    AFTER INSERT ON public.payouts
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_admins_on_new_payout();

-- ==============================================================================
-- 3. ENABLE SUPABASE REALTIME (IDEMPOTENT)
-- ==============================================================================
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payouts;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_notifications;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 4. SYSTEM SETTINGS FOR AUTO-PAYOUT MODE
-- ==============================================================================
ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS auto_payout_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS auto_payout_max_amount NUMERIC(12, 2) NOT NULL DEFAULT 5000.00;

UPDATE public.system_settings
SET auto_payout_enabled = COALESCE(auto_payout_enabled, false),
    auto_payout_max_amount = COALESCE(auto_payout_max_amount, 5000.00)
WHERE id = 'global';

-- ==============================================================================
-- 5. ATOMIC ANTI-DUPLICATE & AUTO-RESOLVING PAYOUT RPCS
-- ==============================================================================

-- 5.1 Claim Payout for Paystack (locks row, prevents duplicate execution)
CREATE OR REPLACE FUNCTION public.claim_payout_for_paystack(
    p_payout_id UUID,
    p_mode TEXT DEFAULT 'paystack_admin'
)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
    v_is_service BOOLEAN := (v_role = 'service_role' OR v_uid IS NULL);
    v_payout RECORD;
    v_prof RECORD;
    v_actor_email TEXT := 'Paystack Auto';
    v_actor_role TEXT := 'system';
    v_ref TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF p_mode NOT IN ('paystack_auto', 'paystack_admin') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid payout mode.');
    END IF;

    IF p_mode = 'paystack_auto' THEN
        IF NOT v_is_service AND v_uid IS NULL THEN
            RAISE EXCEPTION 'Unauthorized: Service role required for auto payout.';
        END IF;
        IF NOT v_is_service AND NOT public.can_process_payouts(v_uid) THEN
            -- Allow service_role edge function acting on behalf of auto-payout
            RAISE EXCEPTION 'Unauthorized: Insufficient permission for auto payout.';
        END IF;
    ELSE
        IF NOT v_is_service AND NOT public.can_process_payouts(v_uid) THEN
            RAISE EXCEPTION 'Unauthorized: You do not have permission to process payouts.';
        END IF;
    END IF;

    -- Lock payout row exclusively
    SELECT * INTO v_payout
    FROM public.payouts
    WHERE id = p_payout_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Payout request not found.');
    END IF;

    IF v_payout.status <> 'pending' THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Already ' || v_payout.status || COALESCE(' by ' || v_payout.processed_by_email, '')
        );
    END IF;

    IF v_uid IS NOT NULL THEN
        SELECT email INTO v_actor_email FROM auth.users WHERE id = v_uid;
        SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_uid;
        v_actor_email := COALESCE(v_actor_email, CASE WHEN p_mode = 'paystack_auto' THEN 'Paystack Auto' ELSE 'Admin' END);
        v_actor_role := COALESCE(v_actor_role, 'admin');
    END IF;

    v_ref := 'JSTAR-WD-' || p_payout_id::text;

    UPDATE public.payouts
    SET status = 'processing',
        payout_method = p_mode,
        transfer_reference = v_ref,
        processed_by = v_uid,
        processed_by_email = v_actor_email,
        processed_at = v_now,
        updated_at = v_now
    WHERE id = p_payout_id;

    SELECT paystack_recipient_code, full_name
    INTO v_prof
    FROM public.profiles
    WHERE id = v_payout.user_id;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_uid,
        v_payout.user_id,
        'PAYOUT_PAYSTACK_INITIATED',
        jsonb_build_object(
            'payout_id', p_payout_id,
            'amount', v_payout.amount,
            'mode', p_mode,
            'transfer_reference', v_ref,
            'actor_email', v_actor_email
        )
    );

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_uid,
        v_actor_email,
        v_actor_role,
        'PAYOUT_PAYSTACK_INITIATED',
        'payouts',
        p_payout_id::text,
        COALESCE(v_prof.full_name, 'Affiliate') || ' (₦' || v_payout.amount || ')',
        jsonb_build_object('status', v_payout.status),
        jsonb_build_object('status', 'processing', 'payout_method', p_mode, 'transfer_reference', v_ref),
        jsonb_build_object('amount', v_payout.amount)
    );

    RETURN jsonb_build_object(
        'success', true,
        'payout', jsonb_build_object(
            'id', v_payout.id,
            'user_id', v_payout.user_id,
            'amount', v_payout.amount,
            'bank_name', v_payout.bank_name,
            'bank_code', v_payout.bank_code,
            'account_number', v_payout.account_number,
            'account_name', v_payout.account_name,
            'transfer_reference', v_ref,
            'paystack_recipient_code', v_prof.paystack_recipient_code
        )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.claim_payout_for_paystack(UUID, TEXT) TO authenticated, service_role;

-- 5.2 Finalize Paystack Payout (Webhook or Edge Function completion / failure / low-balance revert)
CREATE OR REPLACE FUNCTION public.finalize_paystack_payout(
    p_transfer_reference TEXT,
    p_status TEXT,
    p_transfer_code TEXT DEFAULT NULL,
    p_failure_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_payout RECORD;
    v_wallet RECORD;
    v_bal_before NUMERIC(12, 2);
    v_bal_after NUMERIC(12, 2);
    v_aff_name TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF p_status NOT IN ('completed', 'failed', 'revert_to_pending') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid finalization status.');
    END IF;

    SELECT * INTO v_payout
    FROM public.payouts
    WHERE transfer_reference = p_transfer_reference
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Payout with transfer reference not found.');
    END IF;

    -- Idempotency: do not re-process already finalized rows
    IF v_payout.status IN ('completed', 'failed', 'rejected') THEN
        RETURN jsonb_build_object('success', true, 'already_finalized', true, 'status', v_payout.status);
    END IF;

    SELECT full_name INTO v_aff_name FROM public.profiles WHERE id = v_payout.user_id;

    IF p_status = 'completed' THEN
        UPDATE public.payouts
        SET status = 'completed',
            paystack_transfer_code = COALESCE(p_transfer_code, paystack_transfer_code),
            failure_reason = NULL,
            processed_at = v_now,
            updated_at = v_now
        WHERE id = v_payout.id;

        UPDATE public.admin_notifications
        SET is_resolved = true,
            resolved_by = v_payout.processed_by,
            resolved_by_email = COALESCE(v_payout.processed_by_email, 'Paystack Auto'),
            resolved_note = 'Paid via Paystack (' || p_transfer_reference || ')',
            resolved_at = v_now
        WHERE payout_id = v_payout.id
          AND is_resolved = false;

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_payout.processed_by,
            v_payout.user_id,
            'PAYOUT_PAYSTACK_COMPLETED',
            jsonb_build_object(
                'payout_id', v_payout.id,
                'amount', v_payout.amount,
                'transfer_reference', p_transfer_reference,
                'paystack_transfer_code', COALESCE(p_transfer_code, v_payout.paystack_transfer_code)
            )
        );

        INSERT INTO public.system_audit_logs (
            actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
            old_data, new_data, metadata
        ) VALUES (
            v_payout.processed_by,
            COALESCE(v_payout.processed_by_email, 'Paystack Auto'),
            'system',
            'PAYOUT_PAYSTACK_COMPLETED',
            'payouts',
            v_payout.id::text,
            COALESCE(v_aff_name, 'Affiliate') || ' (₦' || v_payout.amount || ')',
            jsonb_build_object('status', v_payout.status),
            jsonb_build_object('status', 'completed', 'transfer_reference', p_transfer_reference),
            jsonb_build_object('paystack_transfer_code', p_transfer_code)
        );

        RETURN jsonb_build_object('success', true, 'status', 'completed');

    ELSIF p_status = 'failed' THEN
        UPDATE public.payouts
        SET status = 'failed',
            paystack_transfer_code = COALESCE(p_transfer_code, paystack_transfer_code),
            failure_reason = COALESCE(p_failure_reason, 'Paystack bank transfer failed'),
            processed_at = v_now,
            updated_at = v_now
        WHERE id = v_payout.id;

        -- Atomically refund wallet balance
        SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_payout.user_id FOR UPDATE;
        v_bal_before := COALESCE(v_wallet.balance, 0.00);
        v_bal_after := v_bal_before + v_payout.amount;

        UPDATE public.wallets
        SET balance = v_bal_after,
            total_withdrawn = GREATEST(0.00, total_withdrawn - v_payout.amount),
            updated_at = v_now
        WHERE user_id = v_payout.user_id;

        INSERT INTO public.wallet_transactions (
            user_id, type, amount, balance_before, balance_after, reference, description, metadata
        ) VALUES (
            v_payout.user_id,
            'withdrawal_refund',
            v_payout.amount,
            v_bal_before,
            v_bal_after,
            p_transfer_reference,
            'Refund for failed Paystack payout: ' || COALESCE(p_failure_reason, 'Transfer failed'),
            jsonb_build_object('payout_id', v_payout.id, 'reason', p_failure_reason)
        );

        -- Resolve old pending review alerts and create critical failed alert
        UPDATE public.admin_notifications
        SET is_resolved = true,
            resolved_by_email = 'Paystack Webhook',
            resolved_note = 'Transfer failed and refunded to affiliate wallet',
            resolved_at = v_now
        WHERE payout_id = v_payout.id
          AND is_resolved = false;

        INSERT INTO public.admin_notifications (
            payout_id, type, title, message, severity
        ) VALUES (
            v_payout.id,
            'PAYOUT_FAILED',
            'Paystack Payout Failed (₦' || TO_CHAR(v_payout.amount, 'FM999,999,990.00') || ')',
            'Transfer for ' || COALESCE(v_aff_name, 'Affiliate') || ' (' || v_payout.bank_name || ' ' || v_payout.account_number || ') failed: ' ||
            COALESCE(p_failure_reason, 'Bank transfer rejected') || '. Amount was automatically refunded to the affiliate wallet.',
            'critical'
        );

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_payout.processed_by,
            v_payout.user_id,
            'PAYOUT_PAYSTACK_FAILED_REFUNDED',
            jsonb_build_object(
                'payout_id', v_payout.id,
                'amount', v_payout.amount,
                'transfer_reference', p_transfer_reference,
                'failure_reason', p_failure_reason
            )
        );

        INSERT INTO public.system_audit_logs (
            actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
            old_data, new_data, metadata
        ) VALUES (
            v_payout.processed_by,
            'Paystack Webhook',
            'system',
            'PAYOUT_PAYSTACK_FAILED_REFUNDED',
            'payouts',
            v_payout.id::text,
            COALESCE(v_aff_name, 'Affiliate') || ' (₦' || v_payout.amount || ')',
            jsonb_build_object('status', v_payout.status),
            jsonb_build_object('status', 'failed', 'failure_reason', p_failure_reason),
            jsonb_build_object('refunded_amount', v_payout.amount)
        );

        RETURN jsonb_build_object('success', true, 'status', 'failed', 'refunded_amount', v_payout.amount);

    ELSE -- revert_to_pending (e.g. Paystack insufficient balance)
        UPDATE public.payouts
        SET status = 'pending',
            payout_method = NULL,
            processed_by = NULL,
            processed_by_email = NULL,
            processed_at = NULL,
            failure_reason = COALESCE(p_failure_reason, 'Insufficient Paystack balance — manual transfer or balance top-up required'),
            updated_at = v_now
        WHERE id = v_payout.id;

        -- Resolve generic pending-review notification so critical low-balance alert takes precedence
        UPDATE public.admin_notifications
        SET is_resolved = true,
            resolved_by_email = 'Paystack Auto',
            resolved_note = 'Superseded by Paystack low-balance alert',
            resolved_at = v_now
        WHERE payout_id = v_payout.id
          AND type = 'PAYOUT_PENDING_REVIEW'
          AND is_resolved = false;

        INSERT INTO public.admin_notifications (
            payout_id, type, title, message, severity
        ) VALUES (
            v_payout.id,
            'PAYOUT_LOW_BALANCE',
            'Action Required: Paystack Balance Low (₦' || TO_CHAR(v_payout.amount, 'FM999,999,990.00') || ')',
            'Paystack could not complete automatic payout for ' || COALESCE(v_aff_name, 'Affiliate') ||
            ' (' || v_payout.bank_name || ' • ' || v_payout.account_number || ' • ' || v_payout.account_name || ') due to insufficient Paystack balance. Please pay manually via bank transfer or top up Paystack and retry.',
            'critical'
        );

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_payout.processed_by,
            v_payout.user_id,
            'PAYOUT_LOW_BALANCE_REVERTED',
            jsonb_build_object(
                'payout_id', v_payout.id,
                'amount', v_payout.amount,
                'transfer_reference', p_transfer_reference,
                'reason', p_failure_reason
            )
        );

        RETURN jsonb_build_object('success', true, 'status', 'pending', 'reverted', true);
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.finalize_paystack_payout(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paystack_payout(TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 5.3 Manual Bank Transfer Settlement RPC (anti-duplicate + auto-resolves alerts)
CREATE OR REPLACE FUNCTION public.admin_record_manual_payout(
    p_payout_id UUID,
    p_receipt_note TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_payout RECORD;
    v_aff_name TEXT;
    v_clean_note TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF NOT public.can_process_payouts(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to process payouts.';
    END IF;

    v_clean_note := TRIM(COALESCE(p_receipt_note, ''));
    IF LENGTH(v_clean_note) < 4 THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please provide a valid bank transfer session ID or receipt note (minimum 4 characters).');
    END IF;

    SELECT * INTO v_payout
    FROM public.payouts
    WHERE id = p_payout_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Payout request not found.');
    END IF;

    IF v_payout.status <> 'pending' THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Already ' || v_payout.status || COALESCE(' by ' || v_payout.processed_by_email, '')
        );
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;
    SELECT full_name INTO v_aff_name FROM public.profiles WHERE id = v_payout.user_id;

    v_actor_email := COALESCE(v_actor_email, 'Admin');
    v_actor_role := COALESCE(v_actor_role, 'admin');

    UPDATE public.payouts
    SET status = 'completed',
        payout_method = 'manual_bank',
        manual_receipt_note = v_clean_note,
        failure_reason = NULL,
        processed_by = v_admin_id,
        processed_by_email = v_actor_email,
        processed_at = v_now,
        updated_at = v_now
    WHERE id = p_payout_id;

    -- Auto-resolve all linked admin notifications
    UPDATE public.admin_notifications
    SET is_resolved = true,
        resolved_by = v_admin_id,
        resolved_by_email = v_actor_email,
        resolved_note = 'Paid manually (' || v_clean_note || ')',
        resolved_at = v_now
    WHERE payout_id = p_payout_id
      AND is_resolved = false;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_admin_id,
        v_payout.user_id,
        'PAYOUT_MANUAL_COMPLETED',
        jsonb_build_object(
            'payout_id', p_payout_id,
            'amount', v_payout.amount,
            'receipt_note', v_clean_note,
            'actor_email', v_actor_email
        )
    );

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        v_actor_email,
        v_actor_role,
        'PAYOUT_MANUAL_COMPLETED',
        'payouts',
        p_payout_id::text,
        COALESCE(v_aff_name, 'Affiliate') || ' (₦' || v_payout.amount || ')',
        jsonb_build_object('status', v_payout.status),
        jsonb_build_object('status', 'completed', 'payout_method', 'manual_bank', 'manual_receipt_note', v_clean_note),
        jsonb_build_object('amount', v_payout.amount)
    );

    RETURN jsonb_build_object(
        'success', true,
        'status', 'completed',
        'processed_by_email', v_actor_email
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_record_manual_payout(UUID, TEXT) TO authenticated, service_role;

-- 5.4 Update admin_process_payout to enforce can_process_payouts, set processed_by_email, and resolve alerts
CREATE OR REPLACE FUNCTION public.admin_process_payout(
    p_payout_id UUID,
    p_action TEXT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_payout RECORD;
    v_wallet RECORD;
    v_bal_before NUMERIC(12, 2);
    v_bal_after NUMERIC(12, 2);
    v_aff_name TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF NOT public.can_process_payouts(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to process payouts.';
    END IF;

    IF p_action NOT IN ('approve', 'reject') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid action. Must be approve or reject.');
    END IF;

    SELECT * INTO v_payout FROM public.payouts WHERE id = p_payout_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Payout record not found.');
    END IF;

    IF v_payout.status <> 'pending' THEN
        RETURN jsonb_build_object(
            'success', false,
            'message', 'Already ' || v_payout.status || COALESCE(' by ' || v_payout.processed_by_email, '')
        );
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;
    SELECT full_name INTO v_aff_name FROM public.profiles WHERE id = v_payout.user_id;

    v_actor_email := COALESCE(v_actor_email, 'Admin');
    v_actor_role := COALESCE(v_actor_role, 'admin');

    IF p_action = 'approve' THEN
        UPDATE public.payouts
        SET status = 'completed',
            payout_method = 'manual_bank',
            manual_receipt_note = COALESCE(NULLIF(TRIM(p_notes), ''), 'Approved by admin'),
            failure_reason = NULL,
            processed_at = v_now,
            processed_by = v_admin_id,
            processed_by_email = v_actor_email,
            notes = p_notes,
            updated_at = v_now
        WHERE id = p_payout_id;

        UPDATE public.admin_notifications
        SET is_resolved = true,
            resolved_by = v_admin_id,
            resolved_by_email = v_actor_email,
            resolved_note = 'Approved (' || COALESCE(NULLIF(TRIM(p_notes), ''), 'Manual approval') || ')',
            resolved_at = v_now
        WHERE payout_id = p_payout_id
          AND is_resolved = false;

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_admin_id,
            v_payout.user_id,
            'WITHDRAWAL_APPROVED',
            jsonb_build_object('payout_id', p_payout_id, 'amount', v_payout.amount, 'notes', p_notes, 'actor_email', v_actor_email)
        );

        RETURN jsonb_build_object('success', true, 'action', 'approved');

    ELSE -- reject & atomically refund
        UPDATE public.payouts
        SET status = 'rejected',
            processed_at = v_now,
            processed_by = v_admin_id,
            processed_by_email = v_actor_email,
            notes = COALESCE(p_notes, 'Rejected by admin'),
            updated_at = v_now
        WHERE id = p_payout_id;

        SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_payout.user_id FOR UPDATE;
        v_bal_before := COALESCE(v_wallet.balance, 0.00);
        v_bal_after := v_bal_before + v_payout.amount;

        UPDATE public.wallets
        SET balance = v_bal_after,
            total_withdrawn = GREATEST(0.00, total_withdrawn - v_payout.amount),
            updated_at = v_now
        WHERE user_id = v_payout.user_id;

        INSERT INTO public.wallet_transactions (
            user_id, type, amount, balance_before, balance_after, reference, description, metadata
        ) VALUES (
            v_payout.user_id,
            'withdrawal_refund',
            v_payout.amount,
            v_bal_before,
            v_bal_after,
            v_payout.reference,
            'Refund for rejected withdrawal: ' || COALESCE(p_notes, 'Rejected by admin'),
            jsonb_build_object('payout_id', p_payout_id, 'reason', p_notes)
        );

        UPDATE public.admin_notifications
        SET is_resolved = true,
            resolved_by = v_admin_id,
            resolved_by_email = v_actor_email,
            resolved_note = 'Payout rejected & refunded (' || COALESCE(p_notes, 'Rejected by admin') || ')',
            resolved_at = v_now
        WHERE payout_id = p_payout_id
          AND is_resolved = false;

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_admin_id,
            v_payout.user_id,
            'WITHDRAWAL_REJECTED',
            jsonb_build_object('payout_id', p_payout_id, 'amount', v_payout.amount, 'reason', p_notes, 'actor_email', v_actor_email)
        );

        INSERT INTO public.system_audit_logs (
            actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
            old_data, new_data, metadata
        ) VALUES (
            v_admin_id,
            v_actor_email,
            v_actor_role,
            'WITHDRAWAL_REJECTED',
            'payouts',
            p_payout_id::text,
            COALESCE(v_aff_name, 'Affiliate') || ' (₦' || v_payout.amount || ')',
            jsonb_build_object('status', v_payout.status),
            jsonb_build_object('status', 'rejected', 'notes', COALESCE(p_notes, 'Rejected by admin')),
            jsonb_build_object('refunded_amount', v_payout.amount)
        );

        RETURN jsonb_build_object('success', true, 'action', 'rejected', 'refunded_amount', v_payout.amount);
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
