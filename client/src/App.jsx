import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import AppShell from './layout/AppShell';
import Spinner from './primitives/Spinner';

// Lazy page bundles — each route splits into its own chunk so first-paint
// only ships the dashboard + router + layout, not every feature.
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const FilesPage = lazy(() => import('./pages/FilesPage'));
const RunsPage = lazy(() => import('./pages/RunsPage'));
const EnhancementsPage = lazy(() => import('./pages/EnhancementsPage'));
const LorasPage = lazy(() => import('./pages/LorasPage'));
const HeadshotsPage = lazy(() => import('./pages/HeadshotsPage'));
const MaskPage = lazy(() => import('./pages/MaskPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function PageFallback() {
  return (
    <div role="status" className="flex items-center gap-2 py-8 text-sm text-zinc-500">
      <Spinner /> Loading page…
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Suspense fallback={<PageFallback />}><DashboardPage /></Suspense>} />
          <Route path="files" element={<Suspense fallback={<PageFallback />}><FilesPage /></Suspense>} />
          <Route path="runs" element={<Suspense fallback={<PageFallback />}><RunsPage /></Suspense>} />
          <Route path="enhancements" element={<Suspense fallback={<PageFallback />}><EnhancementsPage /></Suspense>} />
          <Route path="loras" element={<Suspense fallback={<PageFallback />}><LorasPage /></Suspense>} />
          <Route path="billing" element={<Suspense fallback={<PageFallback />}><BillingPage /></Suspense>} />
          <Route path="tools/headshots" element={<Suspense fallback={<PageFallback />}><HeadshotsPage /></Suspense>} />
          <Route path="tools/mask" element={<Suspense fallback={<PageFallback />}><MaskPage /></Suspense>} />
          <Route path="*" element={<Suspense fallback={<PageFallback />}><NotFoundPage /></Suspense>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
