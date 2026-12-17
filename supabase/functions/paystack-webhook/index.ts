/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// supabase/functions/paystack-webhook/index.ts
// Paystack Webhook handler with HMAC-SHA512 signature verification for transfer events

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'

const toHex = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer)
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

const timingSafeEqualHex = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const paystackSecretKey = Deno.env.get('PAYSTACK_SECRET_KEY')?.trim() || ''
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

    if (!paystackSecretKey || !supabaseUrl || !supabaseServiceKey) {
      console.error('[paystack-webhook] Missing required environment variables')
      return new Response(JSON.stringify({ error: 'Server configuration error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const signature = req.headers.get('x-paystack-signature')?.trim() || ''
    if (!signature) {
      return new Response(JSON.stringify({ error: 'Missing signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const rawBody = await req.text()

    // Verify HMAC-SHA512 signature
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(paystackSecretKey),
      { name: 'HMAC', hash: 'SHA-512' },
      false,
      ['sign']
    )
    const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
    const expectedSignature = toHex(mac)

    if (!timingSafeEqualHex(expectedSignature.toLowerCase(), signature.toLowerCase())) {
      console.warn('[paystack-webhook] Invalid webhook signature')
      return new Response(JSON.stringify({ error: 'Invalid signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const payload = JSON.parse(rawBody)
    const event = payload?.event
    const data = payload?.data

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

    if (event === 'charge.success' && data?.reference) {
      if (data.status === 'success' && Number(data.amount) >= 100000 && data.currency === 'NGN') {
        const meta = data.metadata || {}
        let resolvedPlan: string | null =
          typeof meta.plan === 'string' && meta.plan.trim() ? meta.plan.trim() : null

        if (!resolvedPlan && Array.isArray(meta.custom_fields)) {
          const planField = meta.custom_fields.find(
            (f: { variable_name?: string; value?: unknown }) => f?.variable_name === 'plan'
          )
          if (planField && typeof planField.value === 'string' && planField.value.trim()) {
            resolvedPlan = planField.value.trim()
          }
        }

        // Accept 'pro_lifetime', 'pro', or absent plan (legacy in-flight checkouts)
        if (resolvedPlan && resolvedPlan !== 'pro_lifetime' && resolvedPlan !== 'pro') {
          return new Response(JSON.stringify({ received: true, skipped: 'non_pro_plan' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        let resolvedUserId: string | null =
          typeof meta.user_id === 'string' && meta.user_id.trim() ? meta.user_id.trim() : null

        if (!resolvedUserId && Array.isArray(meta.custom_fields)) {
          const userField = meta.custom_fields.find(
            (f: { variable_name?: string; value?: unknown }) => f?.variable_name === 'user_id'
          )
          if (userField && typeof userField.value === 'string' && userField.value.trim()) {
            resolvedUserId = userField.value.trim()
          }
        }

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        if (!resolvedUserId || !uuidRegex.test(resolvedUserId)) {
          console.warn('[paystack-webhook] charge.success missing valid user_id in metadata for ref:', data.reference)
          return new Response(JSON.stringify({ received: true, skipped: 'missing_user_id' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        const { data: upgradeRes, error: upgradeErr } = await supabaseAdmin.rpc(
          'process_verified_pro_upgrade',
          {
            p_user_id: resolvedUserId,
            p_reference: data.reference,
            p_amount: Number(data.amount) / 100,
            p_gateway_response: data,
          }
        )

        if (upgradeErr) {
          console.error('[paystack-webhook] Error processing charge.success:', upgradeErr)
          return new Response(JSON.stringify({ error: 'Upgrade reconciliation failed' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        return new Response(JSON.stringify({ received: true, result: upgradeRes }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      return new Response(JSON.stringify({ received: true, skipped: 'invalid_charge_criteria' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    } else if (event === 'transfer.success' && data?.reference) {
      const { error } = await supabaseAdmin.rpc('finalize_paystack_payout', {
        p_transfer_reference: data.reference,
        p_status: 'completed',
        p_transfer_code: data.transfer_code || null,
        p_failure_reason: null,
      })
      if (error) {
        console.error('[paystack-webhook] Error finalizing transfer.success:', error)
      }
    } else if ((event === 'transfer.failed' || event === 'transfer.reversed') && data?.reference) {
      const reason =
        data.reason ||
        (event === 'transfer.reversed' ? 'Transfer reversed by bank' : 'Transfer failed at bank')

      const { error } = await supabaseAdmin.rpc('finalize_paystack_payout', {
        p_transfer_reference: data.reference,
        p_status: 'failed',
        p_transfer_code: data.transfer_code || null,
        p_failure_reason: reason,
      })
      if (error) {
        console.error(`[paystack-webhook] Error finalizing ${event}:`, error)
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('[paystack-webhook] Unexpected error:', err)
    return new Response(JSON.stringify({ error: 'Webhook processing error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
})
