-- ==============================================================================
-- Migration: 20261218_admin_email_audit_alerts.sql
-- Purpose:   1. Enable pg_net safely for non-blocking Edge Function webhook calls
--            2. Add email alert toggle columns to public.system_settings
--            3. Create public.admin_email_logs with Super Admin RLS
--            4. Create queue_admin_email_alert() & triggers for signups, Pro
--               upgrades, partner requests, bulk batches, withdrawals,
--               support inquiries, and high-priority security audit events
--            5. Add super_admin_update_email_alert_settings() RPC
-- ==============================================================================

-- 1. Enable pg_net safely
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 2. Add Email Alert Settings columns to public.system_settings
ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS admin_email_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS admin_alert_recipient_email TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS email_alert_new_signup BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_alert_pro_upgrade BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_alert_partner_request BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_alert_withdrawal BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_alert_support_inquiry BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_alert_security BOOLEAN NOT NULL DEFAULT true;

-- 3. Email Delivery Log Table (public.admin_email_logs)
CREATE TABLE IF NOT EXISTS public.admin_email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_category TEXT NOT NULL CHECK (
        event_category IN ('new_signup', 'pro_upgrade', 'partner_request', 'withdrawal', 'support_inquiry', 'security', 'test')
    ),
    subject TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    provider TEXT NULL CHECK (provider IS NULL OR provider IN ('resend', 'brevo', 'none')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'skipped', 'failed')),
    error_message TEXT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admin_email_logs_created
    ON public.admin_email_logs(created_at DESC);

ALTER TABLE public.admin_email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admins can view email logs" ON public.admin_email_logs;
CREATE POLICY "Super Admins can view email logs"
    ON public.admin_email_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'super_admin'
        )
    );

-- 4. Non-Blocking Queue Helper: public.queue_admin_email_alert()
CREATE OR REPLACE FUNCTION public.queue_admin_email_alert(
    p_category TEXT,
    p_subject TEXT,
    p_summary TEXT,
    p_details JSONB DEFAULT '{}'::jsonb,
    p_reply_to TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
    v_settings RECORD;
    v_cat_enabled BOOLEAN := true;
    v_recipient TEXT;
    v_log_id UUID;
    v_payload JSONB;
BEGIN
    SELECT
        admin_email_alerts_enabled,
        admin_alert_recipient_email,
        email_alert_new_signup,
        email_alert_pro_upgrade,
        email_alert_partner_request,
        email_alert_withdrawal,
        email_alert_support_inquiry,
        email_alert_security
    INTO v_settings
    FROM public.system_settings
    WHERE id = 'global';

    IF FOUND THEN
        IF COALESCE(v_settings.admin_email_alerts_enabled, true) = false THEN
            RETURN;
        END IF;

        v_cat_enabled := CASE p_category
            WHEN 'new_signup' THEN COALESCE(v_settings.email_alert_new_signup, true)
            WHEN 'pro_upgrade' THEN COALESCE(v_settings.email_alert_pro_upgrade, true)
            WHEN 'partner_request' THEN COALESCE(v_settings.email_alert_partner_request, true)
            WHEN 'withdrawal' THEN COALESCE(v_settings.email_alert_withdrawal, true)
            WHEN 'support_inquiry' THEN COALESCE(v_settings.email_alert_support_inquiry, true)
            WHEN 'security' THEN COALESCE(v_settings.email_alert_security, true)
            WHEN 'test' THEN true
            ELSE true
        END;

        IF NOT v_cat_enabled THEN
            RETURN;
        END IF;

        v_recipient := NULLIF(TRIM(COALESCE(v_settings.admin_alert_recipient_email, '')), '');
    END IF;

    IF v_recipient IS NULL THEN
        SELECT u.email
        INTO v_recipient
        FROM auth.users u
        JOIN public.profiles p ON p.id = u.id
        WHERE p.role = 'super_admin'
        ORDER BY p.created_at ASC
        LIMIT 1;
    END IF;

    IF v_recipient IS NULL OR TRIM(v_recipient) = '' THEN
        RETURN;
    END IF;

    INSERT INTO public.admin_email_logs (
        event_category, subject, recipient_email, status, metadata
    ) VALUES (
        p_category,
        p_subject,
        v_recipient,
        'queued',
        COALESCE(p_details, '{}'::jsonb)
    )
    RETURNING id INTO v_log_id;

    v_payload := jsonb_build_object(
        'log_id', v_log_id,
        'category', p_category,
        'subject', p_subject,
        'summary', p_summary,
        'recipient_email', v_recipient,
        'reply_to', p_reply_to,
        'details', COALESCE(p_details, '{}'::jsonb)
    );

    BEGIN
        PERFORM net.http_post(
            url := 'https://hmhhequtzlrhngdemqny.supabase.co/functions/v1/send-admin-alert-email',
            headers := jsonb_build_object('Content-Type', 'application/json'),
            body := v_payload
        );
    EXCEPTION WHEN OTHERS THEN
        UPDATE public.admin_email_logs
        SET status = 'failed',
            error_message = 'pg_net dispatch error: ' || SQLERRM
        WHERE id = v_log_id;
    END;
EXCEPTION WHEN OTHERS THEN
    -- Never block core user transactions if email queueing fails
    NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- 5. Event Triggers

-- 5.1 New User Sign-Up (profiles AFTER INSERT)
CREATE OR REPLACE FUNCTION public.email_alert_on_new_signup()
RETURNS TRIGGER AS $$
DECLARE
    v_email TEXT;
    v_ref_code TEXT := NULL;
BEGIN
    SELECT email INTO v_email FROM auth.users WHERE id = NEW.id;
    IF NEW.referred_by IS NOT NULL THEN
        SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = NEW.referred_by;
    END IF;

    PERFORM public.queue_admin_email_alert(
        'new_signup',
        'New JAMBStar Sign-Up: ' || COALESCE(NULLIF(TRIM(NEW.full_name), ''), COALESCE(v_email, 'Candidate')),
        'A new user registered on JAMBStar.',
        jsonb_build_object(
            'User Name', COALESCE(NEW.full_name, 'Candidate'),
            'Email', COALESCE(v_email, 'Unknown'),
            'Account Type', CASE WHEN NEW.account_label = 'organization' THEN 'Organization' ELSE 'Individual' END,
            'Organization Name', COALESCE(NEW.organization_name, 'N/A'),
            'Track', COALESCE(NEW.track, 'Science'),
            'Referral Code Used', COALESCE(v_ref_code, 'None')
        ),
        v_email
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_new_signup ON public.profiles;
CREATE TRIGGER trg_email_alert_new_signup
    AFTER INSERT ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_new_signup();

-- 5.2 Pro Upgrade (profiles AFTER UPDATE when OLD.is_pro = false AND NEW.is_pro = true)
CREATE OR REPLACE FUNCTION public.email_alert_on_pro_upgrade()
RETURNS TRIGGER AS $$
DECLARE
    v_email TEXT;
    v_ref_email TEXT := NULL;
BEGIN
    IF COALESCE(OLD.is_pro, false) = false AND NEW.is_pro = true THEN
        SELECT email INTO v_email FROM auth.users WHERE id = NEW.id;
        IF NEW.referred_by IS NOT NULL THEN
            SELECT email INTO v_ref_email FROM auth.users WHERE id = NEW.referred_by;
        END IF;

        PERFORM public.queue_admin_email_alert(
            'pro_upgrade',
            'JAMBStar Pro Upgrade: ' || COALESCE(NULLIF(TRIM(NEW.full_name), ''), COALESCE(v_email, 'Candidate')),
            'A candidate account has been upgraded to JAMBStar Pro.',
            jsonb_build_object(
                'User Name', COALESCE(NEW.full_name, 'Candidate'),
                'Email', COALESCE(v_email, 'Unknown'),
                'Tier', 'Pro',
                'Referred By', COALESCE(v_ref_email, 'Direct / None')
            ),
            v_email
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_pro_upgrade ON public.profiles;
CREATE TRIGGER trg_email_alert_pro_upgrade
    AFTER UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_pro_upgrade();

-- 5.3 Partner Application Submitted (partner_applications AFTER INSERT)
CREATE OR REPLACE FUNCTION public.email_alert_on_partner_application()
RETURNS TRIGGER AS $$
DECLARE
    v_email TEXT;
    v_tier_label TEXT;
BEGIN
    SELECT email INTO v_email FROM auth.users WHERE id = NEW.user_id;
    v_tier_label := CASE
        WHEN NEW.requested_tier = 'coaching_center' THEN 'Coaching Center / Organization'
        ELSE 'VIP Campus Creator'
    END;

    PERFORM public.queue_admin_email_alert(
        'partner_request',
        'New Partner Application: ' || COALESCE(NEW.organization_or_brand_name, v_tier_label),
        'A new partnership application requires admin review.',
        jsonb_build_object(
            'Applicant Email', COALESCE(v_email, 'Unknown'),
            'Requested Tier', v_tier_label,
            'Brand / Center Name', COALESCE(NEW.organization_or_brand_name, 'N/A'),
            'Preferred Settlement Mode', COALESCE(NEW.preferred_settlement_mode, 'N/A'),
            'Status', NEW.status
        ),
        v_email
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_partner_application ON public.partner_applications;
CREATE TRIGGER trg_email_alert_partner_application
    AFTER INSERT ON public.partner_applications
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_partner_application();

-- 5.4 Bulk Coaching Settlement Batch Submitted (bulk_settlement_batches AFTER INSERT)
CREATE OR REPLACE FUNCTION public.email_alert_on_bulk_batch()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM public.queue_admin_email_alert(
        'partner_request',
        'Bulk Coaching Batch Submitted: ' || COALESCE(NEW.organization_name, NEW.center_email),
        'A Coaching Center submitted a bulk cash settlement batch for verification.',
        jsonb_build_object(
            'Center Email', NEW.center_email,
            'Organization', COALESCE(NEW.organization_name, 'N/A'),
            'Student Count', NEW.student_count::text,
            'Gross Collected', '₦' || TRIM(TO_CHAR(NEW.gross_collected, 'FM999,999,990')),
            'Center Share Retained', '₦' || TRIM(TO_CHAR(NEW.center_commission_retained, 'FM999,999,990')),
            'Net Remitted to JAMBStar', '₦' || TRIM(TO_CHAR(NEW.net_remitted_to_platform, 'FM999,999,990')),
            'Bank Receipt Reference', NEW.payment_receipt_note
        ),
        NEW.center_email
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_bulk_batch ON public.bulk_settlement_batches;
CREATE TRIGGER trg_email_alert_bulk_batch
    AFTER INSERT ON public.bulk_settlement_batches
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_bulk_batch();

-- 5.5 Affiliate Withdrawal Requested (payouts AFTER INSERT)
CREATE OR REPLACE FUNCTION public.email_alert_on_withdrawal()
RETURNS TRIGGER AS $$
DECLARE
    v_email TEXT;
BEGIN
    SELECT email INTO v_email FROM auth.users WHERE id = NEW.user_id;

    PERFORM public.queue_admin_email_alert(
        'withdrawal',
        'New Withdrawal Request: ₦' || TRIM(TO_CHAR(NEW.amount, 'FM999,999,990')),
        'An affiliate partner requested a withdrawal payout.',
        jsonb_build_object(
            'Affiliate Email', COALESCE(v_email, 'Unknown'),
            'Amount', '₦' || TRIM(TO_CHAR(NEW.amount, 'FM999,999,990')),
            'Bank Name', COALESCE(NEW.bank_name, 'N/A'),
            'Account Number', COALESCE(NEW.account_number, 'N/A'),
            'Account Name', COALESCE(NEW.account_name, 'N/A'),
            'Status', NEW.status
        ),
        v_email
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_withdrawal ON public.payouts;
CREATE TRIGGER trg_email_alert_withdrawal
    AFTER INSERT ON public.payouts
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_withdrawal();

-- 5.6 Contact Form & Support Inquiry (ticket_messages AFTER INSERT for non-admin senders)
CREATE OR REPLACE FUNCTION public.email_alert_on_support_inquiry()
RETURNS TRIGGER AS $$
DECLARE
    v_ticket RECORD;
    v_sender_role TEXT := 'student';
    v_sender_email TEXT := NULL;
BEGIN
    IF NEW.sender_id IS NOT NULL THEN
        SELECT role INTO v_sender_role FROM public.profiles WHERE id = NEW.sender_id;
        IF v_sender_role IN ('admin', 'super_admin') THEN
            RETURN NEW;
        END IF;
        SELECT email INTO v_sender_email FROM auth.users WHERE id = NEW.sender_id;
    END IF;

    SELECT * INTO v_ticket FROM public.support_tickets WHERE id = NEW.ticket_id;
    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    v_sender_email := COALESCE(NULLIF(TRIM(COALESCE(v_ticket.guest_email, '')), ''), v_sender_email);

    PERFORM public.queue_admin_email_alert(
        'support_inquiry',
        'Support Inquiry [' || COALESCE(v_ticket.category, 'General') || ']: ' || COALESCE(NEW.sender_name, v_ticket.guest_name, 'Visitor'),
        NEW.message,
        jsonb_build_object(
            'Sender Name', COALESCE(NEW.sender_name, v_ticket.guest_name, 'Visitor'),
            'Sender Email', COALESCE(v_sender_email, 'Not provided'),
            'Category', COALESCE(v_ticket.category, 'General'),
            'Subject', COALESCE(v_ticket.subject, 'Support Inquiry'),
            'Ticket ID', v_ticket.id::text
        ),
        v_sender_email
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_support_inquiry ON public.ticket_messages;
CREATE TRIGGER trg_email_alert_support_inquiry
    AFTER INSERT ON public.ticket_messages
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_support_inquiry();

-- 5.7 High-Priority Security & Admin Audit Events (system_audit_logs AFTER INSERT)
CREATE OR REPLACE FUNCTION public.email_alert_on_security_audit()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.action IN (
        'FAILED_LOGIN_BURST',
        'BANK_DETAILS_UPDATED',
        'ADMIN_PERMISSIONS_CHANGED',
        'ADMIN_ROLE_CHANGED',
        'PAYOUT_MANUAL_COMPLETED',
        'SYSTEM_SETTING_UPDATED'
    ) THEN
        PERFORM public.queue_admin_email_alert(
            'security',
            'Security Audit Alert: ' || NEW.action,
            'A high-priority security or administrative event was recorded in system_audit_logs.',
            jsonb_build_object(
                'Action', NEW.action,
                'Actor Email', COALESCE(NEW.actor_email, 'System'),
                'Actor Role', COALESCE(NEW.actor_role, 'system'),
                'Target Table', NEW.target_table,
                'Target', COALESCE(NEW.target_label, NEW.target_id, 'N/A'),
                'Recorded At', TO_CHAR(NEW.created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD HH24:MI:SS') || ' WAT'
            ),
            NULL
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_email_alert_security_audit ON public.system_audit_logs;
CREATE TRIGGER trg_email_alert_security_audit
    AFTER INSERT ON public.system_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.email_alert_on_security_audit();

-- 6. Super Admin RPC to Update Email Alert Settings
CREATE OR REPLACE FUNCTION public.super_admin_update_email_alert_settings(
    p_enabled BOOLEAN,
    p_recipient_email TEXT,
    p_new_signup BOOLEAN,
    p_pro_upgrade BOOLEAN,
    p_partner_request BOOLEAN,
    p_withdrawal BOOLEAN,
    p_support_inquiry BOOLEAN,
    p_security BOOLEAN
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_role TEXT;
    v_actor_email TEXT;
    v_clean_email TEXT := TRIM(COALESCE(p_recipient_email, ''));
BEGIN
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;
    IF v_actor_role IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Unauthorized: Only Super Admin can update email alert settings.';
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;

    UPDATE public.system_settings
    SET admin_email_alerts_enabled = COALESCE(p_enabled, true),
        admin_alert_recipient_email = v_clean_email,
        email_alert_new_signup = COALESCE(p_new_signup, true),
        email_alert_pro_upgrade = COALESCE(p_pro_upgrade, true),
        email_alert_partner_request = COALESCE(p_partner_request, true),
        email_alert_withdrawal = COALESCE(p_withdrawal, true),
        email_alert_support_inquiry = COALESCE(p_support_inquiry, true),
        email_alert_security = COALESCE(p_security, true),
        updated_at = timezone('utc'::text, now())
    WHERE id = 'global';

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        COALESCE(v_actor_email, 'Super Admin'),
        'super_admin',
        'EMAIL_ALERT_SETTINGS_UPDATED',
        'system_settings',
        'global',
        'Admin Email Audit Alerts',
        NULL,
        jsonb_build_object(
            'admin_email_alerts_enabled', COALESCE(p_enabled, true),
            'admin_alert_recipient_email', v_clean_email,
            'email_alert_new_signup', COALESCE(p_new_signup, true),
            'email_alert_pro_upgrade', COALESCE(p_pro_upgrade, true),
            'email_alert_partner_request', COALESCE(p_partner_request, true),
            'email_alert_withdrawal', COALESCE(p_withdrawal, true),
            'email_alert_support_inquiry', COALESCE(p_support_inquiry, true),
            'email_alert_security', COALESCE(p_security, true)
        ),
        '{}'::jsonb
    );

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.super_admin_update_email_alert_settings(
    BOOLEAN, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN
) TO authenticated, service_role;
