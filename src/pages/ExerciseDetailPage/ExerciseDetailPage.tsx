import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ExercisePreview } from '../../features/exercises/ExercisePreview';
import { SpinPicker } from '../../features/exercises/SpinPicker';
import { apiFetch } from '../../shared/api/client';
import { powerValues } from '../../shared/constants/training';
import type { Exercise, Notice } from '../../shared/types/domain';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

function readExercise(data: unknown): Exercise | null {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    const value = record.exercise ?? record.data;
    if (value && typeof value === 'object') {
      return value as Exercise;
    }
  }

  return null;
}

export function ExerciseDetailPage({ token }: { token: string }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadExercise = useCallback(async () => {
    if (!id) {
      setNotice({ type: 'error', text: 'Упражнение не найдено.' });
      return;
    }

    setIsLoading(true);
    try {
      const data = await apiFetch<unknown>(`/exercises/${id}`, token);
      const nextExercise = readExercise(data);

      if (!nextExercise) {
        setNotice({ type: 'error', text: 'Упражнение не найдено.' });
        return;
      }

      setExercise(nextExercise);
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось загрузить упражнение.' });
    } finally {
      setIsLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    void loadExercise();
  }, [loadExercise]);

  const position = exercise?.position;

  return (
    <main className="page exercise-detail-page">
      <PageTitle title={exercise?.title ?? 'Упражнение'} subtitle={isLoading ? 'Загрузка...' : 'Просмотр упражнения'} />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      {exercise && (
        <section className="exercise-detail-layout">
          <div className="panel exercise-detail-preview-panel">
            <div className="panel-head exercise-detail-head">
              <div>
                <h2>Схема упражнения</h2>
              </div>
              <button className="ghost-button" type="button" onClick={() => navigate('/library')}>
                Назад
              </button>
              <button className="primary-button" type="button" onClick={() => navigate(`/library/exercises/${exercise.id}/edit`)}>
                Редактировать
              </button>
            </div>
            <ExercisePreview exercise={exercise} size="full" showGuides />
          </div>

          <aside className="panel exercise-detail-info-panel">
            <h2>Параметры</h2>
            {exercise.description && <p>{exercise.description}</p>}
            <div className="exercise-detail-control">
              <h3>Сила удара {position?.power ?? ''}</h3>
              <div className="power-grid readonly">
                {powerValues.map((value) => (
                  <button key={value} className={position?.power === value ? 'selected' : ''} type="button" disabled>
                    {value}
                  </button>
                ))}
              </div>
            </div>
            <div className="exercise-detail-control">
              <h3>Винт</h3>
              <SpinPicker spin={position?.spin} onChange={() => undefined} readonly />
            </div>
          </aside>
        </section>
      )}
    </main>
  );
}
