/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// supabase/functions/execute-paystack-payout/index.ts
// Automated & Admin-triggered Paystack NUBAN Transfer execution with anti-duplicate locking

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const isLowBalanceError = (msg: string): boolean => {
  const lower = (msg || '').toLowerCase()
  return (
    lower.includes('insufficient') ||
    lower.includes('balance') ||
    lower.includes('low funds') ||
    lower.includes('not enough')
  )
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ success: false, message: 'Method not allowed.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const paystackSecretKey = Deno.env.get('PAYSTACK_SECRET_KEY')?.trim() || ''

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ success: false, message: 'Server configuration missing.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!paystackSecretKey) {
      return new Response(
        JSON.stringify({ success: false, message: 'PAYSTACK_SECRET_KEY is not configured.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser()

    if (userError || !user?.id) {
      return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const payoutId = typeof body?.payout_id === 'string' ? body.payout_id.trim() : ''
    const mode: 'paystack_auto' | 'paystack_admin' =
      body?.mode === 'paystack_auto' ? 'paystack_auto' : 'paystack_admin'

    if (!payoutId) {
      return new Response(
        JSON.stringify({ success: false, message: 'payout_id is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 1. Validate permissions & mode rules
    if (mode === 'paystack_auto') {
      const { data: settings } = await supabaseAdmin
        .from('system_settings')
        .select('auto_payout_enabled, auto_payout_max_amount')
        .eq('id', 'global')
        .maybeSingle()

      if (!settings?.auto_payout_enabled) {
        return new Response(
          JSON.stringify({
            success: false,
            fallback_to_manual: true,
            message: 'Automatic Paystack payouts are currently disabled.',
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const { data: payoutCheck } = await supabaseAdmin
        .from('payouts')
        .select('id, user_id, amount, status')
        .eq('id', payoutId)
        .maybeSingle()

      if (!payoutCheck || payoutCheck.user_id !== user.id) {
        return new Response(
          JSON.stringify({ success: false, error: 'Forbidden: Payout does not belong to caller.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const maxAmount = Number(settings.auto_payout_max_amount ?? 5000)
      if (Number(payoutCheck.amount) > maxAmount) {
        return new Response(
          JSON.stringify({
            success: false,
            fallback_to_manual: true,
            message: `Amount exceeds auto-payout limit (₦${maxAmount.toLocaleString()}). Queued for admin review.`,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    } else {
      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('role, can_process_payouts')
        .eq('id', user.id)
        .maybeSingle()

      const isAuthorized =
        callerProfile?.role === 'super_admin' ||
        (callerProfile?.role === 'admin' && callerProfile?.can_process_payouts === true)

      if (!isAuthorized) {
        return new Response(
          JSON.stringify({ success: false, error: 'Forbidden: Payout processing permission required.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // 2. Atomically claim and lock the payout row
    const claimClient = mode === 'paystack_auto' ? supabaseAdmin : supabaseClient
    const { data: claimData, error: claimErr } = await claimClient.rpc('claim_payout_for_paystack', {
      p_payout_id: payoutId,
      p_mode: mode,
    })

    if (claimErr) {
      throw new Error(claimErr.message || 'Failed to claim payout.')
    }

    if (!claimData?.success || !claimData?.payout) {
      return new Response(
        JSON.stringify({
          success: false,
          message: claimData?.message || 'Payout could not be claimed.',
        }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const payout = claimData.payout
    const transferReference: string = payout.transfer_reference
    let recipientCode: string | null = payout.paystack_recipient_code || null

    // 3. Create & cache Paystack transfer recipient if needed
    if (!recipientCode) {
      const recipientRes = await fetch('https://api.paystack.co/transferrecipient', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'nuban',
          name: payout.account_name,
          account_number: payout.account_number,
          bank_code: payout.bank_code,
          currency: 'NGN',
        }),
      })

      const recipientJson = await recipientRes.json()
      if (!recipientRes.ok || !recipientJson?.status || !recipientJson?.data?.recipient_code) {
        const errMsg = recipientJson?.message || 'Failed to register Paystack transfer recipient.'
        await supabaseAdmin.rpc('finalize_paystack_payout', {
          p_transfer_reference: transferReference,
          p_status: 'failed',
          p_transfer_code: null,
          p_failure_reason: errMsg,
        })
        return new Response(
          JSON.stringify({ success: false, failed_and_refunded: true, message: errMsg }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      recipientCode = recipientJson.data.recipient_code

      // Cache recipient_code on user's profile
      await supabaseAdmin
        .from('profiles')
        .update({ paystack_recipient_code: recipientCode })
        .eq('id', payout.user_id)
    }

    // 4. Initiate Paystack Transfer
    const transferRes = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'balance',
        amount: Math.round(Number(payout.amount) * 100),
        recipient: recipientCode,
        reference: transferReference,
        reason: 'JAMBStar Affiliate Payout',
      }),
    })

    const transferJson = await transferRes.json()

    if (!transferRes.ok || !transferJson?.status) {
      const errMsg = transferJson?.message || 'Paystack transfer initiation failed.'

      if (isLowBalanceError(errMsg)) {
        await supabaseAdmin.rpc('finalize_paystack_payout', {
          p_transfer_reference: transferReference,
          p_status: 'revert_to_pending',
          p_transfer_code: null,
          p_failure_reason: 'Insufficient Paystack balance — awaiting manual bank transfer or balance top-up',
        })
        return new Response(
          JSON.stringify({
            success: false,
            fallback_to_manual: true,
            message: 'Paystack balance is currently low. Admins have been notified for manual transfer.',
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      await supabaseAdmin.rpc('finalize_paystack_payout', {
        p_transfer_reference: transferReference,
        p_status: 'failed',
        p_transfer_code: null,
        p_failure_reason: errMsg,
      })

      return new Response(
        JSON.stringify({ success: false, failed_and_refunded: true, message: errMsg }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const transferStatus = String(transferJson.data?.status || '').toLowerCase()
    const transferCode: string | null = transferJson.data?.transfer_code || null

    if (transferStatus === 'success') {
      await supabaseAdmin.rpc('finalize_paystack_payout', {
        p_transfer_reference: transferReference,
        p_status: 'completed',
        p_transfer_code: transferCode,
        p_failure_reason: null,
      })

      return new Response(
        JSON.stringify({
          success: true,
          status: 'completed',
          transfer_reference: transferReference,
          transfer_code: transferCode,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Store transfer_code while awaiting webhook ('pending' or 'otp')
    if (transferCode) {
      await supabaseAdmin
        .from('payouts')
        .update({ paystack_transfer_code: transferCode })
        .eq('transfer_reference', transferReference)
    }

    return new Response(
      JSON.stringify({
        success: true,
        status: 'processing',
        transfer_reference: transferReference,
        transfer_code: transferCode,
        message: 'Transfer initiated and awaiting bank confirmation.',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('[execute-paystack-payout] Unexpected error:', err)
    return new Response(
      JSON.stringify({
        success: false,
        message: err?.message || 'Unexpected server error executing payout.',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
