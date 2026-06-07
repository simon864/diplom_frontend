import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminLayout } from './layouts/AdminLayout/AdminLayout';
import { AthleteLayout } from './layouts/AthleteLayout/AthleteLayout';
import { CoachLayout } from './layouts/CoachLayout/CoachLayout';
import { HeathPage } from './pages/HeathPage/HeathPage';
import { LoginPage } from './pages/LoginPage/LoginPage';
import { apiFetch } from './shared/api/client';
import { clearStoredAuth, readStoredAuth, writeStoredAuth } from './shared/auth/authStorage';
import type { AuthState } from './shared/auth/authStorage';
import type { User } from './shared/types/domain';
import './App.css';

function App() {
  const [auth, setAuth] = useState<AuthState>(() => readStoredAuth());
  const [sessionExpired, setSessionExpired] = useState(false);

  const login = (token: string, user: User) => {
    setSessionExpired(false);
    writeStoredAuth(token, user);
    setAuth({ token, user, isReady: true });
  };

  const logout = () => {
    setSessionExpired(false);
    clearStoredAuth();
    setAuth({ token: null, user: null, isReady: true });
  };

  useEffect(() => {
    const token = auth.token;
    if (!token) return;

    apiFetch<{ ok: true; user: User }>('/auth/me', token)
      .then((data) => {
        writeStoredAuth(token, data.user);
        setAuth({ token, user: data.user, isReady: true });
      })
      .catch(() => {
        clearStoredAuth();
        setSessionExpired(true);
        setAuth({ token: null, user: null, isReady: true });
      });
  }, [auth.token]);

  if (!auth.isReady) {
    return <div className="boot-screen">Загрузка...</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage onLogin={login} />} />
        <Route path="/heath" element={<HeathPage />} />
        <Route
          path="/*"
          element={
            <RequireAuthenticated auth={auth} sessionExpired={sessionExpired}>
              <RoleLayout auth={auth} onLogout={logout} />
            </RequireAuthenticated>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

function RequireAuthenticated({ auth, sessionExpired, children }: { auth: AuthState; sessionExpired: boolean; children: ReactNode }) {
  const location = useLocation();

  if (!auth.token || !auth.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname, reason: sessionExpired ? 'session_expired' : undefined }} />;
  }

  return children;
}

function RoleLayout({ auth, onLogout }: { auth: AuthState; onLogout: () => void }) {
  const token = auth.token as string;
  const user = auth.user as User;

  if (user.role === 'admin') {
    return <AdminLayout user={user} token={token} onLogout={onLogout} />;
  }

  if (user.role === 'coach') {
    return <CoachLayout user={user} token={token} onLogout={onLogout} />;
  }

  if (user.role === 'athlete') {
    return <AthleteLayout user={user} token={token} onLogout={onLogout} />;
  }

  return <Navigate to="/login" replace state={{ reason: 'unsupported_role' }} />;
}

export default App;
