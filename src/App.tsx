import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import Today from './pages/Today';
import Closet from './pages/Closet';
import GarmentPage from './pages/GarmentPage';
import { ReviewItem, ReviewList } from './pages/Review';
import LogDay from './pages/LogDay';
import AddFromLink from './pages/AddFromLink';
import CalendarPage from './pages/CalendarPage';
const Settings = lazy(() => import('./pages/Settings'));
import { runQueue } from './lib/garments';
import { askPersistenceOnce } from './lib/storage';

function UpdateBanner() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <button className="update-banner" onClick={() => updateServiceWorker(true)}>
      Hay una versión nueva de la app. Toca para actualizar.
    </button>
  );
}

const TABS = [
  { to: '/', label: 'Hoy', icon: '☀︎' },
  { to: '/armario', label: 'Armario', icon: '▦' },
  { to: '/calendario', label: 'Calendario', icon: '◫' },
  { to: '/ajustes', label: 'Ajustes', icon: '⚙︎' },
];

export default function App() {
  useEffect(() => {
    void runQueue();
    void askPersistenceOnce();
  }, []);

  return (
    <HashRouter>
      <UpdateBanner />
      <main className="app">
        <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/armario" element={<Closet />} />
          <Route path="/prenda/:id" element={<GarmentPage />} />
          <Route path="/anadir-enlace" element={<AddFromLink />} />
          <Route path="/revisar" element={<ReviewList />} />
          <Route path="/revisar/:id" element={<ReviewItem />} />
          <Route path="/registro/:date" element={<LogDay />} />
          <Route path="/calendario" element={<CalendarPage />} />
          <Route path="/ajustes" element={<Settings />} />
        </Routes>
        </Suspense>
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </HashRouter>
  );
}
