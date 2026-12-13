import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './lib/auth';
import { fadeInUp, skeletonCrossfade } from './lib/motion';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import LandingPage from './pages/LandingPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import FinDosLogo from './components/FinDosLogo';
import { AuthPageSkeleton, PasswordRecoverySkeleton, Skeleton } from './components/Skeleton';

function HomeRoute() {
  const { user, loading } = useAuth();
  return (
    <AnimatePresence mode="wait">
      {loading ? (
        <motion.div
          key="auth-loading"
          variants={skeletonCrossfade}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="min-h-viewport grid place-items-center bg-[#0B1018]"
        >
          <div className="flex flex-col items-center gap-3">
            <FinDosLogo size="lg" />
            <p className="text-sm text-[#94A3B8]">Loading your FinDos workspace…</p>
            <Skeleton className="h-1.5 w-36 rounded-full" />
          </div>
        </motion.div>
      ) : user ? (
        <motion.div key="home-dashboard" variants={fadeInUp} initial="hidden" animate="visible" exit="exit">
          <DashboardPage />
        </motion.div>
      ) : (
        <LandingPage />
      )}
    </AnimatePresence>
  );
}

function GuestOnly({
  skeletonKey,
  fallback,
  children,
}: {
  skeletonKey: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  return (
    <AnimatePresence mode="wait">
      {loading ? (
        <motion.div
          key={`guest-skeleton-${skeletonKey}`}
          variants={skeletonCrossfade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          {fallback}
        </motion.div>
      ) : user ? (
        <Navigate to="/" replace />
      ) : (
        children
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route
          path="/login"
          element={
            <GuestOnly skeletonKey="signin" fallback={<AuthPageSkeleton mode="signin" />}>
              <AuthPage mode="signin" />
            </GuestOnly>
          }
        />
        <Route
          path="/signup"
          element={
            <GuestOnly skeletonKey="signup" fallback={<AuthPageSkeleton mode="signup" />}>
              <AuthPage mode="signup" />
            </GuestOnly>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <GuestOnly skeletonKey="forgot-password" fallback={<PasswordRecoverySkeleton />}>
              <ForgotPasswordPage />
            </GuestOnly>
          }
        />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
  );
}
