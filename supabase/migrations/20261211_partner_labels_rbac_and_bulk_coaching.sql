-- ==============================================================================
-- Migration: Account Labeling (Individual vs Organization), Partner Tiers,
--            Plain-English RBAC (can_manage_partners), & Bulk Coaching Batches
-- File: supabase/migrations/20261211_partner_labels_rbac_and_bulk_coaching.sql
-- ==============================================================================

-- ==============================================================================
-- 1. PROFILES & SYSTEM SETTINGS SCHEMA UPGRADES
-- ==============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS account_label TEXT NOT NULL DEFAULT 'individual'
        CHECK (account_label IN ('individual', 'organization')),
    ADD COLUMN IF NOT EXISTS partner_tier TEXT NOT NULL DEFAULT 'student'
        CHECK (partner_tier IN ('student', 'creator', 'coaching_center')),
    ADD COLUMN IF NOT EXISTS organization_name TEXT NULL,
    ADD COLUMN IF NOT EXISTS coaching_settlement_mode TEXT NULL
        CHECK (coaching_settlement_mode IS NULL OR coaching_settlement_mode IN ('online_code', 'bulk_cash', 'both')),
    ADD COLUMN IF NOT EXISTS custom_commission_rate NUMERIC(12, 2) NULL,
    ADD COLUMN IF NOT EXISTS creator_milestones_awarded JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS can_manage_partners BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_profiles_account_label ON public.profiles(account_label);
CREATE INDEX IF NOT EXISTS idx_profiles_partner_tier ON public.profiles(partner_tier);

-- Helper: Super Admin or Admin with can_manage_partners = true
CREATE OR REPLACE FUNCTION public.can_manage_partners(uid UUID)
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
              OR (role = 'admin' AND can_manage_partners = true)
          )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.can_manage_partners(UUID) TO authenticated, service_role;

-- Update protect_profile_sensitive_columns() to guard new partner & RBAC columns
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
           (NEW.can_manage_partners IS DISTINCT FROM OLD.can_manage_partners) OR
           (NEW.paystack_recipient_code IS DISTINCT FROM OLD.paystack_recipient_code) OR
           (NEW.current_reward_rate IS DISTINCT FROM OLD.current_reward_rate) OR
           (NEW.pending_tier_offer IS DISTINCT FROM OLD.pending_tier_offer) OR
           (NEW.referred_by IS DISTINCT FROM OLD.referred_by) OR
           (NEW.account_label IS DISTINCT FROM OLD.account_label) OR
           (NEW.partner_tier IS DISTINCT FROM OLD.partner_tier) OR
           (NEW.organization_name IS DISTINCT FROM OLD.organization_name) OR
           (NEW.coaching_settlement_mode IS DISTINCT FROM OLD.coaching_settlement_mode) OR
           (NEW.custom_commission_rate IS DISTINCT FROM OLD.custom_commission_rate) OR
           (NEW.creator_milestones_awarded IS DISTINCT FROM OLD.creator_milestones_awarded) THEN
            RAISE EXCEPTION 'Unauthorized: Modification of protected profile columns is forbidden.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Seed auto_approve_org_signup on public.system_settings (default false)
ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS auto_approve_org_signup BOOLEAN NOT NULL DEFAULT false;

UPDATE public.system_settings
SET auto_approve_org_signup = COALESCE(auto_approve_org_signup, false)
WHERE id = 'global';

-- Expand wallet_transactions type constraint to include milestone_bonus
ALTER TABLE public.wallet_transactions
    DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;

ALTER TABLE public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_type_check
    CHECK (type IN ('commission_credit', 'withdrawal_debit', 'withdrawal_refund', 'milestone_bonus'));

-- Expand referrals status constraint to include bulk_cash_settled
ALTER TABLE public.referrals
    DROP CONSTRAINT IF EXISTS referrals_status_check;

ALTER TABLE public.referrals
    ADD CONSTRAINT referrals_status_check
    CHECK (status IN ('pending', 'completed', 'cancelled', 'bulk_cash_settled'));

-- Expand admin_notifications types and SELECT policy to include partner/bulk alerts
ALTER TABLE public.admin_notifications
    DROP CONSTRAINT IF EXISTS admin_notifications_type_check;

ALTER TABLE public.admin_notifications
    ADD CONSTRAINT admin_notifications_type_check
    CHECK (type IN ('PAYOUT_LOW_BALANCE', 'PAYOUT_PENDING_REVIEW', 'PAYOUT_FAILED', 'PARTNER_APPLICATION', 'BULK_BATCH_SUBMITTED'));

DROP POLICY IF EXISTS "Payout admins can view admin notifications" ON public.admin_notifications;
CREATE POLICY "Authorized admins can view admin notifications"
    ON public.admin_notifications
    FOR SELECT
    TO authenticated
    USING (public.can_process_payouts(auth.uid()) OR public.can_manage_partners(auth.uid()));

CREATE OR REPLACE FUNCTION public.mark_admin_notification_read(p_notification_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF NOT (public.can_process_payouts(v_uid) OR public.can_manage_partners(v_uid)) THEN
        RAISE EXCEPTION 'Unauthorized: Admin alert permission required.';
    END IF;

    UPDATE public.admin_notifications
    SET read_by = array_append(read_by, v_uid)
    WHERE id = p_notification_id
      AND NOT (v_uid = ANY(read_by));

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- ==============================================================================
-- 2. PARTNER APPLICATIONS TABLE & NOTIFICATION TRIGGER
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.partner_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    requested_label TEXT NOT NULL CHECK (requested_label IN ('individual', 'organization')),
    requested_tier TEXT NOT NULL CHECK (requested_tier IN ('creator', 'coaching_center')),
    organization_or_brand_name TEXT NOT NULL,
    preferred_settlement_mode TEXT NULL CHECK (preferred_settlement_mode IS NULL OR preferred_settlement_mode IN ('online_code', 'bulk_cash', 'both')),
    audience_info TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note TEXT NULL,
    reviewed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_by_email TEXT NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_partner_applications_user_id ON public.partner_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_partner_applications_status_created ON public.partner_applications(status, created_at DESC);

ALTER TABLE public.partner_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and partner admins can view partner applications" ON public.partner_applications;
CREATE POLICY "Users and partner admins can view partner applications"
    ON public.partner_applications
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR public.can_manage_partners(auth.uid()));

-- Notify partner admins on new pending application
CREATE OR REPLACE FUNCTION public.notify_admins_on_partner_application()
RETURNS TRIGGER AS $$
DECLARE
    v_email TEXT;
BEGIN
    IF NEW.status = 'pending' THEN
        SELECT email INTO v_email FROM auth.users WHERE id = NEW.user_id;

        INSERT INTO public.admin_notifications (
            payout_id,
            type,
            title,
            message,
            severity
        ) VALUES (
            NULL,
            'PARTNER_APPLICATION',
            'New Partner Application: ' || NEW.organization_or_brand_name,
            COALESCE(v_email, 'Candidate') || ' applied for ' ||
            CASE WHEN NEW.requested_tier = 'coaching_center' THEN 'Organization / Coaching Center' ELSE 'VIP Campus Creator' END ||
            ' (' || NEW.organization_or_brand_name || ').',
            'info'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_admins_on_partner_application ON public.partner_applications;
CREATE TRIGGER trg_notify_admins_on_partner_application
    AFTER INSERT ON public.partner_applications
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_admins_on_partner_application();


-- ==============================================================================
-- 3. BULK COACHING CENTER SETTLEMENT BATCHES TABLE & TRIGGER
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.bulk_settlement_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    center_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    center_email TEXT NOT NULL,
    organization_name TEXT NULL,
    student_count INT NOT NULL CHECK (student_count > 0),
    rate_per_student NUMERIC(12, 2) NOT NULL,
    gross_collected NUMERIC(12, 2) NOT NULL,
    center_commission_retained NUMERIC(12, 2) NOT NULL,
    net_remitted_to_platform NUMERIC(12, 2) NOT NULL,
    payment_receipt_note TEXT NOT NULL,
    student_emails TEXT[] NOT NULL,
    upgraded_emails TEXT[] NOT NULL DEFAULT '{}'::text[],
    skipped_emails TEXT[] NOT NULL DEFAULT '{}'::text[],
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note TEXT NULL,
    processed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    processed_by_email TEXT NULL,
    processed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_bulk_batches_center_user ON public.bulk_settlement_batches(center_user_id);
CREATE INDEX IF NOT EXISTS idx_bulk_batches_status_created ON public.bulk_settlement_batches(status, created_at DESC);

ALTER TABLE public.bulk_settlement_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Organizations and partner admins can view bulk batches" ON public.bulk_settlement_batches;
CREATE POLICY "Organizations and partner admins can view bulk batches"
    ON public.bulk_settlement_batches
    FOR SELECT
    TO authenticated
    USING (auth.uid() = center_user_id OR public.can_manage_partners(auth.uid()));

-- Notify partner admins on new bulk cash batch
CREATE OR REPLACE FUNCTION public.notify_admins_on_bulk_batch()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'pending' THEN
        INSERT INTO public.admin_notifications (
            payout_id,
            type,
            title,
            message,
            severity
        ) VALUES (
            NULL,
            'BULK_BATCH_SUBMITTED',
            'Bulk Coaching Batch: ' || NEW.student_count || ' Students (₦' || TO_CHAR(NEW.net_remitted_to_platform, 'FM999,999,990.00') || ' Net)',
            COALESCE(NEW.organization_name, NEW.center_email) || ' submitted ' || NEW.student_count ||
            ' student emails with receipt "' || NEW.payment_receipt_note || '" for Pro activation.',
            'warning'
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_notify_admins_on_bulk_batch ON public.bulk_settlement_batches;
CREATE TRIGGER trg_notify_admins_on_bulk_batch
    AFTER INSERT ON public.bulk_settlement_batches
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_admins_on_bulk_batch();

-- Enable Supabase Realtime idempotently
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.partner_applications;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bulk_settlement_batches;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;


-- ==============================================================================
-- 4. UPDATE handle_new_user() FOR INDIVIDUAL VS. ORGANIZATION SIGN-UP
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_raw_ref TEXT;
    v_referrer_id UUID := NULL;
    v_account_label TEXT;
    v_org_name TEXT;
    v_full_name TEXT;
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
        custom_commission_rate, monetization_status, referral_code
    ) VALUES (
        NEW.id,
        v_full_name,
        NEW.raw_user_meta_data->>'avatar_url',
        COALESCE(NEW.raw_user_meta_data->>'track', 'Science'),
        COALESCE(NEW.raw_user_meta_data->>'gender', 'male'),
        v_tier,
        v_is_pro,
        COALESCE(NEW.raw_user_meta_data->>'role', 'student'),
        v_referrer_id,
        v_account_label,
        v_partner_tier,
        v_org_name,
        v_settlement_mode,
        v_custom_rate,
        v_monet_status,
        v_gen_code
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

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- ==============================================================================
-- 5. UPDATE process_verified_pro_upgrade() FOR PARTNER RATES, BULK EXCLUSION & CREATOR MILESTONES
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.process_verified_pro_upgrade(
    p_user_id UUID,
    p_reference TEXT,
    p_amount NUMERIC,
    p_gateway_response JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_existing_payment RECORD;
    v_referrer_id UUID;
    v_referrer_prof RECORD;
    v_referrer_wallet RECORD;
    v_rate NUMERIC(12, 2);
    v_completed_count INT;
    v_new_pending_offer NUMERIC(12, 2);
    v_wallet_bal_before NUMERIC(12, 2);
    v_wallet_bal_after NUMERIC(12, 2);
    v_milestones JSONB;
    v_bonus NUMERIC(12, 2);
BEGIN
    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    -- 1. Idempotency Check
    SELECT * INTO v_existing_payment FROM public.payments WHERE reference = p_reference;
    IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;

    -- 2. Insert verified payment transaction
    INSERT INTO public.payments (
        user_id, reference, amount, currency, plan, status, gateway_response
    ) VALUES (
        p_user_id, p_reference, COALESCE(p_amount, 1000.00), 'NGN', 'pro', 'verified', p_gateway_response
    );

    -- 3. Upgrade candidate profile to Pro & issue monetization invite
    UPDATE public.profiles
    SET tier = 'pro',
        is_pro = true,
        monetization_status = CASE 
            WHEN monetization_status IN ('none', NULL) THEN 'invited' 
            ELSE monetization_status 
        END,
        monetization_invited_at = CASE 
            WHEN monetization_status IN ('none', NULL) AND monetization_invited_at IS NULL THEN timezone('utc'::text, now()) 
            ELSE monetization_invited_at 
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id
    RETURNING referred_by INTO v_referrer_id;

    -- 4. Referrer Commission & Milestone Processing
    IF v_referrer_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.referrals 
            WHERE referred_id = p_user_id AND status IN ('completed', 'bulk_cash_settled')
        ) THEN
            SELECT * INTO v_referrer_prof 
            FROM public.profiles 
            WHERE id = v_referrer_id 
            FOR UPDATE;

            -- If Coaching Center operates strictly on bulk_cash, skip online wallet credit
            IF v_referrer_prof.partner_tier = 'coaching_center'
               AND v_referrer_prof.coaching_settlement_mode = 'bulk_cash' THEN
                RETURN jsonb_build_object('success', true, 'already_processed', false, 'commission_skipped', 'bulk_cash_only');
            END IF;

            -- Use custom_commission_rate if set, else student current_reward_rate (default 250)
            v_rate := COALESCE(v_referrer_prof.custom_commission_rate, v_referrer_prof.current_reward_rate, 250.00);

            INSERT INTO public.wallets (user_id, balance, total_earned, total_withdrawn)
            VALUES (v_referrer_id, 0.00, 0.00, 0.00)
            ON CONFLICT (user_id) DO NOTHING;

            SELECT * INTO v_referrer_wallet 
            FROM public.wallets 
            WHERE user_id = v_referrer_id 
            FOR UPDATE;

            v_wallet_bal_before := v_referrer_wallet.balance;
            v_wallet_bal_after := v_wallet_bal_before + v_rate;

            UPDATE public.wallets
            SET balance = v_wallet_bal_after,
                total_earned = total_earned + v_rate,
                updated_at = timezone('utc'::text, now())
            WHERE user_id = v_referrer_id;

            INSERT INTO public.referrals (
                referrer_id, referred_id, reward_amount, status, payment_reference, created_at
            ) VALUES (
                v_referrer_id, p_user_id, v_rate, 'completed', p_reference, timezone('utc'::text, now())
            )
            ON CONFLICT (referred_id) DO UPDATE
            SET reward_amount = v_rate,
                status = 'completed',
                payment_reference = p_reference,
                created_at = timezone('utc'::text, now());

            INSERT INTO public.wallet_transactions (
                user_id, type, amount, balance_before, balance_after, reference, description, metadata
            ) VALUES (
                v_referrer_id,
                'commission_credit',
                v_rate,
                v_wallet_bal_before,
                v_wallet_bal_after,
                p_reference,
                'Commission credit for candidate Pro upgrade',
                jsonb_build_object('referred_user_id', p_user_id, 'rate', v_rate, 'partner_tier', v_referrer_prof.partner_tier)
            );

            INSERT INTO public.monetization_audit_logs (
                actor_id, target_user_id, event_type, details
            ) VALUES (
                p_user_id,
                v_referrer_id,
                'COMMISSION_CREDITED',
                jsonb_build_object(
                    'referred_user_id', p_user_id,
                    'amount', v_rate,
                    'payment_reference', p_reference
                )
            );

            SELECT COUNT(*) INTO v_completed_count 
            FROM public.referrals 
            WHERE referrer_id = v_referrer_id AND status = 'completed';

            -- Student Affiliate Tier Offers (only for standard student tier without custom rate)
            IF COALESCE(v_referrer_prof.partner_tier, 'student') = 'student' AND v_referrer_prof.custom_commission_rate IS NULL THEN
                v_new_pending_offer := NULL;
                IF v_completed_count >= 10 AND v_rate < 400.00 AND (v_referrer_prof.pending_tier_offer IS DISTINCT FROM 400.00) THEN
                    v_new_pending_offer := 400.00;
                ELSIF v_completed_count >= 5 AND v_rate < 300.00 AND (v_referrer_prof.pending_tier_offer IS DISTINCT FROM 300.00) THEN
                    v_new_pending_offer := 300.00;
                END IF;

                IF v_new_pending_offer IS NOT NULL THEN
                    UPDATE public.profiles
                    SET pending_tier_offer = v_new_pending_offer,
                        updated_at = timezone('utc'::text, now())
                    WHERE id = v_referrer_id;

                    INSERT INTO public.monetization_audit_logs (
                        actor_id, target_user_id, event_type, details
                    ) VALUES (
                        p_user_id,
                        v_referrer_id,
                        'TIER_OFFER_UNLOCKED',
                        jsonb_build_object('offer', v_new_pending_offer, 'completed_referrals', v_completed_count)
                    );
                END IF;
            END IF;

            -- VIP Campus Creator Milestones (25 Pro -> +₦2,500 & ₦450/Pro; 50 Pro -> +₦5,000 & ₦500/Pro)
            IF v_referrer_prof.partner_tier = 'creator' THEN
                v_milestones := COALESCE(v_referrer_prof.creator_milestones_awarded, '[]'::jsonb);

                IF v_completed_count >= 25 AND NOT (v_milestones ? 'creator_25') THEN
                    v_bonus := 2500.00;
                    SELECT * INTO v_referrer_wallet FROM public.wallets WHERE user_id = v_referrer_id FOR UPDATE;
                    v_wallet_bal_before := v_referrer_wallet.balance;
                    v_wallet_bal_after := v_wallet_bal_before + v_bonus;

                    UPDATE public.wallets
                    SET balance = v_wallet_bal_after,
                        total_earned = total_earned + v_bonus,
                        updated_at = timezone('utc'::text, now())
                    WHERE user_id = v_referrer_id;

                    v_milestones := v_milestones || jsonb_build_array('creator_25');

                    UPDATE public.profiles
                    SET custom_commission_rate = GREATEST(COALESCE(custom_commission_rate, 400.00), 450.00),
                        creator_milestones_awarded = v_milestones,
                        updated_at = timezone('utc'::text, now())
                    WHERE id = v_referrer_id;

                    INSERT INTO public.wallet_transactions (
                        user_id, type, amount, balance_before, balance_after, reference, description, metadata
                    ) VALUES (
                        v_referrer_id,
                        'milestone_bonus',
                        v_bonus,
                        v_wallet_bal_before,
                        v_wallet_bal_after,
                        'MILESTONE_CREATOR_25_' || v_referrer_id::text,
                        'VIP Campus Creator Milestone Bonus (25 Verified Pro Referrals)',
                        jsonb_build_object('milestone', 'creator_25', 'new_rate', 450)
                    );

                    INSERT INTO public.monetization_audit_logs (
                        actor_id, target_user_id, event_type, details
                    ) VALUES (
                        p_user_id,
                        v_referrer_id,
                        'CREATOR_MILESTONE_AWARDED',
                        jsonb_build_object('milestone', 'creator_25', 'bonus', v_bonus, 'new_rate', 450)
                    );
                END IF;

                IF v_completed_count >= 50 AND NOT (v_milestones ? 'creator_50') THEN
                    v_bonus := 5000.00;
                    SELECT * INTO v_referrer_wallet FROM public.wallets WHERE user_id = v_referrer_id FOR UPDATE;
                    v_wallet_bal_before := v_referrer_wallet.balance;
                    v_wallet_bal_after := v_wallet_bal_before + v_bonus;

                    UPDATE public.wallets
                    SET balance = v_wallet_bal_after,
                        total_earned = total_earned + v_bonus,
                        updated_at = timezone('utc'::text, now())
                    WHERE user_id = v_referrer_id;

                    v_milestones := v_milestones || jsonb_build_array('creator_50');

                    UPDATE public.profiles
                    SET custom_commission_rate = GREATEST(COALESCE(custom_commission_rate, 450.00), 500.00),
                        creator_milestones_awarded = v_milestones,
                        updated_at = timezone('utc'::text, now())
                    WHERE id = v_referrer_id;

                    INSERT INTO public.wallet_transactions (
                        user_id, type, amount, balance_before, balance_after, reference, description, metadata
                    ) VALUES (
                        v_referrer_id,
                        'milestone_bonus',
                        v_bonus,
                        v_wallet_bal_before,
                        v_wallet_bal_after,
                        'MILESTONE_CREATOR_50_' || v_referrer_id::text,
                        'VIP Campus Creator Milestone Bonus (50 Verified Pro Referrals)',
                        jsonb_build_object('milestone', 'creator_50', 'new_rate', 500)
                    );

                    INSERT INTO public.monetization_audit_logs (
                        actor_id, target_user_id, event_type, details
                    ) VALUES (
                        p_user_id,
                        v_referrer_id,
                        'CREATOR_MILESTONE_AWARDED',
                        jsonb_build_object('milestone', 'creator_50', 'bonus', v_bonus, 'new_rate', 500)
                    );
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object('success', true, 'already_processed', false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- ==============================================================================
-- 6. SELF-SERVICE & ADMIN PARTNER / BULK COACHING RPCS (SECURITY DEFINER)
-- ==============================================================================

-- 6.1 Submit Partner Application
CREATE OR REPLACE FUNCTION public.submit_partner_application(
    p_requested_label TEXT,
    p_requested_tier TEXT,
    p_brand_name TEXT,
    p_settlement_mode TEXT DEFAULT NULL,
    p_audience_info TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_clean_brand TEXT := TRIM(COALESCE(p_brand_name, ''));
    v_app_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_requested_label NOT IN ('individual', 'organization') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid account label.');
    END IF;

    IF p_requested_tier NOT IN ('creator', 'coaching_center') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid partner tier.');
    END IF;

    IF LENGTH(v_clean_brand) < 2 THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please provide your organization or brand name.');
    END IF;

    IF p_settlement_mode IS NOT NULL AND p_settlement_mode NOT IN ('online_code', 'bulk_cash', 'both') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid settlement mode.');
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.partner_applications
        WHERE user_id = v_uid AND status = 'pending'
    ) THEN
        RETURN jsonb_build_object('success', false, 'message', 'You already have a pending partnership application under review.');
    END IF;

    INSERT INTO public.partner_applications (
        user_id,
        requested_label,
        requested_tier,
        organization_or_brand_name,
        preferred_settlement_mode,
        audience_info,
        status
    ) VALUES (
        v_uid,
        p_requested_label,
        p_requested_tier,
        v_clean_brand,
        CASE WHEN p_requested_tier = 'coaching_center' THEN COALESCE(p_settlement_mode, 'online_code') ELSE NULL END,
        NULLIF(TRIM(COALESCE(p_audience_info, '')), ''),
        'pending'
    ) RETURNING id INTO v_app_id;

    RETURN jsonb_build_object('success', true, 'application_id', v_app_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.submit_partner_application(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 6.2 Review Partner Application (Approve or Reject)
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

    IF p_decision = 'approved' THEN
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

GRANT EXECUTE ON FUNCTION public.review_partner_application(UUID, TEXT, NUMERIC, TEXT, TEXT) TO authenticated, service_role;

-- 6.3 Direct Admin Account Label & Partner Configurator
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

GRANT EXECUTE ON FUNCTION public.admin_update_account_partner_settings(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) TO authenticated, service_role;

-- 6.4 Organization Self-Service Settlement Mode Switcher
CREATE OR REPLACE FUNCTION public.org_update_settlement_mode(p_mode TEXT)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_mode NOT IN ('online_code', 'bulk_cash', 'both') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid settlement mode.');
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF NOT FOUND OR v_prof.account_label <> 'organization' OR v_prof.partner_tier <> 'coaching_center' THEN
        RETURN jsonb_build_object('success', false, 'message', 'Only approved Organization / Coaching Center accounts can change settlement mode.');
    END IF;

    UPDATE public.profiles
    SET coaching_settlement_mode = p_mode,
        updated_at = v_now
    WHERE id = v_uid;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_uid,
        v_uid,
        'ORG_SETTLEMENT_MODE_CHANGED',
        jsonb_build_object('old_mode', v_prof.coaching_settlement_mode, 'new_mode', p_mode)
    );

    RETURN jsonb_build_object('success', true, 'mode', p_mode);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.org_update_settlement_mode(TEXT) TO authenticated, service_role;

-- 6.5 Preview Bulk Student Emails before Batch Submission
CREATE OR REPLACE FUNCTION public.preview_bulk_student_emails(p_emails TEXT[])
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_email TEXT;
    v_user_rec RECORD;
    v_eligible TEXT[] := '{}'::text[];
    v_already_pro TEXT[] := '{}'::text[];
    v_unregistered TEXT[] := '{}'::text[];
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found.';
    END IF;

    IF NOT public.can_manage_partners(v_uid) AND NOT (
        v_prof.account_label = 'organization'
        AND v_prof.partner_tier = 'coaching_center'
        AND v_prof.coaching_settlement_mode IN ('bulk_cash', 'both')
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Bulk Cash settlement access required.';
    END IF;

    FOR v_email IN
        SELECT DISTINCT LOWER(TRIM(e))
        FROM unnest(COALESCE(p_emails, '{}'::text[])) AS e
        WHERE TRIM(COALESCE(e, '')) <> ''
    LOOP
        SELECT u.id, p.tier, p.is_pro
        INTO v_user_rec
        FROM auth.users u
        JOIN public.profiles p ON p.id = u.id
        WHERE LOWER(u.email) = v_email
        LIMIT 1;

        IF NOT FOUND THEN
            v_unregistered := array_append(v_unregistered, v_email);
        ELSIF v_user_rec.tier = 'pro' OR v_user_rec.is_pro = true THEN
            v_already_pro := array_append(v_already_pro, v_email);
        ELSE
            v_eligible := array_append(v_eligible, v_email);
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'eligible_free_emails', v_eligible,
        'already_pro_emails', v_already_pro,
        'unregistered_emails', v_unregistered
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.preview_bulk_student_emails(TEXT[]) TO authenticated, service_role;

-- 6.6 Organization Self-Service Bulk Cash Batch Submission
CREATE OR REPLACE FUNCTION public.org_submit_bulk_cash_batch(
    p_student_emails TEXT[],
    p_receipt_note TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_center_email TEXT;
    v_clean_note TEXT := TRIM(COALESCE(p_receipt_note, ''));
    v_preview JSONB;
    v_eligible TEXT[];
    v_skipped TEXT[];
    v_count INT;
    v_rate NUMERIC(12, 2);
    v_gross NUMERIC(12, 2);
    v_retained NUMERIC(12, 2);
    v_net NUMERIC(12, 2);
    v_batch_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF LENGTH(v_clean_note) < 4 THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please enter a valid Bank Transfer Receipt / Session ID (min 4 characters).');
    END IF;

    SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND OR v_prof.account_label <> 'organization' OR v_prof.partner_tier <> 'coaching_center'
       OR COALESCE(v_prof.coaching_settlement_mode, '') NOT IN ('bulk_cash', 'both') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Your organization must have Bulk Cash Collection enabled to submit batches.');
    END IF;

    v_preview := public.preview_bulk_student_emails(p_student_emails);
    SELECT ARRAY(SELECT jsonb_array_elements_text(v_preview->'eligible_free_emails')) INTO v_eligible;
    SELECT ARRAY(
        SELECT jsonb_array_elements_text(v_preview->'already_pro_emails')
        UNION ALL
        SELECT jsonb_array_elements_text(v_preview->'unregistered_emails')
    ) INTO v_skipped;

    v_count := COALESCE(array_length(v_eligible, 1), 0);
    IF v_count < 1 THEN
        RETURN jsonb_build_object('success', false, 'message', 'No eligible free-tier registered student emails found in your list.');
    END IF;

    SELECT email INTO v_center_email FROM auth.users WHERE id = v_uid;
    v_rate := COALESCE(v_prof.custom_commission_rate, 450.00);
    v_gross := v_count * 1000.00;
    v_retained := v_count * v_rate;
    v_net := GREATEST(0.00, v_gross - v_retained);

    INSERT INTO public.bulk_settlement_batches (
        center_user_id,
        center_email,
        organization_name,
        student_count,
        rate_per_student,
        gross_collected,
        center_commission_retained,
        net_remitted_to_platform,
        payment_receipt_note,
        student_emails,
        skipped_emails,
        status
    ) VALUES (
        v_uid,
        COALESCE(v_center_email, 'organization@jambstar.tech'),
        v_prof.organization_name,
        v_count,
        v_rate,
        v_gross,
        v_retained,
        v_net,
        v_clean_note,
        v_eligible,
        COALESCE(v_skipped, '{}'::text[]),
        'pending'
    ) RETURNING id INTO v_batch_id;

    INSERT INTO public.monetization_audit_logs (
        actor_id, target_user_id, event_type, details
    ) VALUES (
        v_uid,
        v_uid,
        'BULK_BATCH_SUBMITTED',
        jsonb_build_object(
            'batch_id', v_batch_id,
            'student_count', v_count,
            'net_remitted', v_net,
            'receipt_note', v_clean_note
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', v_batch_id,
        'student_count', v_count,
        'net_remitted_to_platform', v_net
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.org_submit_bulk_cash_batch(TEXT[], TEXT) TO authenticated, service_role;

-- 6.7 Admin Process Bulk Cash Batch (Approve & Upgrade All Students, NO Duplicate Wallet Credit)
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

                -- Record referral as bulk_cash_settled WITHOUT crediting wallets.balance (commission retained upfront in cash)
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

GRANT EXECUTE ON FUNCTION public.admin_process_bulk_cash_batch(UUID, TEXT, TEXT) TO authenticated, service_role;
