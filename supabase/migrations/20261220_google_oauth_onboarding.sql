-- ==============================================================================
-- Migration: 20261220_google_oauth_onboarding.sql
-- Purpose:   1. Add onboarding_completed flag to public.profiles (DEFAULT true)
--            2. Update protect_profile_sensitive_columns()
--            3. Make handle_new_user() null-safe for Google OAuth sign-ups
--               (setting onboarding_completed = false and skipping auto org approval)
--            4. Add SECURITY DEFINER complete_oauth_onboarding() RPC
-- ==============================================================================

-- 1. Add onboarding_completed column (existing users remain true)
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT true;

-- 2. Protect onboarding_completed from direct client tampering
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
        NEW.onboarding_completed := OLD.onboarding_completed;
        IF OLD.partner_tier <> 'coaching_center' THEN
            NEW.coaching_settlement_mode := OLD.coaching_settlement_mode;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 3. Null-safe handle_new_user() supporting Email/Password and Google OAuth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_raw_ref TEXT;
    v_referrer_id UUID := NULL;
    v_account_label TEXT;
    v_org_name TEXT;
    v_full_name TEXT;
    v_avatar_url TEXT;
    v_track TEXT;
    v_gender TEXT;
    v_role TEXT;
    v_provider TEXT;
    v_is_oauth BOOLEAN := false;
    v_auto_approve BOOLEAN := false;
    v_partner_tier TEXT := 'student';
    v_settlement_mode TEXT := NULL;
    v_custom_rate NUMERIC(12, 2) := NULL;
    v_monet_status TEXT := 'none';
    v_tier TEXT := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'tier'), ''), 'free');
    v_is_pro BOOLEAN := false;
    v_gen_code TEXT := NULL;
BEGIN
    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    v_provider := LOWER(TRIM(COALESCE(NEW.raw_app_meta_data->>'provider', 'email')));
    v_is_oauth := (v_provider <> '' AND v_provider <> 'email');

    v_raw_ref := TRIM(COALESCE(NEW.raw_user_meta_data->>'referral_code', ''));
    v_full_name := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        'Student Candidate'
    );
    v_avatar_url := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'picture'), '')
    );

    v_track := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'track'), ''), 'Science');
    IF v_track NOT IN ('Science', 'Arts', 'Commercial') THEN
        v_track := 'Science';
    END IF;

    v_gender := LOWER(COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'gender'), ''), 'male'));
    IF v_gender NOT IN ('male', 'female') THEN
        v_gender := 'male';
    END IF;

    v_role := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'role'), ''), 'student');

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

    -- Never auto-approve organizations during OAuth sign-ups; OAuth users finish onboarding in-app
    IF v_account_label = 'organization' AND NOT v_is_oauth THEN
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
        custom_commission_rate, monetization_status, referral_code, can_manage_notifications,
        onboarding_completed
    ) VALUES (
        NEW.id,
        v_full_name,
        v_avatar_url,
        v_track,
        v_gender,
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
        true,
        NOT v_is_oauth
    );

    -- If Organization email sign-up and auto_approve is OFF, queue pending partner application
    IF v_account_label = 'organization' AND NOT v_auto_approve AND NOT v_is_oauth THEN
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
    ELSIF v_account_label = 'organization' AND NOT v_is_oauth THEN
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 4. One-Time Post-OAuth Onboarding RPC
CREATE OR REPLACE FUNCTION public.complete_oauth_onboarding(
    p_full_name TEXT,
    p_track TEXT,
    p_gender TEXT,
    p_account_label TEXT,
    p_organization_name TEXT DEFAULT NULL,
    p_referral_code TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_prof RECORD;
    v_clean_name TEXT;
    v_clean_org TEXT;
    v_clean_ref TEXT;
    v_referrer_id UUID := NULL;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_track NOT IN ('Science', 'Arts', 'Commercial') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please select a valid academic track.');
    END IF;

    IF p_gender NOT IN ('male', 'female') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please select a valid gender.');
    END IF;

    IF p_account_label NOT IN ('individual', 'organization') THEN
        RETURN jsonb_build_object('success', false, 'message', 'Invalid account type.');
    END IF;

    v_clean_name := NULLIF(TRIM(COALESCE(p_full_name, '')), '');
    IF v_clean_name IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please enter your full name.');
    END IF;

    v_clean_org := NULLIF(TRIM(COALESCE(p_organization_name, '')), '');
    IF p_account_label = 'organization' AND v_clean_org IS NULL THEN
        RETURN jsonb_build_object('success', false, 'message', 'Please enter your organization or center name.');
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'message', 'Profile not found.');
    END IF;

    -- Only attribute referral if referred_by is currently NULL (cannot overwrite or self-refer)
    v_clean_ref := UPPER(TRIM(COALESCE(p_referral_code, '')));
    IF v_prof.referred_by IS NULL AND v_clean_ref <> '' THEN
        SELECT id INTO v_referrer_id
        FROM public.profiles
        WHERE UPPER(referral_code) = v_clean_ref
          AND monetization_status = 'active'
          AND id <> v_uid
        LIMIT 1;

        IF v_referrer_id IS NULL THEN
            RETURN jsonb_build_object('success', false, 'message', 'Invalid referral code. Please check the code or select No referral.');
        END IF;
    END IF;

    UPDATE public.profiles
    SET full_name = v_clean_name,
        track = p_track,
        gender = p_gender,
        account_label = p_account_label,
        organization_name = CASE WHEN p_account_label = 'organization' THEN v_clean_org ELSE organization_name END,
        referred_by = COALESCE(referred_by, v_referrer_id),
        onboarding_completed = true,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_uid;

    IF v_referrer_id IS NOT NULL THEN
        INSERT INTO public.referrals (
            referrer_id, referred_id, reward_amount, status
        ) VALUES (
            v_referrer_id, v_uid, 0.00, 'pending'
        ) ON CONFLICT (referred_id) DO NOTHING;

        INSERT INTO public.monetization_audit_logs (
            actor_id, target_user_id, event_type, details
        ) VALUES (
            v_uid,
            v_referrer_id,
            'REFERRAL_REGISTERED',
            jsonb_build_object(
                'referred_user_id', v_uid,
                'referral_code', v_clean_ref,
                'source', 'google_oauth_onboarding'
            )
        );
    END IF;

    -- Queue pending partner application if Organization selected during OAuth onboarding
    IF p_account_label = 'organization'
       AND COALESCE(v_prof.partner_tier, 'student') = 'student'
       AND NOT EXISTS (
           SELECT 1 FROM public.partner_applications
           WHERE user_id = v_uid AND status = 'pending'
       ) THEN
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
            'organization',
            'coaching_center',
            v_clean_org,
            'online_code',
            'Submitted during Google OAuth onboarding',
            'pending'
        );
    END IF;

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

GRANT EXECUTE ON FUNCTION public.complete_oauth_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
