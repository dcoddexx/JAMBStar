import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export const AuthCallback: React.FC = () => {
  const navigate = useNavigate()
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    const finalizeOAuth = async () => {
      try {
        const params = new URLSearchParams(window.location.search)
        const oauthError = params.get('error_description') || params.get('error')
        if (oauthError) {
          throw new Error(oauthError)
        }

        const code = params.get('code')
        let {
          data: { session },
        } = await supabase.auth.getSession()

        if (!session && code) {
          const { data: exchanged, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code)
          if (exchangeErr) throw exchangeErr
          session = exchanged.session
        }

        if (!session?.user) {
          throw new Error('Could not complete Google sign-in. Please try again.')
        }

        // Log login event non-blockingly
        try {
          await supabase.rpc('log_auth_event', {
            p_event_type: 'LOGIN_SUCCESS',
            p_email: session.user.email || '',
            p_user_agent: navigator.userAgent,
          })
        } catch {
          // ignore telemetry error
        }

        // Check if returning user has TOTP 2FA enabled
        try {
          const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
          if (aalData && aalData.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
            if (isMounted) {
              navigate('/?mfa=required', { replace: true })
            }
            return
          }
        } catch {
          // ignore MFA check error
        }

        if (isMounted) {
          navigate('/dashboard', { replace: true })
        }
      } catch (err: unknown) {
        const e = err as Error
        if (isMounted) {
          setErrorMsg(e.message || 'Authentication callback failed.')
        }
      }
    }

    finalizeOAuth()

    return () => {
      isMounted = false
    }
  }, [navigate])

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 max-w-md w-full text-center space-y-4">
        {errorMsg ? (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto text-xl">
              ⚠️
            </div>
            <h1 className="text-lg font-bold text-gray-900">Sign-In Could Not Complete</h1>
            <p className="text-xs sm:text-sm text-gray-600">{errorMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/?auth=signin', { replace: true })}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
            >
              Back to Sign In
            </button>
          </>
        ) : (
          <>
            <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto" />
            <h1 className="text-base font-bold text-gray-900">Completing Google Sign-In...</h1>
            <p className="text-xs text-gray-500">
              Securing your session and preparing your JAMBStar dashboard.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

export default AuthCallback
