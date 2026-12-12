// supabase/functions/send-admin-alert-email/index.ts
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatCategoryBadge(category: string): { label: string; bg: string; fg: string } {
  switch (category) {
    case 'new_signup':
      return { label: 'NEW SIGN-UP', bg: '#ecfdf5', fg: '#065f46' }
    case 'pro_upgrade':
      return { label: 'PRO UPGRADE', bg: '#fef3c7', fg: '#92400e' }
    case 'partner_request':
      return { label: 'PARTNER / BATCH', bg: '#eef2ff', fg: '#3730a3' }
    case 'withdrawal':
      return { label: 'WITHDRAWAL', bg: '#fff7ed', fg: '#9a3412' }
    case 'support_inquiry':
      return { label: 'SUPPORT INQUIRY', bg: '#f0f9ff', fg: '#075985' }
    case 'security':
      return { label: 'SECURITY AUDIT', bg: '#fef2f2', fg: '#991b1b' }
    case 'test':
      return { label: 'TEST ALERT', bg: '#f3e8ff', fg: '#6b21a8' }
    default:
      return { label: category.toUpperCase(), bg: '#f1f5f9', fg: '#334155' }
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const adminClient = createClient(supabaseUrl, supabaseServiceKey)

  try {
    const body = await req.json().catch(() => ({}))
    let logId: string | undefined = body?.log_id
    const category = String(body?.category || 'test')
    const subject = String(body?.subject || 'JAMBStar Admin Audit Alert')
    const summary = String(body?.summary || 'An event occurred on JAMBStar.')
    let recipientEmail = typeof body?.recipient_email === 'string' ? body.recipient_email.trim() : ''
    const replyTo = typeof body?.reply_to === 'string' && body.reply_to.includes('@') ? body.reply_to.trim() : undefined
    const details: Record<string, unknown> =
      body?.details && typeof body.details === 'object' ? body.details : {}
    const isTest = body?.is_test === true

    if (isTest) {
      const authHeader = req.headers.get('Authorization')
      if (!authHeader) {
        return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      })
      const {
        data: { user },
        error: userErr,
      } = await callerClient.auth.getUser()

      if (userErr || !user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { data: callerProfile } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

      if (callerProfile?.role !== 'super_admin') {
        return new Response(JSON.stringify({ error: 'Forbidden: Super Admin access required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      if (!recipientEmail) {
        const { data: sysRow } = await adminClient
          .from('system_settings')
          .select('admin_alert_recipient_email')
          .eq('id', 'global')
          .maybeSingle()
        recipientEmail = String(sysRow?.admin_alert_recipient_email || user.email || '').trim()
      }

      if (!logId && recipientEmail) {
        const { data: insertedLog } = await adminClient
          .from('admin_email_logs')
          .insert({
            event_category: 'test',
            subject,
            recipient_email: recipientEmail,
            status: 'queued',
            metadata: details,
          })
          .select('id')
          .single()
        if (insertedLog?.id) {
          logId = insertedLog.id
        }
      }
    }

    if (!recipientEmail) {
      if (logId) {
        await adminClient
          .from('admin_email_logs')
          .update({
            provider: 'none',
            status: 'skipped',
            error_message: 'No recipient email configured for Super Admin alerts',
          })
          .eq('id', logId)
      }
      return new Response(JSON.stringify({ success: false, status: 'skipped', message: 'No recipient email configured.' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const watTime = new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(new Date())

    const badge = formatCategoryBadge(category)
    const detailEntries = Object.entries(details)

    const detailRowsHtml = detailEntries
      .map(
        ([k, v]) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:700;color:#475569;width:38%;vertical-align:top;">${escapeHtml(k)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;word-break:break-word;">${escapeHtml(v)}</td>
        </tr>`
      )
      .join('')

    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#059669,#0d9488);padding:20px 24px;color:#ffffff;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">JAMBStar Admin Audit</div>
              <div style="font-size:18px;font-weight:800;margin-top:4px;">${escapeHtml(subject)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              <div style="margin-bottom:14px;">
                <span style="display:inline-block;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:800;background-color:${badge.bg};color:${badge.fg};">${badge.label}</span>
                <span style="font-size:11px;color:#64748b;margin-left:8px;">${escapeHtml(watTime)} WAT</span>
              </div>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#1e293b;white-space:pre-wrap;">${escapeHtml(summary)}</p>
              ${
                detailRowsHtml
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:10px;border-collapse:collapse;margin-bottom:20px;">${detailRowsHtml}</table>`
                  : ''
              }
              <a href="https://jambstar.tech/admin" style="display:inline-block;padding:10px 18px;background-color:#059669;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:10px;">Open JAMBStar Admin Portal</a>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              Automated security and operations audit alert from JAMBStar (jambstar.tech).
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

    const detailLinesText = detailEntries.map(([k, v]) => `- ${k}: ${String(v ?? '')}`).join('\n')
    const text = [
      `[${badge.label}] ${subject}`,
      `Time: ${watTime} WAT`,
      '',
      summary,
      detailLinesText ? `\nDetails:\n${detailLinesText}` : '',
      '\nOpen Admin Portal: https://jambstar.tech/admin',
    ]
      .filter(Boolean)
      .join('\n')

    const resendKey = Deno.env.get('RESEND_API_KEY')?.trim() || ''
    const brevoKey = Deno.env.get('BREVO_API_KEY')?.trim() || ''
    const fromEmail = Deno.env.get('ALERT_FROM_EMAIL')?.trim() || ''

    let provider: 'resend' | 'brevo' | 'none' = 'none'
    let sendError: string | null = null

    if (resendKey) {
      provider = 'resend'
      const resendPayload: Record<string, unknown> = {
        from: fromEmail || 'JAMBStar Alerts <onboarding@resend.dev>',
        to: [recipientEmail],
        subject,
        html,
        text,
      }
      if (replyTo) {
        resendPayload.reply_to = replyTo
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(resendPayload),
      })

      if (!res.ok) {
        const errBody = await res.text()
        sendError = `Resend (${res.status}): ${errBody}`
      }
    } else if (brevoKey) {
      provider = 'brevo'
      const senderEmailMatch = fromEmail.match(/<([^>]+)>/)
      const senderEmail = senderEmailMatch ? senderEmailMatch[1] : fromEmail || recipientEmail
      const brevoPayload: Record<string, unknown> = {
        sender: { name: 'JAMBStar Alerts', email: senderEmail },
        to: [{ email: recipientEmail }],
        subject,
        htmlContent: html,
        textContent: text,
      }
      if (replyTo) {
        brevoPayload.replyTo = { email: replyTo }
      }

      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(brevoPayload),
      })

      if (!res.ok) {
        const errBody = await res.text()
        sendError = `Brevo (${res.status}): ${errBody}`
      }
    } else {
      const skipMsg = 'No RESEND_API_KEY or BREVO_API_KEY secret configured yet'
      if (logId) {
        await adminClient
          .from('admin_email_logs')
          .update({
            provider: 'none',
            status: 'skipped',
            error_message: skipMsg,
          })
          .eq('id', logId)
      }
      return new Response(JSON.stringify({ success: false, status: 'skipped', provider: 'none', message: skipMsg }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (sendError) {
      if (logId) {
        await adminClient
          .from('admin_email_logs')
          .update({
            provider,
            status: 'failed',
            error_message: sendError.slice(0, 500),
          })
          .eq('id', logId)
      }
      return new Response(JSON.stringify({ success: false, status: 'failed', provider, error: sendError }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (logId) {
      await adminClient
        .from('admin_email_logs')
        .update({
          provider,
          status: 'sent',
          error_message: null,
        })
        .eq('id', logId)
    }

    return new Response(JSON.stringify({ success: true, status: 'sent', provider, recipient: recipientEmail }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected error'
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
