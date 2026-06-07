import { useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AthleteDetailPage } from '../../pages/AthleteDetailPage/AthleteDetailPage';
import { AthletesPage } from '../../pages/AthletesPage/AthletesPage';
import { AnalyticsPage } from '../../pages/AnalyticsPage/AnalyticsPage';
import { CalendarPage } from '../../pages/CalendarPage/CalendarPage';
import { CreateTrainingPage } from '../../pages/CreateTrainingPage/CreateTrainingPage';
import { ExerciseDetailPage } from '../../pages/ExerciseDetailPage/ExerciseDetailPage';
import { ExerciseEditPage } from '../../pages/ExerciseEditPage/ExerciseEditPage';
import { ExercisesPage } from '../../pages/ExercisesPage/ExercisesPage';
import { GroupDetailPage } from '../../pages/GroupDetailPage/GroupDetailPage';
import { GroupsPage } from '../../pages/GroupsPage/GroupsPage';
import { LibraryPage } from '../../pages/LibraryPage/LibraryPage';
import { TrainingDetailsPage } from '../../pages/TrainingDetailsPage/TrainingDetailsPage';
import type { User } from '../../shared/types/domain';

interface CoachLayoutProps {
  user: User;
  token: string;
  onLogout: () => void;
}

export function CoachLayout({ user, token, onLogout }: CoachLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="coach-shell">
      <aside className={`app-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand-block">
          <span className="brand-mark">BD</span>
          <div>
            <strong>Дневник бильярда</strong>
            <small>Кабинет тренера</small>
          </div>
        </div>

        <nav className="side-nav" onClick={() => setMenuOpen(false)}>
          <NavLink to="/" end>
            Календарь
          </NavLink>
          <NavLink to="/exercises">Упражнения</NavLink>
          <NavLink to="/library">Библиотека</NavLink>
          <NavLink to="/athletes">Спортсмены</NavLink>
          <NavLink to="/groups">Группы</NavLink>
          <NavLink to="/analytics">Аналитика</NavLink>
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
          <Route path="/" element={<CalendarPage token={token} />} />
          <Route path="/calendar/new/:date" element={<CreateTrainingPage token={token} />} />
          <Route path="/calendar/:type/:id" element={<TrainingDetailsPage token={token} user={user} />} />
          <Route path="/exercises" element={<ExercisesPage token={token} />} />
          <Route path="/library" element={<LibraryPage token={token} />} />
          <Route path="/library/exercises/:id/edit" element={<ExerciseEditPage token={token} />} />
          <Route path="/library/exercises/:id" element={<ExerciseDetailPage token={token} />} />
          <Route path="/athletes" element={<AthletesPage token={token} />} />
          <Route path="/athletes/:id" element={<AthleteDetailPage token={token} />} />
          <Route path="/groups" element={<GroupsPage token={token} />} />
          <Route path="/groups/:id" element={<GroupDetailPage token={token} />} />
          <Route path="/analytics" element={<AnalyticsPage token={token} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}