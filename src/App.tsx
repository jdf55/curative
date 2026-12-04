import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './state/auth';
import { DataProvider } from './state/data';
import { BottomNav, Spinner, ToastProvider } from './components/ui';
import { Landing } from './pages/Landing';
import { Today } from './pages/Today';

const Meds = lazy(() => import('./pages/Meds').then((m) => ({ default: m.Meds })));
const MedEdit = lazy(() => import('./pages/MedEdit').then((m) => ({ default: m.MedEdit })));
const MedDetail = lazy(() => import('./pages/MedDetail').then((m) => ({ default: m.MedDetail })));
const Assistant = lazy(() => import('./pages/Assistant').then((m) => ({ default: m.Assistant })));
const Insights = lazy(() => import('./pages/Insights').then((m) => ({ default: m.Insights })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })));
const Legal = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Legal })));

function Loading() {
  return <div className="full-center"><Spinner /></div>;
}

function Private({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const { session, profile, loading } = useAuth();
  const loc = useLocation();
  if (loading || (session && !profile)) return <Loading />;
  if (!session) return <Navigate to="/" replace state={{ from: loc.pathname }} />;
  if (!profile!.onboarded && loc.pathname !== '/welcome') return <Navigate to="/welcome" replace />;
  return (
    <>
      <Suspense fallback={<Loading />}>{children}</Suspense>
      {nav && <BottomNav />}
    </>
  );
}

function Home() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  if (session) return <Navigate to="/today" replace />;
  return <Landing />;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <ToastProvider>
          <ScrollTop />
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/welcome" element={<Private nav={false}><Onboarding /></Private>} />
            <Route path="/today" element={<Private><Today /></Private>} />
            <Route path="/meds" element={<Private><Meds /></Private>} />
            <Route path="/meds/new" element={<Private nav={false}><MedEdit /></Private>} />
            <Route path="/meds/:id" element={<Private><MedDetail /></Private>} />
            <Route path="/meds/:id/edit" element={<Private nav={false}><MedEdit /></Private>} />
            <Route path="/assistant" element={<Private><Assistant /></Private>} />
            <Route path="/insights" element={<Private><Insights /></Private>} />
            <Route path="/settings" element={<Private><Settings /></Private>} />
            <Route path="/privacy" element={<Suspense fallback={<Loading />}><Legal kind="privacy" /></Suspense>} />
            <Route path="/terms" element={<Suspense fallback={<Loading />}><Legal kind="terms" /></Suspense>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </DataProvider>
    </AuthProvider>
  );
}
