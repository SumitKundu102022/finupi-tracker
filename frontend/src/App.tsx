import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './lib/auth';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import LandingPage from './pages/LandingPage';
import FinDosLogo from './components/FinDosLogo';

function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#0B1018]">
        <div className="flex flex-col items-center gap-3">
          <FinDosLogo size="lg" />
          <p className="text-sm text-[#94A3B8]">Loading your FinDos workspace…</p>
        </div>
      </div>
    );
  }
  return user ? <DashboardPage /> : <LandingPage />;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/welcome" element={<LandingPage />} />
      <Route path="/login" element={<GuestOnly><AuthPage mode="signin" /></GuestOnly>} />
      <Route path="/signup" element={<GuestOnly><AuthPage mode="signup" /></GuestOnly>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
