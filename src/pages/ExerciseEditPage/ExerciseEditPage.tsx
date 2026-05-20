import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ExerciseEditor } from '../../features/exercises/ExerciseEditor';
import { apiFetch } from '../../shared/api/client';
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

export function ExerciseEditPage({ token }: { token: string }) {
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

  return (
    <main className="page exercises-page">
      <PageTitle title="Редактирование упражнения" subtitle={isLoading ? 'Загрузка...' : exercise?.title ?? ''} />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}
      {exercise && (
        <ExerciseEditor
          token={token}
          initialExercise={exercise}
          onCancel={() => navigate(id ? `/library/exercises/${id}` : '/library')}
          onSaved={(updatedExercise) => navigate(`/library/exercises/${updatedExercise.id}`, { replace: true })}
        />
      )}
    </main>
  );
}
