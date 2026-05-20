import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../../shared/api/client';
import type { Exercise, Group, Notice, TrainingEnvelope, User } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

interface DraftTrainingItem {
  exerciseId: string;
  targetAttempts: string;
}

type AthleteItems = Record<string, DraftTrainingItem[]>;

export function CreateTrainingPage({ token }: { token: string }) {
  const { date } = useParams();
  const navigate = useNavigate();
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupAthletes, setGroupAthletes] = useState<User[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [groupId, setGroupId] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:30');
  const [athleteItems, setAthleteItems] = useState<AthleteItems>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isGroupLoading, setIsGroupLoading] = useState(false);

  const selectedDate = date ?? '';
  const isInvalidDate = !/^\d{4}-\d{2}-\d{2}$/.test(selectedDate);
  const isPastDate = selectedDate < todayKey();

  const assignedCount = useMemo(
    () => Object.values(athleteItems).reduce((total, items) => total + items.length, 0),
    [athleteItems],
  );

  const load = useCallback(async () => {
    const [exercisesResult, groupsResult] = await Promise.allSettled([
      apiFetch<{ ok: true; exercises: Exercise[] }>('/exercises?limit=100', token),
      apiFetch<{ ok: true; groups: Group[] }>('/groups', token),
    ]);

    if (exercisesResult.status === 'fulfilled') setExercises(exercisesResult.value.exercises);
    if (groupsResult.status === 'fulfilled') setGroups(groupsResult.value.groups);

    const failures = [exercisesResult, groupsResult]
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map((result) => (result.reason instanceof Error ? result.reason.message : 'Не удалось загрузить данные'));

    if (failures.length) {
      setNotice({ type: 'error', text: `Не удалось загрузить часть данных: ${failures.join('; ')}` });
    }
  }, [token]);

  const loadGroupAthletes = useCallback(
    async (nextGroupId: string) => {
      if (!nextGroupId) {
        setGroupAthletes([]);
        setAthleteItems({});
        return;
      }

      setIsGroupLoading(true);

      try {
        const data = await apiFetch<{ ok: true; group: Group }>(`/groups/${nextGroupId}`, token);
        const members = data.group.athletes ?? [];
        setGroupAthletes(members);
        setAthleteItems((current) =>
          members.reduce<AthleteItems>((acc, athlete) => {
            acc[athlete.id] = current[athlete.id] ?? [];
            return acc;
          }, {}),
        );
      } catch (caught) {
        setGroupAthletes([]);
        setAthleteItems({});
        setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось загрузить состав группы' });
      } finally {
        setIsGroupLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!groupId && groups.length) {
      setGroupId(groups[0].id);
    }
  }, [groupId, groups]);

  useEffect(() => {
    void loadGroupAthletes(groupId);
  }, [groupId, loadGroupAthletes]);

  if (isInvalidDate || isPastDate) {
    return <Navigate to="/" replace />;
  }

  const makeDefaultItem = (): DraftTrainingItem | null => {
    const firstExercise = exercises[0];
    if (!firstExercise) return null;
    return { exerciseId: firstExercise.id, targetAttempts: '10' };
  };

  const addAthleteItem = (athleteId: string) => {
    const item = makeDefaultItem();
    if (!item) return;
    setAthleteItems((current) => ({
      ...current,
      [athleteId]: [...(current[athleteId] ?? []), item],
    }));
  };

  const updateAthleteItem = (athleteId: string, index: number, patch: Partial<DraftTrainingItem>) => {
    setAthleteItems((current) => ({
      ...current,
      [athleteId]: (current[athleteId] ?? []).map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }));
  };

  const removeAthleteItem = (athleteId: string, index: number) => {
    setAthleteItems((current) => ({
      ...current,
      [athleteId]: (current[athleteId] ?? []).filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const toApiItems = (draftItems: DraftTrainingItem[]) =>
    draftItems.map((item, index) => ({
      exerciseId: Number(item.exerciseId),
      orderIndex: index,
      targetAttempts: Number(item.targetAttempts),
    }));

  const createTraining = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);

    if (!groupId) {
      setNotice({ type: 'error', text: 'Выберите группу.' });
      return;
    }

    if (endTime <= startTime) {
      setNotice({ type: 'error', text: 'Время окончания должно быть позже времени начала.' });
      return;
    }

    const invalidAssignment = groupAthletes
      .flatMap((athlete) =>
        (athleteItems[athlete.id] ?? []).map((item) => ({
          athleteName: athlete.name,
          attempts: Number(item.targetAttempts),
        })),
      )
      .find((item) => !Number.isInteger(item.attempts) || item.attempts < 1);

    if (invalidAssignment) {
      setNotice({
        type: 'error',
        text: `Проверьте количество повторений у спортсмена ${invalidAssignment.athleteName}: должно быть не меньше 1.`,
      });
      return;
    }

    setIsSaving(true);

    const startsAt = new Date(`${selectedDate}T${startTime}:00`).toISOString();
    const endsAt = new Date(`${selectedDate}T${endTime}:00`).toISOString();
    const payload = {
      groupId: Number(groupId),
      startsAt,
      endsAt,
      athleteTrainings: groupAthletes.map((athlete) => ({
        athleteId: Number(athlete.id),
        items: toApiItems(athleteItems[athlete.id] ?? []),
      })),
    };

    try {
      await apiFetch<{ ok: true; training: TrainingEnvelope }>('/trainings', token, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      navigate('/', { replace: true });
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось создать тренировку' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="page">
      <PageTitle title="Создать тренировку" subtitle={`${formatFullDate(selectedDate)}. Укажите время и назначения.`} />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <section className="training-create-layout">
        <form className="panel training-form" onSubmit={createTraining}>
          <div className="training-form-head">
            <div>
              <h2>Групповая тренировка</h2>
              <small>
                {formatFullDate(selectedDate)}, {startTime} - {endTime}
              </small>
            </div>
            <span className="pill">{assignedCount} назначений</span>
          </div>

          <div className="form-row">
            <label>
              Группа
              <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Дата
              <input value={formatFullDate(selectedDate)} readOnly />
            </label>
          </div>

          <div className="form-row">
            <label>
              Начало
              <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
            </label>
            <label>
              Окончание
              <input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
            </label>
          </div>

          <GroupAssignments
            athletes={groupAthletes}
            exercises={exercises}
            athleteItems={athleteItems}
            isLoading={isGroupLoading}
            onAddItem={addAthleteItem}
            onUpdateItem={updateAthleteItem}
            onRemoveItem={removeAthleteItem}
          />

          <div className="form-actions">
            <button className="ghost-button" type="button" onClick={() => navigate('/')}>
              Отмена
            </button>
            <button className="primary-button" disabled={isSaving || !groups.length}>
              {isSaving ? 'Создаем...' : 'Создать тренировку'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

function GroupAssignments({
  athletes,
  exercises,
  athleteItems,
  isLoading,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
}: {
  athletes: User[];
  exercises: Exercise[];
  athleteItems: AthleteItems;
  isLoading: boolean;
  onAddItem: (athleteId: string) => void;
  onUpdateItem: (athleteId: string, index: number, patch: Partial<DraftTrainingItem>) => void;
  onRemoveItem: (athleteId: string, index: number) => void;
}) {
  return (
    <div className="group-assignments">
      <div className="panel-head">
        <h3>Назначения по спортсменам</h3>
        {isLoading && <span className="pill">Загрузка состава...</span>}
      </div>

      {!athletes.length && !isLoading && <EmptyState text="В выбранной группе пока нет спортсменов." />}

      {athletes.map((athlete) => (
        <article className="athlete-assignment-card" key={athlete.id}>
          <div className="panel-head">
            <div>
              <h3>{athlete.name}</h3>
              <small>{athlete.email}</small>
            </div>
            <button className="ghost-button compact" type="button" onClick={() => onAddItem(athlete.id)} disabled={!exercises.length}>
              Добавить
            </button>
          </div>

          <TrainingItemsEditor
            exercises={exercises}
            items={athleteItems[athlete.id] ?? []}
            onUpdate={(index, patch) => onUpdateItem(athlete.id, index, patch)}
            onRemove={(index) => onRemoveItem(athlete.id, index)}
            emptyText="Упражнения этому спортсмену не назначены."
          />
        </article>
      ))}
    </div>
  );
}

function TrainingItemsEditor({
  exercises,
  items,
  onUpdate,
  onRemove,
  emptyText,
}: {
  exercises: Exercise[];
  items: DraftTrainingItem[];
  onUpdate: (index: number, patch: Partial<DraftTrainingItem>) => void;
  onRemove: (index: number) => void;
  emptyText: string;
}) {
  return (
    <div className="item-list">
      {items.length > 0 && (
        <div className="training-item-editor training-item-editor-head" aria-hidden="true">
          <span>№</span>
          <strong>Упражнение</strong>
          <strong>Повторения</strong>
          <strong />
        </div>
      )}
      {items.map((item, index) => (
        <div className="training-item-editor" key={`${item.exerciseId}-${index}`}>
          <span>{index + 1}</span>
          <select value={item.exerciseId} onChange={(event) => onUpdate(index, { exerciseId: event.target.value })}>
            {exercises.map((exercise) => (
              <option key={exercise.id} value={exercise.id}>
                {exercise.title}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={item.targetAttempts}
            onChange={(event) => onUpdate(index, { targetAttempts: event.target.value })}
          />
          <button className="icon-button danger" type="button" onClick={() => onRemove(index)} aria-label="Удалить упражнение">
            ×
          </button>
        </div>
      ))}
      {!items.length && <EmptyState text={emptyText} />}
    </div>
  );
}

function todayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatFullDate(dateKey: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${dateKey}T00:00:00`));
}
