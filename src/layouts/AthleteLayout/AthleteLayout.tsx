import { useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AthleteHistoryPage } from '../../pages/AthleteHistoryPage/AthleteHistoryPage';
import { AthleteResultExercisePage } from '../../pages/AthleteResultExercisePage/AthleteResultExercisePage';
import { AthleteTodayPage } from '../../pages/AthleteTodayPage/AthleteTodayPage';
import { AthleteTrainingPage } from '../../pages/AthleteTrainingPage/AthleteTrainingPage';
import { AthleteTrainingResultsPage } from '../../pages/AthleteTrainingResultsPage/AthleteTrainingResultsPage';
import type { User } from '../../shared/types/domain';

interface AthleteLayoutProps {
  user: User;
  token: string;
  onLogout: () => void;
}

export function AthleteLayout({ user, token, onLogout }: AthleteLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="coach-shell">
      <aside className={`app-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand-block">
          <span className="brand-mark">BD</span>
          <div>
            <strong>Дневник бильярда</strong>
            <small>Кабинет спортсмена</small>
          </div>
        </div>

        <nav className="side-nav" onClick={() => setMenuOpen(false)}>
          <NavLink to="/" end>
            Сегодня
          </NavLink>
          <NavLink to="/history">История</NavLink>
        </nav>

        <div className="sidebar-footer">
          <div>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <button className="ghost-button" onClick={onLogout}>
            Выйти
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="mobile-header">
          <button className="icon-button" onClick={() => setMenuOpen((value) => !value)} aria-label="Открыть меню">
            ☰
          </button>
          <strong>Дневник бильярда</strong>
        </header>

        <Routes>
          <Route path="/" element={<AthleteTodayPage token={token} user={user} />} />
          <Route path="/history" element={<AthleteHistoryPage token={token} />} />
          <Route path="/trainings/:id" element={<AthleteTrainingPage token={token} />} />
          <Route path="/trainings/:id/results/:itemId" element={<AthleteResultExercisePage token={token} />} />
          <Route path="/trainings/:id/results" element={<AthleteTrainingResultsPage token={token} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}
