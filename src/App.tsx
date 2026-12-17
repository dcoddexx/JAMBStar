import React, { useState, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from "react-router-dom";
import { supabase } from "./lib/supabase";
import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import Quiz from "./pages/Quiz";
import Admin from "./pages/Admin";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import Contact from "./pages/Contact";
import Pricing from "./pages/Pricing";
import Settings from "./pages/Settings";
import ResetPassword from "./pages/ResetPassword";
import AuthCallback from "./pages/AuthCallback";
import StudyGuides from "./pages/StudyGuides";
import StudyGuideDetail from "./pages/StudyGuideDetail";
import PastQuestions from "./pages/PastQuestions";
import UtmeCalculator from "./pages/UtmeCalculator";
import About from "./pages/About";
import Navbar from "./components/Navbar";
import { normalizeRole, isUserAdmin } from "./lib/roles";
import { MaintenanceScreen } from "./components/MaintenanceScreen";
import { fetchSystemSettings, type SystemSettings } from "./services/systemSettings";

interface AuthUser {
  id: string;
  email?: string;
}

const NOINDEX_PREFIXES = ["/dashboard", "/admin", "/admin-portal", "/settings", "/reset-password", "/auth/callback"];

const RouteRobotsManager: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const isPrivateAppShell = NOINDEX_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement("meta");
      robotsMeta.name = "robots";
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = isPrivateAppShell ? "noindex, nofollow" : "index, follow";
  }, [pathname]);

  return null;
};

// -----------------------------------------------------------------------------
// ProtectedRoute: Redirects unauthenticated users to landing ('/?auth=signup')
// -----------------------------------------------------------------------------
interface ProtectedRouteProps {
  children: React.ReactNode;
  user: AuthUser | null;
  loading: boolean;
  mfaRequired?: boolean;
  redirectTo?: string;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  user,
  loading,
  mfaRequired = false,
  redirectTo = "/?auth=signup",
}) => {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin"></div>
        <span className="mt-3 text-xs font-semibold text-gray-500">
          Checking authorization...
        </span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={redirectTo} replace />;
  }

  if (mfaRequired) {
    return <Navigate to="/?mfa=required" replace />;
  }

  return <>{children}</>;
};


// -----------------------------------------------------------------------------
// AdminRoute: Checks user role from profiles; redirects students to '/dashboard'
// -----------------------------------------------------------------------------
interface AdminRouteProps {
  children: React.ReactNode;
  user: AuthUser | null;
  role: string | null;
  loading: boolean;
  mfaRequired?: boolean;
}

const AdminRoute: React.FC<AdminRouteProps> = ({
  children,
  user,
  role,
  loading,
  mfaRequired = false,
}) => {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin"></div>
        <span className="mt-3 text-xs font-semibold text-gray-500">
          Verifying administrator permissions...
        </span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  if (mfaRequired) {
    return <Navigate to="/?mfa=required" replace />;
  }

  // Authorize access if user has admin or super_admin role (normalized case-insensitively)
  if (!isUserAdmin(role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

// -----------------------------------------------------------------------------
// MaintenanceGuard: Intercepts candidate routes during scheduled maintenance
// Lockout prevention: Admin and Super Admin users bypass this guard completely
// -----------------------------------------------------------------------------
interface MaintenanceGuardProps {
  children: React.ReactNode;
  settings: SystemSettings | null;
  isAdmin: boolean;
  onRefresh: (fresh: SystemSettings) => void;
}

const MaintenanceGuard: React.FC<MaintenanceGuardProps> = ({
  children,
  settings,
  isAdmin,
  onRefresh,
}) => {
  if (settings?.is_maintenance && !isAdmin) {
    return <MaintenanceScreen settings={settings} onStatusRefreshed={onRefresh} />;
  }
  return <>{children}</>;
};

// -----------------------------------------------------------------------------
// Main App Component
// -----------------------------------------------------------------------------
const App: React.FC = () => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<"student" | "admin" | "super_admin" | null>(
    null,
  );
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [mfaRequired, setMfaRequired] = useState<boolean>(false);
  const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);

  const checkMfaStatus = async (): Promise<boolean> => {
    try {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return Boolean(aalData && aalData.nextLevel === "aal2" && aalData.currentLevel !== "aal2");
    } catch {
      return false;
    }
  };

  const checkMaintenance = async () => {
    try {
      const s = await fetchSystemSettings();
      setSystemSettings(s);
    } catch {
      // ignore
    }
  };

  // Query role from profiles table with normalization
  const fetchUserRole = async (
    userId: string
  ): Promise<"student" | "admin" | "super_admin"> => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        console.warn(
          "Could not fetch user role, defaulting to student:",
          error.message
        );
        return "student";
      }

      return normalizeRole(data?.role);
    } catch {
      return "student";
    }
  };

  // Subscribe to Supabase Auth State Changes and re-query profiles on active session
  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      try {
        await checkMaintenance();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          if (isMounted) {
            setUser({ id: session.user.id, email: session.user.email });
          }
          // Re-query profiles table directly to get latest live role on page refresh
          const [userRole, needsMfa] = await Promise.all([
            fetchUserRole(session.user.id),
            checkMfaStatus(),
          ]);
          if (isMounted) {
            setRole(userRole);
            setMfaRequired(needsMfa);
          }
        } else {
          if (isMounted) {
            setUser(null);
            setRole(null);
            setMfaRequired(false);
          }
        }
      } catch (err) {
        console.error("Auth initialization error:", err);
      } finally {
        if (isMounted) {
          setAuthLoading(false);
        }
      }
    };

    initializeAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        if (isMounted) {
          setUser({ id: session.user.id, email: session.user.email });
        }
        // Re-query profiles table whenever session changes
        const [userRole, needsMfa] = await Promise.all([
          fetchUserRole(session.user.id),
          checkMfaStatus(),
        ]);
        if (isMounted) {
          setRole(userRole);
          setMfaRequired(needsMfa);
        }
      } else {
        if (isMounted) {
          setUser(null);
          setRole(null);
          setMfaRequired(false);
        }
      }
      if (isMounted) {
        setAuthLoading(false);
      }
    });

    // Re-check profile role and system maintenance when window regains focus
    const handleFocus = async () => {
      checkMaintenance();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user && isMounted) {
        const [liveRole, needsMfa] = await Promise.all([
          fetchUserRole(session.user.id),
          checkMfaStatus(),
        ]);
        setRole(liveRole);
        setMfaRequired(needsMfa);
      }
    };

    window.addEventListener("focus", handleFocus);

    // Periodic check for maintenance auto-off expiration (every 60s)
    const maintenanceInterval = setInterval(checkMaintenance, 60000);

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      window.removeEventListener("focus", handleFocus);
      clearInterval(maintenanceInterval);
    };
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setRole(null);
  };

  const isPrivilegedAdmin = isUserAdmin(role);

  return (
    <BrowserRouter>
      <RouteRobotsManager />
      <div className="min-h-screen max-w-full overflow-x-hidden flex flex-col bg-slate-50 text-slate-900 antialiased font-sans">
        {/* Global Scheduled Maintenance Announcement Banner (Bypassed for Admins) */}
        {systemSettings?.is_maintenance && !isPrivilegedAdmin && (
          <div className="relative z-50 bg-amber-500 text-slate-950 px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-center flex items-center justify-center gap-2 shadow-xs border-b border-amber-600/30">
            <span>⚠️</span>
            <span>
              Scheduled maintenance is in progress. Practice drills and CBT testing are temporarily paused for updates.
            </span>
          </div>
        )}

        {/* Navigation Bar Component */}
        <Navbar user={user} role={role} onSignOut={handleSignOut} />

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 max-w-full overflow-x-clip">
          <Routes>
            <Route path="/" element={<Landing />} />

            {/* Candidate Protected Routes (Guarded by MaintenanceScreen) */}
            <Route
              path="/dashboard"
              element={
                <MaintenanceGuard settings={systemSettings} isAdmin={isPrivilegedAdmin} onRefresh={setSystemSettings}>
                  <ProtectedRoute user={user} loading={authLoading} mfaRequired={mfaRequired} redirectTo="/?auth=signup">
                    <Dashboard />
                  </ProtectedRoute>
                </MaintenanceGuard>
              }
            />
            {/* Candidate Settings Route (Guarded by MaintenanceScreen) */}
            <Route
              path="/settings"
              element={
                <MaintenanceGuard settings={systemSettings} isAdmin={isPrivilegedAdmin} onRefresh={setSystemSettings}>
                  <ProtectedRoute user={user} loading={authLoading} mfaRequired={mfaRequired} redirectTo="/?auth=signup">
                    <Settings />
                  </ProtectedRoute>
                </MaintenanceGuard>
              }
            />
            {/* CBT Quiz Route: accessible to logged-in candidates and guest demo candidates (Guarded by MaintenanceScreen) */}
            <Route
              path="/quiz"
              element={
                <MaintenanceGuard settings={systemSettings} isAdmin={isPrivilegedAdmin} onRefresh={setSystemSettings}>
                  <Quiz />
                </MaintenanceGuard>
              }
            />

            {/* Direct Login Shortcut */}
            <Route path="/login" element={<Navigate to="/?auth=login" replace />} />

            {/* Google OAuth PKCE Callback Route */}
            <Route path="/auth/callback" element={<AuthCallback />} />

            {/* Password Recovery Route */}
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Admin-Only Protected Route (Never Locked Out During Maintenance) */}
            <Route
              path="/admin"
              element={
                <AdminRoute user={user} role={role} loading={authLoading} mfaRequired={mfaRequired}>
                  <Admin />
                </AdminRoute>
              }
            />
            <Route
              path="/admin-portal"
              element={
                <AdminRoute user={user} role={role} loading={authLoading} mfaRequired={mfaRequired}>
                  <Admin />
                </AdminRoute>
              }
            />

            {/* Pricing & Subscription Page */}
            <Route path="/pricing" element={<Pricing />} />

            {/* High-Yield Study Guides & Revision Articles */}
            <Route path="/study-guides" element={<StudyGuides />} />
            <Route path="/study-guides/:slug" element={<StudyGuideDetail />} />

            {/* Public Past Questions Bank & UTME Aggregate Calculator */}
            <Route path="/past-questions" element={<PastQuestions />} />
            <Route path="/past-questions/:subject" element={<PastQuestions />} />
            <Route path="/utme-calculator" element={<UtmeCalculator />} />

            {/* Google AdSense Compliance & Legal Pages */}
            <Route path="/about" element={<About />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/contact" element={<Contact />} />

            {/* Fallback route */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        {/* Responsive Footer */}
        <footer className="border-t border-slate-200 bg-white py-6 sm:py-8 mt-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-slate-500">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800">JAMBStar</span>
              <span>•</span>
              <span>JAMB UTME CBT Preparation System</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 font-medium text-slate-600">
              <Link to="/" className="hover:text-emerald-600 transition-colors">
                Home
              </Link>
              <Link to="/past-questions" className="hover:text-emerald-600 transition-colors">
                Past Questions
              </Link>
              <Link to="/study-guides" className="hover:text-emerald-600 transition-colors">
                Study Guides
              </Link>
              <Link to="/utme-calculator" className="hover:text-emerald-600 transition-colors">
                UTME Calculator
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
            <p className="text-center md:text-right text-xs text-slate-400">
              © {new Date().getFullYear()} JAMBStar. Built for Nigerian UTME candidates.
            </p>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
};

export default App;
