import { Outlet } from 'react-router-dom';
import TopBar from './TopBar';
import Sidebar from './Sidebar';
import BottomNav from './BottomNav';
import Toaster from './Toaster';

// Layout shell: skip-link → top bar → [sidebar (lg+) | page] → bottom nav (sm) → toaster.
// The <main id="main"> is the skip target; outlet renders the active route.
export default function AppShell() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-emerald-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <TopBar />
      <div className="mx-auto flex w-full max-w-[1400px]">
        <Sidebar />
        <main id="main" tabIndex={-1} className="min-h-[calc(100vh-3.5rem)] flex-1 px-3 pb-24 pt-4 sm:px-5 sm:pb-6 lg:pb-10 focus:outline-none">
          <Outlet />
        </main>
      </div>
      <BottomNav />
      <Toaster />
    </>
  );
}
