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

    if (event === 'transfer.success' && data?.reference) {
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
