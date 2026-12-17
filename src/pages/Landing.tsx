import React, { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { AnimatedExamTip } from "../components/AnimatedExamTip";

type AuthMode = "signin" | "signup" | "forgot_password";
type AcademicTrack = "Science" | "Arts" | "Commercial";

interface ActiveUser {
  id: string;
  email?: string;
  full_name?: string;
  track?: string;
  role?: string;
}

export const Landing: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [currentUser, setCurrentUser] = useState<ActiveUser | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [track, setTrack] = useState<AcademicTrack>("Science");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [accountLabel, setAccountLabel] = useState<"individual" | "organization">("individual");
  const [organizationName, setOrganizationName] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Compulsory Two-Option Referral Selector State
  const [referralMode, setReferralMode] = useState<"code" | "none" | null>(null);
  const [referralCodeInput, setReferralCodeInput] = useState<string>("");
  const [referralFromUrl, setReferralFromUrl] = useState<boolean>(false);
  const [referralValidation, setReferralValidation] = useState<{
    isValidating: boolean;
    isValid: boolean | null;
    referrerName: string | null;
    error: string | null;
  }>({
    isValidating: false,
    isValid: null,
    referrerName: null,
    error: null,
  });

  // MFA (2FA) Challenge State
  const [mfaChallengeMode, setMfaChallengeMode] = useState<boolean>(false);
  const [mfaFactorId, setMfaFactorId] = useState<string>("");
  const [mfaCode, setMfaCode] = useState<string>("");
  const [verifyingMfa, setVerifyingMfa] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);

  // Detect embedded social/in-app WebViews where Google OAuth is often blocked
  const isEmbeddedWebView =
    typeof navigator !== "undefined" &&
    /FBAN|FBAV|Instagram|TikTok|BytedanceWebview|musical_ly/i.test(navigator.userAgent || "");

  const validateCode = useCallback(async (codeToValidate: string) => {
    const clean = codeToValidate.trim().toUpperCase();
    if (!clean) {
      setReferralValidation({
        isValidating: false,
        isValid: false,
        referrerName: null,
        error: "Please enter your referral code.",
      });
      return false;
    }

    setReferralValidation((prev) => ({ ...prev, isValidating: true, error: null }));
    try {
      const { data, error } = await supabase.rpc("validate_referral_code", {
        p_code: clean,
      });

      if (error) throw error;

      if (data && data.valid) {
        setReferralValidation({
          isValidating: false,
          isValid: true,
          referrerName: data.referrer_name || "Affiliate",
          error: null,
        });
        return true;
      } else {
        setReferralValidation({
          isValidating: false,
          isValid: false,
          referrerName: null,
          error: "Invalid referral code. Please check the code or select 'No referral'.",
        });
        return false;
      }
    } catch {
      setReferralValidation({
        isValidating: false,
        isValid: false,
        referrerName: null,
        error: "Unable to verify referral code. Please check your connection.",
      });
      return false;
    }
  }, []);

  // Real-time password criteria for registration
  const passwordCriteria = [
    {
      id: "length",
      label: "At least 8 characters",
      isValid: password.length >= 8,
    },
    {
      id: "uppercase",
      label: "One uppercase letter",
      isValid: /[A-Z]/.test(password),
    },
    {
      id: "number",
      label: "One number",
      isValid: /[0-9]/.test(password),
    },
    {
      id: "special",
      label: "One special character",
      isValid: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const isPasswordValid = passwordCriteria.every(
    (criterion) => criterion.isValid,
  );

  // Sync mode with URL search parameters (e.g., /?auth=signup from route guards)
  useEffect(() => {
    const authParam = searchParams.get("auth");
    const timer = setTimeout(() => {
      if (authParam === "signup") {
        setMode("signup");
        setErrorMessage(null);
      } else if (authParam === "signin" || authParam === "login") {
        setMode("signin");
        setErrorMessage(null);
      } else if (authParam === "forgot" || authParam === "forgot_password") {
        setMode("forgot_password");
        setErrorMessage(null);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [searchParams]);

  // Inspect URL referral parameter (?ref=... or ?referral=...) and persistent localStorage
  useEffect(() => {
    const rawRef = searchParams.get("ref") || searchParams.get("referral");
    const timer = setTimeout(() => {
      if (rawRef && rawRef.trim()) {
        const cleanRef = rawRef.trim().toUpperCase();
        try {
          localStorage.setItem("jambstar_referral_code", cleanRef);
        } catch (e) {
          console.warn("localStorage write error:", e);
        }
        setReferralMode("code");
        setReferralCodeInput(cleanRef);
        setReferralFromUrl(true);
        setMode("signup");
        void validateCode(cleanRef);
      } else {
        try {
          const stored = localStorage.getItem("jambstar_referral_code");
          if (stored && stored.trim()) {
            const cleanRef = stored.trim().toUpperCase();
            setReferralMode("code");
            setReferralCodeInput(cleanRef);
            void validateCode(cleanRef);
          }
        } catch (e) {
          console.warn("localStorage read error:", e);
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [searchParams, validateCode]);

  // Check active Supabase session
  useEffect(() => {
    const checkActiveSession = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          // If user has TOTP 2FA enabled and is still at AAL1 (e.g. returning Google OAuth user), trigger MFA challenge
          try {
            const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            if (aalData && aalData.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
              const { data: factors } = await supabase.auth.mfa.listFactors();
              const totp = factors?.totp?.[0];
              if (totp) {
                setMfaFactorId(totp.id);
                setMfaChallengeMode(true);
                setCurrentUser(null);
                setCheckingSession(false);
                return;
              }
            }
          } catch (mfaErr) {
            console.warn("Session MFA check note:", mfaErr);
          }

          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name, track, role")
            .eq("id", session.user.id)
            .maybeSingle();

          setCurrentUser({
            id: session.user.id,
            email: session.user.email,
            full_name:
              profile?.full_name ||
              session.user.user_metadata?.full_name ||
              "Candidate",
            track:
              profile?.track || session.user.user_metadata?.track || "Science",
            role: profile?.role || "student",
          });
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error("Session check error:", err);
      } finally {
        setCheckingSession(false);
      }
    };

    checkActiveSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, track, role")
          .eq("id", session.user.id)
          .maybeSingle();

        setCurrentUser({
          id: session.user.id,
          email: session.user.email,
          full_name:
            profile?.full_name ||
            session.user.user_metadata?.full_name ||
            "Candidate",
          track:
            profile?.track || session.user.user_metadata?.track || "Science",
          role: profile?.role || "student",
        });
      } else {
        setCurrentUser(null);
      }
      setCheckingSession(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    // 1. Forgot Password Recovery submission
    if (mode === "forgot_password") {
      if (!email.trim()) {
        setErrorMessage("Please provide your registered email address.");
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        await supabase.rpc("log_auth_event", {
          p_event_type: "PASSWORD_RESET_REQUESTED",
          p_email: email.trim(),
          p_user_agent: navigator.userAgent,
        });
        setSuccessMessage(
          "Password reset link sent! Check your email inbox to update your password.",
        );
      } catch (err: unknown) {
        const error = err as Error;
        setErrorMessage(
          error.message || "Failed to send reset link. Please verify your email and try again.",
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMessage("Please provide both an email address and a password.");
      return;
    }

    if (mode === "signup" && !isPasswordValid) {
      setErrorMessage(
        "Please ensure your password meets all required security criteria.",
      );
      return;
    }

    if (mode === "signup") {
      if (accountLabel === "organization" && organizationName.trim().length < 2) {
        setErrorMessage("Please enter your Organization / Coaching Center name.");
        return;
      }
      if (referralMode === null) {
        setErrorMessage("Please select whether you have a referral code or choose 'No referral'.");
        return;
      }
      if (referralMode === "code") {
        const isValid = await validateCode(referralCodeInput);
        if (!isValid) {
          setErrorMessage("Invalid referral code. Please check the code or select 'No referral'.");
          return;
        }
      }
    }

    if (mode === "signin" && password.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);

    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          // Log failed login event for telemetry and suspicious burst detection
          await supabase.rpc("log_auth_event", {
            p_event_type: "LOGIN_FAILED",
            p_email: email.trim(),
            p_user_agent: navigator.userAgent,
          });

          if (
            error.message.toLowerCase().includes("invalid login credentials")
          ) {
            setErrorMessage(
              "Invalid email or password. Please verify your credentials.",
            );
          } else {
            setErrorMessage(error.message);
          }
          return;
        }

        if (data.user) {
          // Check if candidate or administrator has enrolled TOTP Multi-Factor Authentication
          try {
            const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            if (aalData && aalData.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
              const { data: factors } = await supabase.auth.mfa.listFactors();
              const totp = factors?.totp?.[0];
              if (totp) {
                setMfaFactorId(totp.id);
                setMfaChallengeMode(true);
                setLoading(false);
                return;
              }
            }
          } catch (mfaCheckErr) {
            console.warn("MFA level inspection note:", mfaCheckErr);
          }

          // Telemetry for successful authentication
          await supabase.rpc("log_auth_event", {
            p_event_type: "LOGIN_SUCCESS",
            p_email: email.trim(),
            p_user_agent: navigator.userAgent,
          });

          navigate("/dashboard");
        }
      } else {
        // Registration mode
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || "Student Candidate",
              track,
              gender,
              account_label: accountLabel,
              organization_name:
                accountLabel === "organization" ? organizationName.trim() : null,
              referral_code:
                referralMode === "code" && referralCodeInput.trim()
                  ? referralCodeInput.trim().toUpperCase()
                  : null,
            },
          },
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        try {
          localStorage.removeItem("jambstar_referral_code");
        } catch {
          // ignore storage removal errors
        }

        if (data.session) {
          // Automatic login upon registration
          navigate("/dashboard");
        } else if (data.user) {
          setSuccessMessage(
            "Registration successful! Please check your email to verify your account, or sign in.",
          );
          setMode("signin");
        }
      }
    } catch (err: unknown) {
      const error = err as Error;
      setErrorMessage(
        error.message || "An unexpected error occurred. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setGoogleLoading(true);
    try {
      // Persist referral & account selection across OAuth redirect
      try {
        if (referralMode === "code" && referralCodeInput.trim()) {
          localStorage.setItem("jambstar_referral_code", referralCodeInput.trim().toUpperCase());
        }
        localStorage.setItem("jambstar_oauth_account_label", accountLabel);
        if (accountLabel === "organization" && organizationName.trim()) {
          localStorage.setItem("jambstar_oauth_org_name", organizationName.trim());
        } else {
          localStorage.removeItem("jambstar_oauth_org_name");
        }
      } catch {
        // ignore storage errors
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch (err: unknown) {
      const e = err as Error;
      setErrorMessage(e.message || "Could not start Google sign-in. Please try again.");
      setGoogleLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanCode = mfaCode.trim().replace(/\D/g, "");
    if (!cleanCode || cleanCode.length !== 6) {
      setErrorMessage("Please enter the 6-digit code from your authenticator app.");
      return;
    }

    setVerifyingMfa(true);
    try {
      const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId: mfaFactorId,
      });
      if (challengeErr) throw challengeErr;

      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: cleanCode,
      });
      if (verifyErr) throw verifyErr;

      await supabase.rpc("log_auth_event", {
        p_event_type: "MFA_VERIFIED",
        p_email: email.trim(),
        p_user_agent: navigator.userAgent,
      });

      navigate("/dashboard");
    } catch (err: unknown) {
      const e = err as Error;
      await supabase.rpc("log_auth_event", {
        p_event_type: "MFA_CHALLENGE_FAILED",
        p_email: email.trim(),
        p_user_agent: navigator.userAgent,
      });
      setErrorMessage(e.message || "Invalid authenticator code. Please check your app and try again.");
    } finally {
      setVerifyingMfa(false);
    }
  };

  const handleCancelMfa = async () => {
    await supabase.auth.signOut();
    setMfaChallengeMode(false);
    setMfaCode("");
    setMfaFactorId("");
    setErrorMessage(null);
  };

  return (
    <div className="py-6 sm:py-12 px-3 sm:px-6 max-w-6xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column: Hero & Value Proposition */}
        <div className="lg:col-span-7 text-center lg:text-left space-y-6">
          <div className="flex justify-center lg:justify-start">
            <img
              src="/jambstar_full_logo.jpg"
              alt="JAMBStar UTME Simulator"
              className="h-40 sm:h-45 lg:h-50 w-auto object-contain rounded-xl"
            />
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 text-xs sm:text-sm font-semibold tracking-wide text-emerald-700 bg-emerald-100 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            JAMB UTME CBT Preparation Platform
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-gray-900 leading-tight">
            Master Your JAMB Exam with{" "}
            <span className="text-emerald-600">JAMBStar</span>
          </h1>

          <p className="text-base sm:text-lg text-gray-600 max-w-xl mx-auto lg:mx-0">
            Practice thousands of past questions in real CBT exam conditions.
            Build exam speed, master high-yield topics, and achieve 300+ in your
            UTME.
          </p>

          {/* Quick Stats or Key Features */}
          <div className="pt-2 grid grid-cols-3 gap-3 sm:gap-4 max-w-lg mx-auto lg:mx-0">
            <div className="p-3 bg-white rounded-xl border border-gray-200 shadow-2xs">
              <div className="text-xl sm:text-2xl font-bold text-emerald-600">
                10k+
              </div>
              <div className="text-xs text-gray-500 font-medium">
                Verified Questions
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-gray-200 shadow-2xs">
              <div className="text-xl sm:text-2xl font-bold text-emerald-600">
                8-Key
              </div>
              <div className="text-xs text-gray-500 font-medium">
                JAMB CBT Simulation
              </div>
            </div>
            <div className="p-3 bg-white rounded-xl border border-gray-200 shadow-2xs">
              <div className="text-xl sm:text-2xl font-bold text-emerald-600">
                3 Tracks
              </div>
              <div className="text-xs text-gray-500 font-medium">
                Science/Arts/Comm
              </div>
            </div>
          </div>

          {/* Prominent 10-Question Demo Action & Pricing */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/quiz?demo=true")}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-md hover:shadow-lg transition-all duration-150 cursor-pointer group"
            >
              <span>⚡ Try 10-Question Demo</span>
              <span className="group-hover:translate-x-1 transition-transform">
                →
              </span>
            </button>
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm sm:text-base font-bold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 shadow-2xs hover:border-emerald-500 hover:text-emerald-700 transition-all cursor-pointer"
            >
              <span>💎 View Plans & Pricing (₦1,000)</span>
            </Link>
          </div>
          <p className="text-xs text-gray-500 font-medium text-center lg:text-left">
            Free instant preview • No account required
          </p>
        </div>

        {/* Right Column: Conditionally render Welcome Back component OR Login/Signup Form */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto">
          {checkingSession ? (
            /* Loading Skeleton while session resolves */
            <div className="bg-white rounded-2xl border border-gray-200 shadow-lg p-8 text-center animate-pulse">
              <div className="w-16 h-16 bg-gray-200 rounded-full mx-auto mb-4"></div>
              <div className="h-5 bg-gray-200 rounded w-3/4 mx-auto mb-3"></div>
              <div className="h-4 bg-gray-200 rounded w-1/2 mx-auto mb-6"></div>
              <div className="h-12 bg-gray-200 rounded-xl w-full"></div>
            </div>
          ) : currentUser ? (
            /* ================================================================= */
            /* ANIMATED DAILY EXAM TIPS & FACTS WIDGET                           */
            /* ================================================================= */
            <AnimatedExamTip
              currentUser={currentUser}
              onSignOut={handleSignOut}
            />
          ) : (
            /* ================================================================= */
            /* LOGIN / REGISTRATION FORM CARD (Rendered when unauthenticated)    */
            /* ================================================================= */
            <div className="bg-white rounded-2xl border border-gray-200 shadow-lg p-6 sm:p-8">
              {/* Highlight Banner if redirected from a protected route */}
              {searchParams.get("auth") === "signup" && (
                <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 shadow-2xs animate-in fade-in duration-200">
                  <span className="text-amber-600 text-base leading-none">🔒</span>
                  <div className="flex-1">
                    <strong className="block font-bold">Candidate Account Required</strong>
                    <span className="text-amber-800">
                      Sign in or create a free account to access your Dashboard, full mock drills, and score history.
                    </span>
                  </div>
                </div>
              )}

              {/* If Two-Factor Challenge is Active */}
              {mfaChallengeMode ? (
                <div className="space-y-5 animate-in fade-in duration-200">
                  <div className="text-center space-y-2 pb-2 border-b border-gray-100">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl mx-auto shadow-2xs">
                      🔐
                    </div>
                    <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">
                      Two-Factor Authentication
                    </h2>
                    <p className="text-xs text-gray-600 max-w-xs mx-auto">
                      Enter the 6-digit verification code from your authenticator app (e.g., Google Authenticator, Authy) to complete your sign-in.
                    </p>
                  </div>

                  {/* Error Message Box */}
                  {errorMessage && (
                    <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
                      <span className="text-red-500 text-base leading-none">⚠️</span>
                      <div className="flex-1 font-medium">{errorMessage}</div>
                    </div>
                  )}

                  <form onSubmit={handleVerifyMfa} className="space-y-4">
                    <div>
                      <label
                        htmlFor="mfa-auth-code"
                        className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2 text-center"
                      >
                        6-Digit Security Code
                      </label>
                      <input
                        id="mfa-auth-code"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        required
                        autoFocus
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="••••••"
                        className="w-full text-center tracking-[0.6em] font-mono text-2xl font-black py-3 px-4 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all placeholder:tracking-normal placeholder:font-normal placeholder:text-gray-300"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={verifyingMfa || mfaCode.trim().length !== 6}
                      className="w-full py-3 px-4 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-700 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {verifyingMfa ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Verifying Security Code...</span>
                        </>
                      ) : (
                        <span>Verify & Sign In</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleCancelMfa}
                      className="w-full py-2 text-xs font-semibold text-gray-500 hover:text-gray-800 transition-colors cursor-pointer text-center block"
                    >
                      Cancel and return to sign in
                    </button>
                  </form>
                </div>
              ) : (
                <>
                  {/* Mode Switcher Tabs */}
                  {mode === "forgot_password" ? (
                <div className="flex items-center justify-between pb-3 mb-5 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      Account Recovery
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 cursor-pointer"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              ) : (
                <div className="flex rounded-xl bg-gray-100 p-1 mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                      mode === "signin"
                        ? "bg-white text-gray-900 shadow-xs"
                        : "text-gray-500 hover:text-gray-900"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                      mode === "signup"
                        ? "bg-white text-gray-900 shadow-xs"
                        : "text-gray-500 hover:text-gray-900"
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              )}

              <div className="mb-5">
                <h2 className="text-xl font-bold text-gray-900">
                  {mode === "forgot_password"
                    ? "Reset Your Password"
                    : mode === "signin"
                    ? "Welcome Back, Candidate"
                    : "Create Student Account"}
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  {mode === "forgot_password"
                    ? "Enter your registered email address and we will send you a password recovery link."
                    : mode === "signin"
                    ? "Sign in to access your test history, analytics, and timed CBT mocks."
                    : "Register your candidate profile and start your prep today."}
                </p>
              </div>

              {/* Error Message Box */}
              {errorMessage && (
                <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
                  <span className="text-red-500 text-base leading-none">
                    ⚠️
                  </span>
                  <div className="flex-1 font-medium">{errorMessage}</div>
                </div>
              )}

              {/* Success Message Box */}
              {successMessage && (
                <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-start gap-2.5">
                  <span className="text-emerald-500 text-base leading-none">
                    ✓
                  </span>
                  <div className="flex-1 font-medium">{successMessage}</div>
                </div>
              )}

              {/* Embedded In-App Browser Notice for Google OAuth */}
              {mode !== "forgot_password" && isEmbeddedWebView && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  <strong>In-App Browser Detected:</strong> Google sign-in may be blocked inside Instagram, Facebook, or TikTok browsers. Tap the menu (•••) and choose <strong>Open in Chrome / Safari</strong>, or sign in with Email &amp; Password below.
                </div>
              )}

              {/* Continue with Google OAuth Button (above Email/Password) */}
              {mode !== "forgot_password" && (
                <div className="mb-4 space-y-3">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleLoading || loading}
                    className="w-full py-2.5 px-4 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 font-bold text-sm shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50"
                  >
                    {googleLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                        <span>Connecting to Google...</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                          />
                        </svg>
                        <span>Continue with Google</span>
                      </>
                    )}
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-gray-200" />
                    <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      or with email
                    </span>
                    <div className="flex-grow border-t border-gray-200" />
                  </div>
                </div>
              )}

              {/* Auth Form */}
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {mode === "signup" && (
                  <>
                    {/* Account Type / Label Selector */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">
                        Account Type
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setAccountLabel("individual")}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            accountLabel === "individual"
                              ? "border-emerald-600 bg-emerald-50/80 ring-1 ring-emerald-500"
                              : "border-gray-200 bg-white hover:border-gray-300"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-900">👤 Individual</span>
                            {accountLabel === "individual" && (
                              <span className="text-[10px] font-bold text-emerald-700">Selected</span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 mt-1 leading-snug">
                            Student or Campus Creator - practice UTME CBT &amp; earn referral rewards
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAccountLabel("organization")}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            accountLabel === "organization"
                              ? "border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-500"
                              : "border-gray-200 bg-white hover:border-gray-300"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-900">🏫 Organization</span>
                            {accountLabel === "organization" && (
                              <span className="text-[10px] font-bold text-indigo-700">Selected</span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 mt-1 leading-snug">
                            Coaching Center, School, or Tutorial Academy - institutional CBT &amp; partner program
                          </p>
                        </button>
                      </div>
                    </div>

                    {accountLabel === "organization" && (
                      <div>
                        <label
                          htmlFor="organization-name"
                          className="block text-xs font-semibold text-indigo-800 uppercase tracking-wider mb-1"
                        >
                          Organization / Center Name *
                        </label>
                        <input
                          id="organization-name"
                          type="text"
                          required
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="e.g. Apex Scholars Tutorial Center"
                          className="w-full px-3.5 py-2.5 rounded-lg border border-indigo-300 bg-indigo-50/30 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="full-name"
                        className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
                      >
                        Full Name
                      </label>
                      <input
                        id="full-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Chinelo Okonkwo"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                      />
                    </div>

                    {/* Academic Track Picker */}
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                        Academic Track
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          ["Science", "Arts", "Commercial"] as AcademicTrack[]
                        ).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTrack(t)}
                            className={`py-2 px-1 text-xs font-semibold rounded-lg border text-center transition-all ${
                              track === t
                                ? "border-emerald-600 bg-emerald-50 text-emerald-700 font-bold"
                                : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Compulsory Gender Dropdown */}
                    <div>
                      <label
                        htmlFor="gender"
                        className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
                      >
                        Gender *
                      </label>
                      <select
                        id="gender"
                        required
                        value={gender}
                        onChange={(e) => setGender(e.target.value as "male" | "female")}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white font-medium text-gray-800 transition-colors"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                      </select>
                    </div>

                    {/* Compulsory Two-Option Referral Selector */}
                    <div className="pt-1">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">
                          Referral Invitation *
                        </label>
                        {referralFromUrl && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                            ✓ Applied from link
                          </span>
                        )}
                      </div>

                      {/* 2-Option Card Grid */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReferralMode("code");
                            if (referralCodeInput.trim()) {
                              validateCode(referralCodeInput);
                            }
                          }}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            referralMode === "code"
                              ? "border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-2 ring-emerald-500/20"
                              : "border-gray-200 bg-white hover:border-gray-300 text-gray-700"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-base">🎟️</span>
                            <span
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                                referralMode === "code"
                                  ? "border-emerald-600 bg-emerald-600"
                                  : "border-gray-300"
                              }`}
                            >
                              {referralMode === "code" && (
                                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              )}
                            </span>
                          </div>
                          <span className="text-xs font-bold mt-2">I have a referral code</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setReferralMode("none");
                            setReferralCodeInput("");
                            setReferralFromUrl(false);
                            setReferralValidation({
                              isValidating: false,
                              isValid: null,
                              referrerName: null,
                              error: null,
                            });
                          }}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            referralMode === "none"
                              ? "border-slate-800 bg-slate-50 text-slate-900 ring-2 ring-slate-800/10"
                              : "border-gray-200 bg-white hover:border-gray-300 text-gray-700"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-base">🚀</span>
                            <span
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                                referralMode === "none"
                                  ? "border-slate-800 bg-slate-800"
                                  : "border-gray-300"
                              }`}
                            >
                              {referralMode === "none" && (
                                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              )}
                            </span>
                          </div>
                          <span className="text-xs font-bold mt-2">No referral</span>
                        </button>
                      </div>

                      {/* Code Input Field when Option A is selected */}
                      {referralMode === "code" && (
                        <div className="mt-2.5 space-y-1.5 animate-in fade-in duration-150">
                          <div className="relative">
                            <input
                              type="text"
                              value={referralCodeInput}
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase();
                                setReferralCodeInput(val);
                                if (val.trim()) {
                                  validateCode(val);
                                } else {
                                  setReferralValidation({
                                    isValidating: false,
                                    isValid: null,
                                    referrerName: null,
                                    error: null,
                                  });
                                }
                              }}
                              onBlur={() => {
                                if (referralCodeInput.trim()) {
                                  validateCode(referralCodeInput);
                                }
                              }}
                              placeholder="e.g. JAMB-STAR-ABCD"
                              className={`w-full px-3.5 py-2.5 rounded-lg border text-base sm:text-sm font-mono focus:outline-none transition-colors ${
                                referralValidation.isValid === true
                                  ? "border-emerald-500 bg-emerald-50/30 text-emerald-950 focus:ring-2 focus:ring-emerald-500"
                                  : referralValidation.isValid === false
                                  ? "border-rose-400 bg-rose-50/30 text-rose-950 focus:ring-2 focus:ring-rose-400"
                                  : "border-gray-300 focus:ring-2 focus:ring-emerald-500"
                              }`}
                            />
                            {referralValidation.isValidating && (
                              <div className="absolute right-3 top-2.5 text-xs text-gray-400 flex items-center gap-1.5">
                                <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                                <span>Checking...</span>
                              </div>
                            )}
                          </div>

                          {/* Live validation feedback */}
                          {referralValidation.isValid === true && (
                            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                              <span>✓</span>
                              <span>
                                Referral code verified (Referred by {referralValidation.referrerName})
                              </span>
                            </div>
                          )}
                          {referralValidation.isValid === false && (
                            <div className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                              <span>⚠️</span>
                              <span>
                                {referralValidation.error ||
                                  "Invalid referral code. Please check the code or select 'No referral'."}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="email"
                    className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
                  >
                    Email Address
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                  />
                </div>

                {mode !== "forgot_password" && (
                  <div>
                    <label
                      htmlFor="password"
                      className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-gray-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        title={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <svg
                            className="w-5 h-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                            />
                          </svg>
                        ) : (
                          <svg
                            className="w-5 h-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            />
                          </svg>
                        )}
                      </button>
                    </div>

                    {mode === "signin" && (
                      <div className="flex justify-end mt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMode("forgot_password");
                            setErrorMessage(null);
                            setSuccessMessage(null);
                          }}
                          className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      </div>
                    )}

                    {/* Real-time Dynamic Password Validation Checklist (Registration only) */}
                    {mode === "signup" && (
                      <div className="mt-2.5 p-3 rounded-lg bg-gray-50 border border-gray-200">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 mb-2">
                          Password Requirements
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {passwordCriteria.map((c) => (
                            <div
                              key={c.id}
                              className={`flex items-center gap-2 transition-colors duration-200 ${
                                c.isValid
                                  ? "text-emerald-700 font-medium"
                                  : "text-gray-400"
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 transition-colors duration-200 ${
                                  c.isValid
                                    ? "bg-emerald-500 text-white font-bold"
                                    : "bg-gray-200 text-transparent border border-gray-300"
                                }`}
                              >
                                ✓
                              </span>
                              <span>{c.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    loading ||
                    (mode === "signup" && !isPasswordValid) ||
                    (mode === "forgot_password" && !email.trim())
                  }
                  className={`w-full mt-2 py-3 px-4 rounded-lg font-semibold text-sm shadow-sm transition-all duration-150 flex items-center justify-center gap-2 ${
                    loading ||
                    (mode === "signup" && !isPasswordValid) ||
                    (mode === "forgot_password" && !email.trim())
                      ? "bg-gray-200 text-gray-400 border border-gray-300 cursor-not-allowed"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  }`}
                >
                  {loading ? (
                    <>
                      <svg
                        className="animate-spin -ml-1 mr-2 h-4 w-4 text-white"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v8H4z"
                        />
                      </svg>
                      <span>Processing...</span>
                    </>
                  ) : mode === "forgot_password" ? (
                    "Send Password Reset Link"
                  ) : mode === "signin" ? (
                    "Sign In to Dashboard"
                  ) : (
                    "Create Account"
                  )}
                </button>
              </form>

              {/* Footer switcher */}
              <div className="mt-5 text-center text-xs text-gray-500">
                {mode === "forgot_password" ? (
                  <>
                    Remember your password?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signin");
                        setErrorMessage(null);
                        setSuccessMessage(null);
                      }}
                      className="font-semibold text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                    >
                      Return to Sign In
                    </button>
                  </>
                ) : mode === "signin" ? (
                  <>
                    Don't have an account yet?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signup");
                        setErrorMessage(null);
                        setSuccessMessage(null);
                      }}
                      className="font-semibold text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                    >
                      Register here
                    </button>
                  </>
                ) : (
                  <>
                    Already registered?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signin");
                        setErrorMessage(null);
                        setSuccessMessage(null);
                      }}
                      className="font-semibold text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                    >
                      Sign in here
                    </button>
                  </>
                )}
              </div>
            </>
          )}
            </div>
          )}
        </div>
      </div>



      {/* Feature Highlights Grid */}
      <div className="mt-16 sm:mt-24 grid grid-cols-1 md:grid-cols-3 gap-6 w-full text-left">
        <div className="p-5 sm:p-6 bg-white rounded-xl border border-gray-200 shadow-sm hover:shadow transition-shadow">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-lg mb-4">
            📚
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            Curated Past Questions
          </h3>
          <p className="mt-2 text-sm text-gray-600">
            Access thousands of verified JAMB past questions with in-depth
            step-by-step explanations.
          </p>
        </div>

        <div className="p-5 sm:p-6 bg-white rounded-xl border border-gray-200 shadow-sm hover:shadow transition-shadow">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-lg mb-4">
            ⏱️
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            Real CBT Simulation
          </h3>
          <p className="mt-2 text-sm text-gray-600">
            Experience the standard UTME 8-key CBT environment with live timer
            and subject switching.
          </p>
        </div>

        <div className="p-5 sm:p-6 bg-white rounded-xl border border-gray-200 shadow-sm hover:shadow transition-shadow">
          <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-lg mb-4">
            📊
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            Instant Analytics
          </h3>
          <p className="mt-2 text-sm text-gray-600">
            Identify your weak topics immediately with automated score
            breakdowns and timing stats.
          </p>
        </div>
      </div>

      {/* Google AdSense Crawler Compliance & Legal Navigation Section */}
      <div className="mt-16 pt-8 border-t border-gray-200 w-full flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-500">
        <div className="flex items-center gap-2">
          <span className="font-bold text-gray-800">JAMBStar Preparatory Portal</span>
          <span>•</span>
          <span>Independent UTME Simulation</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 font-medium text-gray-600">
          <Link to="/study-guides" className="hover:text-emerald-600 transition-colors">
            Study Guides
          </Link>
          <Link to="/pricing" className="hover:text-emerald-600 transition-colors">
            Pricing
          </Link>
          <Link to="/about" className="hover:text-emerald-600 transition-colors">
            About Us
          </Link>
          <Link to="/contact" className="hover:text-emerald-600 transition-colors">
            Contact
          </Link>
          <Link to="/privacy" className="hover:text-emerald-600 transition-colors">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-emerald-600 transition-colors">
            Terms of Service
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Landing;
