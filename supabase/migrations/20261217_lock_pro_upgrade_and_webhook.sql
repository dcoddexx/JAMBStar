-- ==============================================================================
-- Migration: 20261217_lock_pro_upgrade_and_webhook.sql
-- Purpose:   Lock down public.process_verified_pro_upgrade() so ONLY
--            service_role / trusted server callers can execute it.
--            Eliminates direct client-side RPC bypass vulnerability.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.process_verified_pro_upgrade(
    p_user_id UUID,
    p_reference TEXT,
    p_amount NUMERIC,
    p_gateway_response JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
    v_inserted_payment_id UUID;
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
    -- Defensive server-role check: block any anon or authenticated end-user session
    IF v_jwt_role IN ('anon', 'authenticated') OR (auth.uid() IS NOT NULL AND v_jwt_role <> 'service_role') THEN
        RAISE EXCEPTION 'Unauthorized: Pro upgrade verification must be executed by a trusted server role.';
    END IF;

    PERFORM set_config('app.bypass_profile_protection', 'on', true);

    -- 1 & 2. Atomic Idempotent Insert into public.payments (safe under concurrent webhook + verify calls)
    INSERT INTO public.payments (
        user_id, reference, amount, currency, plan, status, gateway_response
    ) VALUES (
        p_user_id, p_reference, COALESCE(p_amount, 1000.00), 'NGN', 'pro', 'verified', p_gateway_response
    )
    ON CONFLICT (reference) DO NOTHING
    RETURNING id INTO v_inserted_payment_id;

    IF v_inserted_payment_id IS NULL THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;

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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Lock down execute privileges on all overloaded signatures of process_verified_pro_upgrade
DO $$
DECLARE
    v_fn RECORD;
BEGIN
    FOR v_fn IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'process_verified_pro_upgrade'
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn.sig);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn.sig);
    END LOOP;
END $$;
