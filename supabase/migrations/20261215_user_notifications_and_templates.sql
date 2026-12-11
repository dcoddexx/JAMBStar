-- ==============================================================================
-- Migration: 20261215_user_notifications_and_templates.sql
-- Purpose:   1. Add can_manage_notifications RBAC flag (default true for admins)
--            2. Create user_notifications & notification_templates tables + RLS + Realtime
--            3. Seed 17 customizable notification templates (zero em dashes)
--            4. Create dispatch_user_notification() + event triggers + RPC hooks
--            5. Fix stale pending partner_applications on approval
--            6. Add client & admin notification RPCs
-- ==============================================================================

-- ==============================================================================
-- 1. ADMIN PERMISSION: can_manage_notifications (DEFAULT TRUE)
-- ==============================================================================
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS can_manage_notifications BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.can_manage_notifications(uid UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = uid
          AND (
              role = 'super_admin'
              OR (role = 'admin' AND COALESCE(can_manage_notifications, true) = true)
          )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION public.can_manage_notifications(UUID) TO authenticated, service_role;

-- Update profile protection trigger so non-admins cannot tamper with can_manage_notifications
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER AS $$
BEGIN
    IF current_setting('app.bypass_profile_protection', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
        NEW.tier := OLD.tier;
        NEW.is_pro := OLD.is_pro;
        NEW.role := OLD.role;
        NEW.can_manage_pro := OLD.can_manage_pro;
        NEW.can_manage_monetization_invites := OLD.can_manage_monetization_invites;
        NEW.can_view_monetization := OLD.can_view_monetization;
        NEW.can_manage_maintenance := OLD.can_manage_maintenance;
        NEW.can_process_payouts := OLD.can_process_payouts;
        NEW.can_manage_partners := OLD.can_manage_partners;
        NEW.can_manage_notifications := OLD.can_manage_notifications;
        NEW.current_reward_rate := OLD.current_reward_rate;
        NEW.pending_tier_offer := OLD.pending_tier_offer;
        NEW.referred_by := OLD.referred_by;
        NEW.account_label := OLD.account_label;
        NEW.partner_tier := OLD.partner_tier;
        NEW.custom_commission_rate := OLD.custom_commission_rate;
        NEW.creator_milestones_awarded := OLD.creator_milestones_awarded;
        IF OLD.partner_tier <> 'coaching_center' THEN
            NEW.coaching_settlement_mode := OLD.coaching_settlement_mode;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ==============================================================================
-- 2. USER NOTIFICATIONS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.user_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general' CHECK (
        category IN ('welcome', 'partnership', 'monetization', 'payout', 'account', 'admin', 'general')
    ),
    action_url TEXT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_read_created
    ON public.user_notifications(user_id, is_read, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.user_notifications;
CREATE POLICY "Users can view own notifications"
    ON public.user_notifications
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 3. NOTIFICATION TEMPLATES TABLE & DEFAULT SEEDS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.notification_templates (
    event_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (
        category IN ('welcome', 'partnership', 'monetization', 'payout', 'account', 'admin', 'general')
    ),
    title_template TEXT NOT NULL,
    message_template TEXT NOT NULL,
    default_title TEXT NOT NULL,
    default_message TEXT NOT NULL,
    available_placeholders TEXT[] NOT NULL DEFAULT '{}'::text[],
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by_email TEXT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view notification templates" ON public.notification_templates;
CREATE POLICY "Admins can view notification templates"
    ON public.notification_templates
    FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

INSERT INTO public.notification_templates (
    event_key, label, description, category,
    title_template, message_template, default_title, default_message,
    available_placeholders, is_enabled
) VALUES
(
    'welcome_individual',
    'Welcome Individual Student',
    'Sent automatically when a new Individual student registers.',
    'welcome',
    'Welcome to JAMBStar!',
    'Welcome to JAMBStar, {{user_name}}! Start practicing timed UTME CBT exams, worked past questions, and study guides right away.',
    'Welcome to JAMBStar!',
    'Welcome to JAMBStar, {{user_name}}! Start practicing timed UTME CBT exams, worked past questions, and study guides right away.',
    ARRAY['{{user_name}}'],
    true
),
(
    'welcome_organization_pending',
    'Welcome Organization (Pending Review)',
    'Sent when an Organization registers while auto-approval is turned off.',
    'welcome',
    'Organization Registration Received',
    'Welcome to JAMBStar, {{organization_name}}! Your Organization partner registration has been received and is under review. You will be notified as soon as your partner dashboard is activated.',
    'Organization Registration Received',
    'Welcome to JAMBStar, {{organization_name}}! Your Organization partner registration has been received and is under review. You will be notified as soon as your partner dashboard is activated.',
    ARRAY['{{user_name}}', '{{organization_name}}'],
    true
),
(
    'welcome_organization_active',
    'Welcome Organization (Auto-Activated)',
    'Sent when an Organization registers while auto-approval is enabled.',
    'welcome',
    'Coaching Center Account Active',
    'Welcome to JAMBStar, {{organization_name}}! Your Official Coaching Center partner account is active at {{rate}} per Pro student.',
    'Coaching Center Account Active',
    'Welcome to JAMBStar, {{organization_name}}! Your Official Coaching Center partner account is active at {{rate}} per Pro student.',
    ARRAY['{{user_name}}', '{{organization_name}}', '{{rate}}'],
    true
),
(
    'welcome_admin',
    'Welcome Admin Staff',
    'Sent when a user is created or promoted to Admin.',
    'admin',
    'Welcome to the JAMBStar Admin Team',
    'Welcome to the JAMBStar Admin Team, {{user_name}}! Open your Admin Portal to view your active permissions and tools.',
    'Welcome to the JAMBStar Admin Team',
    'Welcome to the JAMBStar Admin Team, {{user_name}}! Open your Admin Portal to view your active permissions and tools.',
    ARRAY['{{user_name}}'],
    true
),
(
    'partner_approved',
    'Partner Application Approved',
    'Sent when a VIP Campus Creator or Organization application is approved.',
    'partnership',
    'Partnership Approved!',
    'Congratulations! Your {{partner_label}} application has been approved at {{rate}} per Pro referral ({{settlement_mode}}).',
    'Partnership Approved!',
    'Congratulations! Your {{partner_label}} application has been approved at {{rate}} per Pro referral ({{settlement_mode}}).',
    ARRAY['{{user_name}}', '{{partner_label}}', '{{rate}}', '{{settlement_mode}}'],
    true
),
(
    'partner_rejected',
    'Partner Application Declined',
    'Sent when a partnership application is declined by an admin.',
    'partnership',
    'Partnership Application Update',
    'Your partnership application was not approved at this time. {{admin_note}}',
    'Partnership Application Update',
    'Your partnership application was not approved at this time. {{admin_note}}',
    ARRAY['{{user_name}}', '{{partner_label}}', '{{admin_note}}'],
    true
),
(
    'bulk_batch_approved',
    'Bulk Cash Batch Approved',
    'Sent to a Coaching Center when its bulk cash remittance batch is verified.',
    'partnership',
    'Bulk Cash Batch Verified',
    'Your Bulk Cash batch of {{student_count}} student(s) (Ref: {{receipt_note}}) has been verified and all valid accounts are now upgraded to JAMBStar Pro!',
    'Bulk Cash Batch Verified',
    'Your Bulk Cash batch of {{student_count}} student(s) (Ref: {{receipt_note}}) has been verified and all valid accounts are now upgraded to JAMBStar Pro!',
    ARRAY['{{organization_name}}', '{{student_count}}', '{{receipt_note}}'],
    true
),
(
    'bulk_batch_rejected',
    'Bulk Cash Batch Declined',
    'Sent to a Coaching Center when its bulk cash remittance batch is declined.',
    'partnership',
    'Bulk Cash Batch Declined',
    'Your Bulk Cash batch (Ref: {{receipt_note}}) was declined. {{admin_note}}',
    'Bulk Cash Batch Declined',
    'Your Bulk Cash batch (Ref: {{receipt_note}}) was declined. {{admin_note}}',
    ARRAY['{{organization_name}}', '{{receipt_note}}', '{{admin_note}}'],
    true
),
(
    'pro_upgraded',
    'JAMBStar Pro Activated',
    'Sent when a user upgrades to Pro via Paystack, Bulk Cash, or Admin grant.',
    'account',
    'JAMBStar Pro Unlocked!',
    'Your JAMBStar Pro access is now active! Enjoy unlimited UTME CBT mock exams, full explanations, and affiliate rewards.',
    'JAMBStar Pro Unlocked!',
    'Your JAMBStar Pro access is now active! Enjoy unlimited UTME CBT mock exams, full explanations, and affiliate rewards.',
    ARRAY['{{user_name}}'],
    true
),
(
    'pro_revoked',
    'JAMBStar Pro Changed to Free',
    'Sent when an admin changes a Pro user back to the Free tier.',
    'account',
    'Subscription Tier Updated',
    'Your JAMBStar Pro access has been changed back to the Free tier. {{admin_note}}',
    'Subscription Tier Updated',
    'Your JAMBStar Pro access has been changed back to the Free tier. {{admin_note}}',
    ARRAY['{{user_name}}', '{{admin_note}}'],
    true
),
(
    'affiliate_invited',
    'Affiliate Program Invitation',
    'Sent when a user is invited to join the JAMBStar Monetization Program.',
    'monetization',
    'Affiliate Invitation Unlocked',
    'You have been invited to join the JAMBStar Monetization & Referral Program! Open your Monetization tab to accept and start earning.',
    'Affiliate Invitation Unlocked',
    'You have been invited to join the JAMBStar Monetization & Referral Program! Open your Monetization tab to accept and start earning.',
    ARRAY['{{user_name}}'],
    true
),
(
    'tier_offer_sent',
    'New Reward Tier Offer',
    'Sent when a user unlocks or receives a higher per-referral reward offer.',
    'monetization',
    'New Reward Rate Offer: {{rate}}',
    'You have received a new reward tier offer of {{rate}} per Pro referral! Open your Monetization tab to accept it.',
    'New Reward Rate Offer: {{rate}}',
    'You have received a new reward tier offer of {{rate}} per Pro referral! Open your Monetization tab to accept it.',
    ARRAY['{{user_name}}', '{{rate}}'],
    true
),
(
    'payout_processing',
    'Withdrawal Processing',
    'Sent when a withdrawal request enters Paystack processing.',
    'payout',
    'Withdrawal Processing ({{amount}})',
    'Your withdrawal request of {{amount}} is now being processed via Paystack.',
    'Withdrawal Processing ({{amount}})',
    'Your withdrawal request of {{amount}} is now being processed via Paystack.',
    ARRAY['{{user_name}}', '{{amount}}'],
    true
),
(
    'payout_completed',
    'Payout Sent Successfully',
    'Sent when a withdrawal is completed via Paystack or manual bank transfer.',
    'payout',
    'Payout Sent: {{amount}}',
    'Your payout of {{amount}} has been sent! Reference: {{receipt_note}}.',
    'Payout Sent: {{amount}}',
    'Your payout of {{amount}} has been sent! Reference: {{receipt_note}}.',
    ARRAY['{{user_name}}', '{{amount}}', '{{receipt_note}}'],
    true
),
(
    'payout_rejected',
    'Withdrawal Declined & Refunded',
    'Sent when a withdrawal fails or is rejected and refunded to the wallet.',
    'payout',
    'Withdrawal Refunded ({{amount}})',
    'Your withdrawal request of {{amount}} could not be completed and has been refunded to your wallet. {{admin_note}}',
    'Withdrawal Refunded ({{amount}})',
    'Your withdrawal request of {{amount}} could not be completed and has been refunded to your wallet. {{admin_note}}',
    ARRAY['{{user_name}}', '{{amount}}', '{{admin_note}}'],
    true
),
(
    'creator_milestone',
    'VIP Creator Milestone Bonus',
    'Sent when a VIP Campus Creator hits 25 or 50 verified Pro referrals.',
    'monetization',
    'Creator Milestone Unlocked!',
    'Milestone unlocked! You reached {{milestone_count}} verified Pro referrals and earned a {{bonus_amount}} bonus plus an upgraded rate of {{rate}} per referral.',
    'Creator Milestone Unlocked!',
    'Milestone unlocked! You reached {{milestone_count}} verified Pro referrals and earned a {{bonus_amount}} bonus plus an upgraded rate of {{rate}} per referral.',
    ARRAY['{{user_name}}', '{{milestone_count}}', '{{bonus_amount}}', '{{rate}}'],
    true
),
(
    'admin_permissions_updated',
    'Admin Permissions Updated',
    'Sent when Super Admin updates an admin staff member permissions.',
    'admin',
    'Your Admin Permissions Were Updated',
    'Your JAMBStar Admin permissions were updated by Super Admin. Open your Admin Portal to review your access.',
    'Your Admin Permissions Were Updated',
    'Your JAMBStar Admin permissions were updated by Super Admin. Open your Admin Portal to review your access.',
    ARRAY['{{user_name}}'],
    true
)
ON CONFLICT (event_key) DO NOTHING;

-- ==============================================================================
-- 4. DISPATCH HELPER: dispatch_user_notification()
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.dispatch_user_notification(
    p_user_id UUID,
    p_event_key TEXT,
    p_vars JSONB DEFAULT '{}'::jsonb,
    p_action_url TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_tpl RECORD;
    v_title TEXT;
    v_message TEXT;
    v_key TEXT;
    v_val TEXT;
    v_notif_id UUID;
BEGIN
    IF p_user_id IS NULL OR p_event_key IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_tpl
    FROM public.notification_templates
    WHERE event_key = p_event_key;

    IF NOT FOUND OR v_tpl.is_enabled = false THEN
        RETURN NULL;
    END IF;

    v_title := v_tpl.title_template;
    v_message := v_tpl.message_template;

    IF p_vars IS NOT NULL THEN
        FOR v_key, v_val IN SELECT key, value FROM jsonb_each_text(p_vars) LOOP
            v_title := REPLACE(v_title, '{{' || v_key || '}}', COALESCE(v_val, ''));
            v_message := REPLACE(v_message, '{{' || v_key || '}}', COALESCE(v_val, ''));
        END LOOP;
    END IF;

    -- Strip any unmatched placeholder tokens cleanly
    v_title := TRIM(REGEXP_REPLACE(v_title, '\{\{[^}]+\}\}', '', 'g'));
    v_message := TRIM(REGEXP_REPLACE(v_message, '\{\{[^}]+\}\}', '', 'g'));

    INSERT INTO public.user_notifications (
        user_id, event_key, title, message, category, action_url
    ) VALUES (
        p_user_id,
        p_event_key,
        v_title,
        v_message,
        v_tpl.category,
        p_action_url
    )
    RETURNING id INTO v_notif_id;

    RETURN v_notif_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.dispatch_user_notification(UUID, TEXT, JSONB, TEXT) TO service_role;

-- ==============================================================================
-- 5. AUTOMATED TRIGGERS & UPDATED RPC HOOKS
-- ==============================================================================

-- 5.1 Update handle_new_user() to dispatch welcome notifications on sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_raw_ref TEXT;
    v_referrer_id UUID := NULL;
    v_account_label TEXT;
    v_org_name TEXT;
    v_full_name TEXT;
    v_role TEXT;
    v_auto_approve BOOLEAN := false;
    v_partner_tier TEXT := 'student';
    v_settlement_mode TEXT := NULL;
    v_custom_rate NUMERIC(12, 2) := NULL;
    v_monet_status TEXT := 'none';
    v_tier TEXT := COALESCE(NEW.raw_user_meta_data->>'tier', 'free');
    v_is_pro BOOLEAN := false;
    v_gen_code TEXT := NULL;
BEGIN
    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    v_raw_ref := TRIM(COALESCE(NEW.raw_user_meta_data->>'referral_code', ''));
    v_full_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), 'Student Candidate');
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'student');

    v_account_label := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'account_label', 'individual')));
    IF v_account_label NOT IN ('individual', 'organization') THEN
        v_account_label := 'individual';
    END IF;

    v_org_name := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'organization_name', '')), '');

    IF v_raw_ref <> '' THEN
        SELECT id INTO v_referrer_id
        FROM public.profiles
        WHERE UPPER(referral_code) = UPPER(v_raw_ref)
          AND monetization_status = 'active'
          AND id <> NEW.id
        LIMIT 1;
    END IF;

    IF v_account_label = 'organization' THEN
        SELECT COALESCE(auto_approve_org_signup, false)
        INTO v_auto_approve
        FROM public.system_settings
        WHERE id = 'global';

        IF v_auto_approve THEN
            v_partner_tier := 'coaching_center';
            v_settlement_mode := 'online_code';
            v_custom_rate := 450.00;
            v_monet_status := 'active';
            v_tier := 'pro';
            v_is_pro := true;
            v_gen_code := 'ORG-' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', ''), 1, 6));
        END IF;
    END IF;

    INSERT INTO public.profiles (
        id, full_name, avatar_url, track, gender, tier, is_pro, role, referred_by,
        account_label, partner_tier, organization_name, coaching_settlement_mode,
        custom_commission_rate, monetization_status, referral_code, can_manage_notifications
    ) VALUES (
        NEW.id,
        v_full_name,
        NEW.raw_user_meta_data->>'avatar_url',
        COALESCE(NEW.raw_user_meta_data->>'track', 'Science'),
        COALESCE(NEW.raw_user_meta_data->>'gender', 'male'),
        v_tier,
        v_is_pro,
        v_role,
        v_referrer_id,
        v_account_label,
        v_partner_tier,
        v_org_name,
        v_settlement_mode,
        v_custom_rate,
        v_monet_status,
        v_gen_code,
        true
    );

    -- If Organization sign-up and auto_approve is OFF, queue pending partner application
    IF v_account_label = 'organization' AND NOT v_auto_approve THEN
        INSERT INTO public.partner_applications (
            user_id,
            requested_label,
            requested_tier,
            organization_or_brand_name,
            preferred_settlement_mode,
            audience_info,
            status
        ) VALUES (
            NEW.id,
            'organization',
            'coaching_center',
            COALESCE(v_org_name, v_full_name),
            'online_code',
            'Submitted during account registration',
            'pending'
        );
    END IF;

    IF v_referrer_id IS NOT NULL THEN
        INSERT INTO public.referrals (
            referrer_id, referred_id, reward_amount, status
        ) VALUES (
            v_referrer_id, NEW.id, 0.00, 'pending'
        ) ON CONFLICT (referred_id) DO NOTHING;

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            NEW.id,
            v_referrer_id,
            'REFERRAL_REGISTERED',
            jsonb_build_object(
                'referred_user_id', NEW.id,
                'referral_code', v_raw_ref
            )
        );
    END IF;

    -- Dispatch Welcome Notification
    IF v_role IN ('admin', 'super_admin') THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'welcome_admin',
            jsonb_build_object('user_name', v_full_name),
            '/admin'
        );
    ELSIF v_account_label = 'organization' AND v_auto_approve THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'welcome_organization_active',
            jsonb_build_object(
                'user_name', v_full_name,
                'organization_name', COALESCE(v_org_name, v_full_name),
                'rate', '₦450'
            ),
            '/dashboard?tab=monetization'
        );
    ELSIF v_account_label = 'organization' THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'welcome_organization_pending',
            jsonb_build_object(
                'user_name', v_full_name,
                'organization_name', COALESCE(v_org_name, v_full_name)
            ),
            '/dashboard?tab=monetization'
        );
    ELSE
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'welcome_individual',
            jsonb_build_object('user_name', v_full_name),
            '/dashboard?tab=cbt'
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5.2 Update review_partner_application() to close stale pending rows & dispatch notifications
CREATE OR REPLACE FUNCTION public.review_partner_application(
    p_application_id UUID,
    p_decision TEXT,
    p_custom_rate NUMERIC DEFAULT NULL,
    p_settlement_mode TEXT DEFAULT NULL,
    p_admin_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_app RECORD;
    v_prof RECORD;
    v_final_rate NUMERIC(12, 2);
    v_final_mode TEXT;
    v_ref_code TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_partner_label TEXT;
    v_mode_label TEXT;
BEGIN
    IF NOT public.can_manage_partners(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to manage partner applications.';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid decision.');
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    SELECT * INTO v_app FROM public.partner_applications WHERE id = p_application_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Application not found.');
    END IF;

    IF v_app.status <> 'pending' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Application already ' || v_app.status || '.');
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;
    v_actor_email := COALESCE(v_actor_email, 'Admin');
    v_actor_role := COALESCE(v_actor_role, 'admin');

    UPDATE public.partner_applications
    SET status = p_decision,
        admin_note = NULLIF(TRIM(COALESCE(p_admin_note, '')), ''),
        reviewed_by = v_admin_id,
        reviewed_by_email = v_actor_email,
        reviewed_at = v_now
    WHERE id = p_application_id;

    SELECT * INTO v_prof FROM public.profiles WHERE id = v_app.user_id FOR UPDATE;

    v_partner_label := CASE
        WHEN v_app.requested_tier = 'coaching_center' THEN 'Official Coaching Center'
        ELSE 'VIP Campus Creator'
    END;

    IF p_decision = 'approved' THEN
        -- Close any other stale pending applications for this user so UI never reverts
        UPDATE public.partner_applications
        SET status = 'approved',
            admin_note = COALESCE(admin_note, 'Superseded by approved application'),
            reviewed_by = v_admin_id,
            reviewed_by_email = v_actor_email,
            reviewed_at = v_now
        WHERE user_id = v_app.user_id
          AND status = 'pending'
          AND id <> p_application_id;

        v_final_rate := COALESCE(
            p_custom_rate,
            CASE WHEN v_app.requested_tier = 'coaching_center' THEN 450.00 ELSE 400.00 END
        );
        v_final_mode := CASE
            WHEN v_app.requested_tier = 'coaching_center'
            THEN COALESCE(p_settlement_mode, v_app.preferred_settlement_mode, 'online_code')
            ELSE NULL
        END;

        v_ref_code := v_prof.referral_code;
        IF v_ref_code IS NULL OR TRIM(v_ref_code) = '' THEN
            v_ref_code := (CASE WHEN v_app.requested_label = 'organization' THEN 'ORG-' ELSE 'VIP-' END) ||
                          UPPER(SUBSTRING(REPLACE(v_app.user_id::text, '-', ''), 1, 6));
        END IF;

        UPDATE public.profiles
        SET account_label = v_app.requested_label,
            partner_tier = v_app.requested_tier,
            organization_name = CASE WHEN v_app.requested_label = 'organization' THEN v_app.organization_or_brand_name ELSE organization_name END,
            coaching_settlement_mode = v_final_mode,
            custom_commission_rate = v_final_rate,
            monetization_status = 'active',
            referral_code = v_ref_code,
            tier = 'pro',
            is_pro = true,
            updated_at = v_now
        WHERE id = v_app.user_id;

        INSERT INTO public.wallets (user_id, balance, total_earned, total_withdrawn)
        VALUES (v_app.user_id, 0.00, 0.00, 0.00)
        ON CONFLICT (user_id) DO NOTHING;

        v_mode_label := CASE v_final_mode
            WHEN 'bulk_cash' THEN 'Bulk Cash Collection'
            WHEN 'both' THEN 'Online Code + Bulk Cash'
            WHEN 'online_code' THEN 'Online Referral Code'
            ELSE 'Creator Affiliate'
        END;

        PERFORM public.dispatch_user_notification(
            v_app.user_id,
            'partner_approved',
            jsonb_build_object(
                'user_name', COALESCE(v_prof.full_name, 'Partner'),
                'partner_label', v_partner_label,
                'rate', '₦' || TRIM(TO_CHAR(v_final_rate, 'FM999,999,990')),
                'settlement_mode', v_mode_label
            ),
            '/dashboard?tab=monetization'
        );
    ELSE
        PERFORM public.dispatch_user_notification(
            v_app.user_id,
            'partner_rejected',
            jsonb_build_object(
                'user_name', COALESCE(v_prof.full_name, 'Candidate'),
                'partner_label', v_partner_label,
                'admin_note', COALESCE(NULLIF(TRIM(COALESCE(p_admin_note, '')), ''), 'Please contact support for details.')
            ),
            '/dashboard?tab=monetization'
        );
    END IF;

    -- Resolve linked PARTNER_APPLICATION notifications
    UPDATE public.admin_notifications
    SET is_resolved = true,
        resolved_by = v_admin_id,
        resolved_by_email = v_actor_email,
        resolved_note = 'Partner application ' || p_decision,
        resolved_at = v_now
    WHERE type = 'PARTNER_APPLICATION'
      AND is_resolved = false
      AND title = 'New Partner Application: ' || v_app.organization_or_brand_name;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_admin_id,
        v_app.user_id,
        CASE WHEN p_decision = 'approved' THEN 'PARTNER_APPLICATION_APPROVED' ELSE 'PARTNER_APPLICATION_REJECTED' END,
        jsonb_build_object(
            'application_id', p_application_id,
            'requested_tier', v_app.requested_tier,
            'custom_rate', v_final_rate,
            'settlement_mode', v_final_mode,
            'admin_note', p_admin_note
        )
    );

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        v_actor_email,
        v_actor_role,
        CASE WHEN p_decision = 'approved' THEN 'PARTNER_APPLICATION_APPROVED' ELSE 'PARTNER_APPLICATION_REJECTED' END,
        'partner_applications',
        p_application_id::text,
        v_app.organization_or_brand_name,
        jsonb_build_object('status', 'pending'),
        jsonb_build_object('status', p_decision, 'partner_tier', v_app.requested_tier, 'rate', v_final_rate),
        '{}'::jsonb
    );

    RETURN jsonb_build_object('success', true, 'decision', p_decision);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5.3 Update admin_update_account_partner_settings() to clear stale pending rows & notify user
CREATE OR REPLACE FUNCTION public.admin_update_account_partner_settings(
    p_user_id UUID,
    p_account_label TEXT,
    p_partner_tier TEXT,
    p_custom_rate NUMERIC DEFAULT NULL,
    p_settlement_mode TEXT DEFAULT NULL,
    p_organization_name TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_old RECORD;
    v_ref_code TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_eff_rate NUMERIC(12, 2);
    v_partner_label TEXT;
    v_mode_label TEXT;
BEGIN
    IF NOT public.can_manage_partners(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to configure partner accounts.';
    END IF;

    IF p_account_label NOT IN ('individual', 'organization') OR
       p_partner_tier NOT IN ('student', 'creator', 'coaching_center') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid account label or partner tier.');
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    SELECT * INTO v_old FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'User profile not found.');
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;

    v_ref_code := v_old.referral_code;
    IF p_partner_tier <> 'student' AND (v_ref_code IS NULL OR TRIM(v_ref_code) = '') THEN
        v_ref_code := (CASE WHEN p_account_label = 'organization' THEN 'ORG-' ELSE 'VIP-' END) ||
                      UPPER(SUBSTRING(REPLACE(p_user_id::text, '-', ''), 1, 6));
    END IF;

    UPDATE public.profiles
    SET account_label = p_account_label,
        partner_tier = p_partner_tier,
        custom_commission_rate = p_custom_rate,
        coaching_settlement_mode = CASE WHEN p_partner_tier = 'coaching_center' THEN COALESCE(p_settlement_mode, 'online_code') ELSE NULL END,
        organization_name = CASE WHEN p_account_label = 'organization' THEN NULLIF(TRIM(COALESCE(p_organization_name, '')), '') ELSE NULL END,
        monetization_status = CASE WHEN p_partner_tier <> 'student' THEN 'active' ELSE monetization_status END,
        referral_code = v_ref_code,
        updated_at = v_now
    WHERE id = p_user_id;

    IF p_partner_tier <> 'student' THEN
        UPDATE public.partner_applications
        SET status = 'approved',
            admin_note = COALESCE(admin_note, 'Configured directly by Admin'),
            reviewed_by = v_admin_id,
            reviewed_by_email = COALESCE(v_actor_email, 'Admin'),
            reviewed_at = v_now
        WHERE user_id = p_user_id
          AND status = 'pending';

        INSERT INTO public.wallets (user_id, balance, total_earned, total_withdrawn)
        VALUES (p_user_id, 0.00, 0.00, 0.00)
        ON CONFLICT (user_id) DO NOTHING;

        IF v_old.partner_tier IS DISTINCT FROM p_partner_tier THEN
            v_eff_rate := COALESCE(p_custom_rate, CASE WHEN p_partner_tier = 'coaching_center' THEN 450.00 ELSE 400.00 END);
            v_partner_label := CASE WHEN p_partner_tier = 'coaching_center' THEN 'Official Coaching Center' ELSE 'VIP Campus Creator' END;
            v_mode_label := CASE COALESCE(p_settlement_mode, 'online_code')
                WHEN 'bulk_cash' THEN 'Bulk Cash Collection'
                WHEN 'both' THEN 'Online Code + Bulk Cash'
                ELSE 'Online Referral Code'
            END;

            PERFORM public.dispatch_user_notification(
                p_user_id,
                'partner_approved',
                jsonb_build_object(
                    'user_name', COALESCE(v_old.full_name, 'Partner'),
                    'partner_label', v_partner_label,
                    'rate', '₦' || TRIM(TO_CHAR(v_eff_rate, 'FM999,999,990')),
                    'settlement_mode', CASE WHEN p_partner_tier = 'coaching_center' THEN v_mode_label ELSE 'Creator Affiliate' END
                ),
                '/dashboard?tab=monetization'
            );
        END IF;
    END IF;

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        COALESCE(v_actor_email, 'Admin'),
        COALESCE(v_actor_role, 'admin'),
        'PARTNER_SETTINGS_UPDATED',
        'profiles',
        p_user_id::text,
        COALESCE(v_old.full_name, p_user_id::text),
        jsonb_build_object(
            'account_label', v_old.account_label,
            'partner_tier', v_old.partner_tier,
            'custom_commission_rate', v_old.custom_commission_rate,
            'coaching_settlement_mode', v_old.coaching_settlement_mode
        ),
        jsonb_build_object(
            'account_label', p_account_label,
            'partner_tier', p_partner_tier,
            'custom_commission_rate', p_custom_rate,
            'coaching_settlement_mode', p_settlement_mode
        ),
        '{}'::jsonb
    );

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5.4 Update admin_process_bulk_cash_batch() to notify the organization (students get pro_upgraded via profile trigger)
CREATE OR REPLACE FUNCTION public.admin_process_bulk_cash_batch(
    p_batch_id UUID,
    p_decision TEXT,
    p_admin_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_batch RECORD;
    v_email TEXT;
    v_student_rec RECORD;
    v_upgraded TEXT[] := '{}'::text[];
    v_skipped TEXT[];
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF NOT public.can_manage_partners(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to process bulk coaching batches.';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid decision.');
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    SELECT * INTO v_batch FROM public.bulk_settlement_batches WHERE id = p_batch_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Bulk settlement batch not found.');
    END IF;

    IF v_batch.status <> 'pending' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Batch already ' || v_batch.status || '.');
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;
    v_actor_email := COALESCE(v_actor_email, 'Admin');
    v_actor_role := COALESCE(v_actor_role, 'admin');
    v_skipped := COALESCE(v_batch.skipped_emails, '{}'::text[]);

    IF p_decision = 'approved' THEN
        FOR v_email IN SELECT DISTINCT LOWER(TRIM(e)) FROM unnest(v_batch.student_emails) AS e LOOP
            SELECT u.id, p.tier, p.is_pro
            INTO v_student_rec
            FROM auth.users u
            JOIN public.profiles p ON p.id = u.id
            WHERE LOWER(u.email) = v_email
            LIMIT 1;

            IF NOT FOUND OR v_student_rec.tier = 'pro' OR v_student_rec.is_pro = true THEN
                v_skipped := array_append(v_skipped, v_email);
            ELSE
                UPDATE public.profiles
                SET tier = 'pro',
                    is_pro = true,
                    referred_by = COALESCE(referred_by, v_batch.center_user_id),
                    monetization_status = CASE WHEN monetization_status IN ('none', NULL) THEN 'invited' ELSE monetization_status END,
                    monetization_invited_at = CASE WHEN monetization_status IN ('none', NULL) AND monetization_invited_at IS NULL THEN v_now ELSE monetization_invited_at END,
                    updated_at = v_now
                WHERE id = v_student_rec.id;

                INSERT INTO public.referrals (
                    referrer_id, referred_id, reward_amount, status, payment_reference, created_at
                ) VALUES (
                    v_batch.center_user_id,
                    v_student_rec.id,
                    v_batch.rate_per_student,
                    'bulk_cash_settled',
                    'BULK-' || p_batch_id::text || '-' || SUBSTRING(v_student_rec.id::text, 1, 8),
                    v_now
                )
                ON CONFLICT (referred_id) DO UPDATE
                SET referrer_id = v_batch.center_user_id,
                    reward_amount = v_batch.rate_per_student,
                    status = 'bulk_cash_settled',
                    payment_reference = 'BULK-' || p_batch_id::text || '-' || SUBSTRING(v_student_rec.id::text, 1, 8),
                    created_at = v_now;

                v_upgraded := array_append(v_upgraded, v_email);
            END IF;
        END LOOP;
    END IF;

    UPDATE public.bulk_settlement_batches
    SET status = p_decision,
        upgraded_emails = v_upgraded,
        skipped_emails = v_skipped,
        admin_note = NULLIF(TRIM(COALESCE(p_admin_note, '')), ''),
        processed_by = v_admin_id,
        processed_by_email = v_actor_email,
        processed_at = v_now
    WHERE id = p_batch_id;

    UPDATE public.admin_notifications
    SET is_resolved = true,
        resolved_by = v_admin_id,
        resolved_by_email = v_actor_email,
        resolved_note = 'Bulk batch ' || p_decision || ' (' || COALESCE(array_length(v_upgraded, 1), 0) || ' upgraded)',
        resolved_at = v_now
    WHERE type = 'BULK_BATCH_SUBMITTED'
      AND is_resolved = false
      AND message LIKE '%' || v_batch.payment_receipt_note || '%';

    IF p_decision = 'approved' THEN
        PERFORM public.dispatch_user_notification(
            v_batch.center_user_id,
            'bulk_batch_approved',
            jsonb_build_object(
                'organization_name', COALESCE(v_batch.organization_name, v_batch.center_email),
                'student_count', COALESCE(array_length(v_upgraded, 1), 0)::text,
                'receipt_note', v_batch.payment_receipt_note
            ),
            '/dashboard?tab=monetization'
        );
    ELSE
        PERFORM public.dispatch_user_notification(
            v_batch.center_user_id,
            'bulk_batch_rejected',
            jsonb_build_object(
                'organization_name', COALESCE(v_batch.organization_name, v_batch.center_email),
                'receipt_note', v_batch.payment_receipt_note,
                'admin_note', COALESCE(NULLIF(TRIM(COALESCE(p_admin_note, '')), ''), 'Please verify your transfer receipt and try again.')
            ),
            '/dashboard?tab=monetization'
        );
    END IF;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_admin_id,
        v_batch.center_user_id,
        CASE WHEN p_decision = 'approved' THEN 'BULK_BATCH_APPROVED' ELSE 'BULK_BATCH_REJECTED' END,
        jsonb_build_object(
            'batch_id', p_batch_id,
            'upgraded_count', COALESCE(array_length(v_upgraded, 1), 0),
            'net_remitted', v_batch.net_remitted_to_platform,
            'receipt_note', v_batch.payment_receipt_note
        )
    );

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        v_actor_email,
        v_actor_role,
        CASE WHEN p_decision = 'approved' THEN 'BULK_BATCH_APPROVED' ELSE 'BULK_BATCH_REJECTED' END,
        'bulk_settlement_batches',
        p_batch_id::text,
        COALESCE(v_batch.organization_name, v_batch.center_email),
        jsonb_build_object('status', 'pending'),
        jsonb_build_object('status', p_decision, 'upgraded_count', COALESCE(array_length(v_upgraded, 1), 0)),
        jsonb_build_object('net_remitted_to_platform', v_batch.net_remitted_to_platform)
    );

    RETURN jsonb_build_object(
        'success', true,
        'decision', p_decision,
        'upgraded_count', COALESCE(array_length(v_upgraded, 1), 0)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5.5 Profile AFTER UPDATE trigger for Pro upgrade/revoke, invites, tier offers & admin permissions
CREATE OR REPLACE FUNCTION public.notify_user_on_profile_changes()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT := COALESCE(NULLIF(TRIM(NEW.full_name), ''), 'Candidate');
    v_was_pro BOOLEAN := (OLD.tier = 'pro' OR OLD.is_pro = true);
    v_is_pro BOOLEAN := (NEW.tier = 'pro' OR NEW.is_pro = true);
BEGIN
    IF NOT v_was_pro AND v_is_pro THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'pro_upgraded',
            jsonb_build_object('user_name', v_name),
            '/dashboard?tab=cbt'
        );
    ELSIF v_was_pro AND NOT v_is_pro THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'pro_revoked',
            jsonb_build_object('user_name', v_name, 'admin_note', ''),
            '/dashboard?tab=cbt'
        );
    END IF;

    IF OLD.monetization_status IS DISTINCT FROM NEW.monetization_status
       AND NEW.monetization_status = 'invited' THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'affiliate_invited',
            jsonb_build_object('user_name', v_name),
            '/dashboard?tab=monetization'
        );
    END IF;

    IF OLD.pending_tier_offer IS DISTINCT FROM NEW.pending_tier_offer
       AND NEW.pending_tier_offer IS NOT NULL THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'tier_offer_sent',
            jsonb_build_object(
                'user_name', v_name,
                'rate', '₦' || TRIM(TO_CHAR(NEW.pending_tier_offer, 'FM999,999,990'))
            ),
            '/dashboard?tab=monetization'
        );
    END IF;

    IF OLD.role IS DISTINCT FROM NEW.role AND NEW.role IN ('admin', 'super_admin') THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'welcome_admin',
            jsonb_build_object('user_name', v_name),
            '/admin'
        );
    ELSIF OLD.role IN ('admin', 'super_admin') AND NEW.role IN ('admin', 'super_admin') AND (
        OLD.can_manage_pro IS DISTINCT FROM NEW.can_manage_pro OR
        OLD.can_manage_monetization_invites IS DISTINCT FROM NEW.can_manage_monetization_invites OR
        OLD.can_view_monetization IS DISTINCT FROM NEW.can_view_monetization OR
        OLD.can_manage_maintenance IS DISTINCT FROM NEW.can_manage_maintenance OR
        OLD.can_process_payouts IS DISTINCT FROM NEW.can_process_payouts OR
        OLD.can_manage_partners IS DISTINCT FROM NEW.can_manage_partners OR
        OLD.can_manage_notifications IS DISTINCT FROM NEW.can_manage_notifications
    ) THEN
        PERFORM public.dispatch_user_notification(
            NEW.id,
            'admin_permissions_updated',
            jsonb_build_object('user_name', v_name),
            '/admin'
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_user_on_profile_changes ON public.profiles;
CREATE TRIGGER trg_notify_user_on_profile_changes
    AFTER UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_user_on_profile_changes();

-- 5.6 Payouts AFTER UPDATE trigger for processing / completed / rejected notifications
CREATE OR REPLACE FUNCTION public.notify_user_on_payout_changes()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT := 'Partner';
    v_amount TEXT;
    v_receipt TEXT;
    v_note TEXT;
BEGIN
    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Partner') INTO v_name
    FROM public.profiles
    WHERE id = NEW.user_id;

    v_amount := '₦' || TRIM(TO_CHAR(NEW.amount, 'FM999,999,990'));

    IF NEW.status = 'processing' THEN
        PERFORM public.dispatch_user_notification(
            NEW.user_id,
            'payout_processing',
            jsonb_build_object('user_name', v_name, 'amount', v_amount),
            '/dashboard?tab=monetization'
        );
    ELSIF NEW.status IN ('completed', 'paid') THEN
        v_receipt := COALESCE(NULLIF(TRIM(COALESCE(NEW.manual_receipt_note, '')), ''), NEW.transfer_reference, NEW.paystack_transfer_code, 'Verified');
        PERFORM public.dispatch_user_notification(
            NEW.user_id,
            'payout_completed',
            jsonb_build_object('user_name', v_name, 'amount', v_amount, 'receipt_note', v_receipt),
            '/dashboard?tab=monetization'
        );
    ELSIF NEW.status IN ('rejected', 'failed') THEN
        v_note := COALESCE(NULLIF(TRIM(COALESCE(NEW.failure_reason, NEW.admin_note, '')), ''), 'Please verify your bank details and try again.');
        PERFORM public.dispatch_user_notification(
            NEW.user_id,
            'payout_rejected',
            jsonb_build_object('user_name', v_name, 'amount', v_amount, 'admin_note', v_note),
            '/dashboard?tab=monetization'
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_user_on_payout_changes ON public.payouts;
CREATE TRIGGER trg_notify_user_on_payout_changes
    AFTER UPDATE ON public.payouts
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_user_on_payout_changes();

-- 5.7 Wallet Transactions AFTER INSERT trigger for Creator Milestone Bonuses
CREATE OR REPLACE FUNCTION public.notify_user_on_milestone_bonus()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT := 'Creator';
    v_milestone_count TEXT;
    v_rate TEXT;
    v_bonus TEXT;
BEGIN
    IF NEW.type <> 'milestone_bonus' THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Creator') INTO v_name
    FROM public.profiles
    WHERE id = NEW.user_id;

    v_milestone_count := CASE
        WHEN COALESCE(NEW.metadata->>'milestone', '') = 'creator_50' THEN '50'
        ELSE '25'
    END;
    v_rate := '₦' || COALESCE(NULLIF(NEW.metadata->>'new_rate', ''), '450');
    v_bonus := '₦' || TRIM(TO_CHAR(NEW.amount, 'FM999,999,990'));

    PERFORM public.dispatch_user_notification(
        NEW.user_id,
        'creator_milestone',
        jsonb_build_object(
            'user_name', v_name,
            'milestone_count', v_milestone_count,
            'bonus_amount', v_bonus,
            'rate', v_rate
        ),
        '/dashboard?tab=monetization'
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_user_on_milestone_bonus ON public.wallet_transactions;
CREATE TRIGGER trg_notify_user_on_milestone_bonus
    AFTER INSERT ON public.wallet_transactions
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_user_on_milestone_bonus();

-- ==============================================================================
-- 6. CLIENT & ADMIN NOTIFICATION RPCs
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.mark_user_notification_read(p_notification_id UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE public.user_notifications
    SET is_read = true,
        read_at = COALESCE(read_at, timezone('utc'::text, now()))
    WHERE id = p_notification_id
      AND user_id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.mark_user_notification_read(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_user_notifications_read()
RETURNS VOID AS $$
BEGIN
    UPDATE public.user_notifications
    SET is_read = true,
        read_at = COALESCE(read_at, timezone('utc'::text, now()))
    WHERE user_id = auth.uid()
      AND is_read = false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.mark_all_user_notifications_read() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_notification_template(
    p_event_key TEXT,
    p_title TEXT,
    p_message TEXT,
    p_is_enabled BOOLEAN
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_old RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF NOT public.can_manage_notifications(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to manage notification templates.';
    END IF;

    IF TRIM(COALESCE(p_title, '')) = '' OR TRIM(COALESCE(p_message, '')) = '' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Title and message cannot be empty.');
    END IF;

    SELECT * INTO v_old FROM public.notification_templates WHERE event_key = p_event_key FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Notification template not found.');
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;

    UPDATE public.notification_templates
    SET title_template = TRIM(p_title),
        message_template = TRIM(p_message),
        is_enabled = COALESCE(p_is_enabled, true),
        updated_by = v_admin_id,
        updated_by_email = COALESCE(v_actor_email, 'Admin'),
        updated_at = v_now
    WHERE event_key = p_event_key;

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        COALESCE(v_actor_email, 'Admin'),
        COALESCE(v_actor_role, 'admin'),
        'NOTIFICATION_TEMPLATE_UPDATED',
        'notification_templates',
        p_event_key,
        v_old.label,
        jsonb_build_object('title_template', v_old.title_template, 'is_enabled', v_old.is_enabled),
        jsonb_build_object('title_template', TRIM(p_title), 'is_enabled', COALESCE(p_is_enabled, true)),
        '{}'::jsonb
    );

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_save_notification_template(TEXT, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_reset_notification_template(p_event_key TEXT)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_actor_email TEXT;
    v_actor_role TEXT;
    v_old RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF NOT public.can_manage_notifications(v_admin_id) THEN
        RAISE EXCEPTION 'Unauthorized: You do not have permission to reset notification templates.';
    END IF;

    SELECT * INTO v_old FROM public.notification_templates WHERE event_key = p_event_key FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Notification template not found.');
    END IF;

    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_admin_id;
    SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_admin_id;

    UPDATE public.notification_templates
    SET title_template = default_title,
        message_template = default_message,
        is_enabled = true,
        updated_by = v_admin_id,
        updated_by_email = COALESCE(v_actor_email, 'Admin'),
        updated_at = v_now
    WHERE event_key = p_event_key;

    INSERT INTO public.system_audit_logs (
        actor_id, actor_email, actor_role, action, target_table, target_id, target_label,
        old_data, new_data, metadata
    ) VALUES (
        v_admin_id,
        COALESCE(v_actor_email, 'Admin'),
        COALESCE(v_actor_role, 'admin'),
        'NOTIFICATION_TEMPLATE_RESET',
        'notification_templates',
        p_event_key,
        v_old.label,
        jsonb_build_object('title_template', v_old.title_template, 'is_enabled', v_old.is_enabled),
        jsonb_build_object('title_template', v_old.default_title, 'is_enabled', true),
        '{}'::jsonb
    );

    RETURN jsonb_build_object(
        'success', true,
        'title_template', v_old.default_title,
        'message_template', v_old.default_message,
        'is_enabled', true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_reset_notification_template(TEXT) TO authenticated, service_role;
