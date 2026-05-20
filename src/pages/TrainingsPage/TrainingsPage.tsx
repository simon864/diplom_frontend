import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '../../shared/api/client';
import type { Exercise, Group, Notice, TrainingEnvelope, TrainingType, User } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';
import { TrainingRow } from '../../shared/ui/TrainingRow';
import { toDatetimeLocal } from '../../shared/utils/date';

interface DraftTrainingItem {
  exerciseId: string;
  targetAttempts: number;
}

type AthleteItems = Record<string, DraftTrainingItem[]>;

export function TrainingsPage({ token }: { token: string }) {
  const [trainings, setTrainings] = useState<TrainingEnvelope[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [athletes, setAthletes] = useState<User[]>([]);
  const [groupAthletes, setGroupAthletes] = useState<User[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [type, setType] = useState<TrainingType>('group');
  const [targetId, setTargetId] = useState('');
  const [startsAt, setStartsAt] = useState(toDatetimeLocal(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [endsAt, setEndsAt] = useState(toDatetimeLocal(new Date(Date.now() + 25 * 60 * 60 * 1000)));
  const [items, setItems] = useState<DraftTrainingItem[]>([]);
  const [athleteItems, setAthleteItems] = useState<AthleteItems>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isGroupLoading, setIsGroupLoading] = useState(false);

  const load = useCallback(async () => {
    const [trainingsResult, exercisesResult, groupsResult, athletesResult] = await Promise.allSettled([
      apiFetch<{ ok: true; trainings: TrainingEnvelope[] }>('/trainings?limit=100', token),
      apiFetch<{ ok: true; exercises: Exercise[] }>('/exercises?limit=100', token),
      apiFetch<{ ok: true; groups: Group[] }>('/groups', token),
      apiFetch<{ ok: true; users: User[] }>('/users?role=athlete', token),
    ]);

    if (trainingsResult.status === 'fulfilled') setTrainings(trainingsResult.value.trainings);
    if (exercisesResult.status === 'fulfilled') setExercises(exercisesResult.value.exercises);
    if (groupsResult.status === 'fulfilled') setGroups(groupsResult.value.groups);
    if (athletesResult.status === 'fulfilled') setAthletes(athletesResult.value.users);

    const failures = [trainingsResult, exercisesResult, groupsResult, athletesResult]
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map((result) => (result.reason instanceof Error ? result.reason.message : 'Не удалось загрузить данные'));

    if (failures.length) {
      setNotice({ type: 'error', text: `Не удалось загрузить часть данных: ${failures.join('; ')}` });
    }
  }, [token]);

  const loadGroupAthletes = useCallback(
    async (groupId: string) => {
      if (!groupId || type !== 'group') {
        setGroupAthletes([]);
        setAthleteItems({});
        return;
      }

      setIsGroupLoading(true);

      try {
        const data = await apiFetch<{ ok: true; group: Group }>(`/groups/${groupId}`, token);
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
    [token, type],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setTargetId(type === 'group' ? groups[0]?.id || '' : athletes[0]?.id || '');
    setItems([]);
    setAthleteItems({});
    setGroupAthletes([]);
  }, [type, groups, athletes]);

  useEffect(() => {
    if (type === 'group' && targetId) {
      void loadGroupAthletes(targetId);
    }
  }, [type, targetId, loadGroupAthletes]);

  const makeDefaultItem = (): DraftTrainingItem | null => {
    const firstExercise = exercises[0];
    if (!firstExercise) return null;
    return { exerciseId: firstExercise.id, targetAttempts: 10 };
  };

  const addIndividualItem = () => {
    const item = makeDefaultItem();
    if (!item) return;
    setItems((current) => [...current, item]);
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
      targetAttempts: item.targetAttempts,
    }));

  const createTraining = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);

    if (!targetId) {
      setNotice({ type: 'error', text: 'Выберите группу или спортсмена.' });
      return;
    }

    if (type === 'group') {
      if (!groupAthletes.length) {
        setNotice({ type: 'error', text: 'В выбранной группе нет спортсменов. Добавьте спортсменов в группу перед созданием тренировки.' });
        return;
      }

      const athletesWithoutItems = groupAthletes.filter((athlete) => !(athleteItems[athlete.id]?.length));
      if (athletesWithoutItems.length) {
        setNotice({ type: 'error', text: `Назначьте упражнения всем спортсменам: ${athletesWithoutItems.map((athlete) => athlete.name).join(', ')}.` });
        return;
      }
    }

    setIsSaving(true);

    const payload =
      type === 'group'
        ? {
            groupId: Number(targetId),
            startsAt: new Date(startsAt).toISOString(),
            endsAt: new Date(endsAt).toISOString(),
            athleteTrainings: groupAthletes.map((athlete) => ({
              athleteId: Number(athlete.id),
              items: toApiItems(athleteItems[athlete.id] ?? []),
            })),
          }
        : {
            athleteId: Number(targetId),
            startsAt: new Date(startsAt).toISOString(),
            endsAt: new Date(endsAt).toISOString(),
            items: toApiItems(items),
          };

    try {
      await apiFetch<{ ok: true; training: TrainingEnvelope }>('/trainings', token, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setNotice({ type: 'success', text: 'Тренировка создана.' });
      setItems([]);
      setAthleteItems({});
      await load();
      if (type === 'group') {
        await loadGroupAthletes(targetId);
      }
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось создать тренировку' });
    } finally {
      setIsSaving(false);
    }
  };

  const targets = type === 'group' ? groups : athletes;

  return (
    <main className="page">
      <PageTitle title="Тренировки" subtitle="Планируйте индивидуальные и групповые занятия. Для группы упражнения назначаются каждому спортсмену отдельно." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <section className="content-grid">
        <form className="panel training-form" onSubmit={createTraining}>
          <h2>Новая тренировка</h2>
          <div className="segmented wide">
            <button type="button" className={type === 'group' ? 'active' : ''} onClick={() => setType('group')}>
              Группа
            </button>
            <button type="button" className={type === 'athlete' ? 'active' : ''} onClick={() => setType('athlete')}>
              Спортсмен
            </button>
          </div>

          <label>
            {type === 'group' ? 'Группа' : 'Спортсмен'}
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name}
                </option>
              ))}
            </select>
          </label>

          <div className="form-row">
            <label>
              Начало
              <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
            </label>
            <label>
              Окончание
              <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
            </label>
          </div>

          {type === 'group' ? (
            <GroupAssignments
              athletes={groupAthletes}
              exercises={exercises}
              athleteItems={athleteItems}
              isLoading={isGroupLoading}
              onAddItem={addAthleteItem}
              onUpdateItem={updateAthleteItem}
              onRemoveItem={removeAthleteItem}
            />
          ) : (
            <IndividualAssignments
              exercises={exercises}
              items={items}
              onAddItem={addIndividualItem}
              onChangeItems={setItems}
            />
          )}

          <button className="primary-button" disabled={isSaving}>
            {isSaving ? 'Создаем...' : 'Создать тренировку'}
          </button>
        </form>

        <section className="panel">
          <div className="panel-head">
            <h2>Список тренировок</h2>
            <button className="ghost-button" onClick={() => void load()} type="button">
              Обновить
            </button>
          </div>
          <div className="stack-list">
            {trainings.map((training) => {
              const value = training.type === 'group' ? training.groupTraining : training.athleteTraining;
              return value ? <TrainingRow key={`${training.type}-${value.id}`} training={value} /> : null;
            })}
            {!trainings.length && <EmptyState text="Тренировки пока не созданы." />}
          </div>
        </section>
      </section>
    </main>
  );
}

function IndividualAssignments({
  exercises,
  items,
  onAddItem,
  onChangeItems,
}: {
  exercises: Exercise[];
  items: DraftTrainingItem[];
  onAddItem: () => void;
  onChangeItems: (items: DraftTrainingItem[]) => void;
}) {
  return (
    <>
      <div className="panel-head">
        <h3>Упражнения</h3>
        <button className="ghost-button compact" type="button" onClick={onAddItem} disabled={!exercises.length}>
          Добавить
        </button>
      </div>

      <TrainingItemsEditor
        exercises={exercises}
        items={items}
        onUpdate={(index, patch) => onChangeItems(items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)))}
        onRemove={(index) => onChangeItems(items.filter((_, itemIndex) => itemIndex !== index))}
        emptyText="Можно создать тренировку без упражнений и наполнить позже."
      />
    </>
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

      {!athletes.length && !isLoading && <EmptyState text="В выбранной группе нет спортсменов или состав еще не загружен." />}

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
            emptyText="Упражнения этому спортсмену пока не назначены."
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
            value={item.targetAttempts}
            onChange={(event) => onUpdate(index, { targetAttempts: Number(event.target.value) })}
          />
          <button className="icon-button danger" type="button" onClick={() => onRemove(index)}>
            ×
          </button>
        </div>
      ))}
      {!items.length && <EmptyState text={emptyText} />}
    </div>
  );
}
