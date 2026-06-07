import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../../shared/api/client';
import { statusLabels } from '../../shared/constants/training';
import type { AthleteTraining, AttendanceStatus, Exercise, GroupTraining, Notice, TrainingItem, TrainingStatus, User } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';
import { TrainingComments } from '../../shared/ui/TrainingComments';

type TrainingDetails =
  | { type: 'group'; training: GroupTraining }
  | { type: 'athlete'; training: AthleteTraining };

interface DraftTrainingItem {
  id?: string;
  originalStatus?: TrainingItem['status'];
  originalExerciseId?: string;
  originalTargetAttempts?: number;
  originalOrderIndex?: number;
  exerciseId: string;
  targetAttempts: string;
}

const trainingStatusTransitions: Record<TrainingStatus, TrainingStatus[]> = {
  scheduled: ['in_progress', 'cancelled', 'missed'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  missed: [],
};

const finalStatuses: TrainingStatus[] = ['completed', 'cancelled', 'missed'];
const editableAssignmentStatuses: TrainingStatus[] = ['scheduled', 'in_progress'];
const attendanceLabels: Record<AttendanceStatus, string> = {
  unknown: 'Не отмечено',
  present: 'Был',
  absent: 'Не пришел',
};

export function TrainingDetailsPage({ token, user }: { token: string; user: User }) {
  const { type, id } = useParams();
  const navigate = useNavigate();
  const [details, setDetails] = useState<TrainingDetails | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingStatus, setPendingStatus] = useState<TrainingStatus | null>(null);
  const [pendingAbsent, setPendingAbsent] = useState<AthleteTraining | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [savingAttendanceId, setSavingAttendanceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStatusSaving, setIsStatusSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadExercises = useCallback(async () => {
    try {
      const data = await apiFetch<{ ok: true; exercises: Exercise[] }>('/exercises?limit=100', token);
      setExercises(data.exercises ?? []);
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось загрузить упражнения.' });
    }
  }, [token]);

  const loadDetails = useCallback(async () => {
    if ((type !== 'group' && type !== 'athlete') || !id) return;

    setIsLoading(true);
    setNotice(null);

    try {
      if (type === 'group') {
        const data = await apiFetch<{ ok: true; groupTraining: GroupTraining }>(`/trainings/group/${id}`, token);
        setDetails({ type: 'group', training: data.groupTraining });
      } else {
        const data = await apiFetch<{ ok: true; athleteTraining: AthleteTraining }>(`/trainings/athlete/${id}`, token);
        setDetails({ type: 'athlete', training: data.athleteTraining });
      }
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось открыть тренировку.' });
    } finally {
      setIsLoading(false);
    }
  }, [token, type, id]);

  useEffect(() => {
    void loadDetails();
    void loadExercises();
  }, [loadDetails, loadExercises]);

  const saveTrainingStatus = async (status: TrainingStatus) => {
    if (!details || status === details.training.status) return;

    setIsStatusSaving(true);
    setNotice(null);

    try {
      if (details.type === 'group') {
        const data = await apiFetch<{ ok: true; groupTraining: GroupTraining }>(`/trainings/group/${details.training.id}/status`, token, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        setDetails({ type: 'group', training: data.groupTraining });
      } else {
        const data = await apiFetch<{ ok: true; athleteTraining: AthleteTraining }>(`/trainings/athlete/${details.training.id}/status`, token, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        setDetails({ type: 'athlete', training: data.athleteTraining });
      }

      setPendingStatus(null);
      setNotice({ type: 'success', text: 'Статус тренировки обновлен.' });
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось обновить статус тренировки.' });
    } finally {
      setIsStatusSaving(false);
    }
  };

  const deleteTraining = async () => {
    if (!details) return;

    setIsDeleting(true);
    setNotice(null);

    try {
      const path = details.type === 'group' ? `/trainings/group/${details.training.id}` : `/trainings/athlete/${details.training.id}`;
      await apiFetch(path, token, { method: 'DELETE' });
      navigate('/', { replace: true });
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось удалить тренировку.' });
    } finally {
      setIsDeleting(false);
      setPendingDelete(false);
    }
  };

  const saveAttendance = async (training: AthleteTraining, attendanceStatus: AttendanceStatus) => {
    setSavingAttendanceId(training.id);
    setNotice(null);

    try {
      await apiFetch<{ ok: true; athleteTraining: AthleteTraining }>(`/trainings/athlete/${training.id}/attendance`, token, {
        method: 'PATCH',
        body: JSON.stringify({ attendanceStatus }),
      });
      setPendingAbsent(null);
      setNotice({ type: 'success', text: 'Посещаемость обновлена.' });
      await loadDetails();
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось обновить посещаемость.' });
    } finally {
      setSavingAttendanceId(null);
    }
  };

  const handleAttendanceChange = (training: AthleteTraining, attendanceStatus: AttendanceStatus) => {
    if ((training.attendanceStatus ?? 'unknown') === attendanceStatus) return;

    if (attendanceStatus === 'absent') {
      setPendingAbsent(training);
      return;
    }

    void saveAttendance(training, attendanceStatus);
  };

  const handleStatusChange = (status: TrainingStatus) => {
    if (!details || status === details.training.status) return;

    if (finalStatuses.includes(status)) {
      setPendingStatus(status);
      return;
    }

    void saveTrainingStatus(status);
  };

  return (
    <main className="page">
      <PageTitle title="Информация о тренировке" subtitle="Посещаемость, назначенные упражнения, план, факт и статусы." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <div className="training-details-topbar">
        <button className="ghost-button compact" type="button" onClick={() => navigate('/')}>
          Назад в календарь
        </button>
        <div className="training-details-topbar-actions">
          {isLoading && <span className="pill">Загрузка...</span>}
          {details && (
            <button className="danger-button compact-button" type="button" onClick={() => setPendingDelete(true)} disabled={isDeleting}>
              Удалить тренировку
            </button>
          )}
        </div>
      </div>

      <section className="panel training-details-panel">
        {details ? (
          <TrainingDetailsView
            details={details}
            exercises={exercises}
            token={token}
            user={user}
            isStatusSaving={isStatusSaving}
            savingAttendanceId={savingAttendanceId}
            onStatusChange={handleStatusChange}
            onAttendanceChange={handleAttendanceChange}
            onAssignmentsSaved={loadDetails}
            onNotice={setNotice}
          />
        ) : (
          <EmptyState text="Загрузка информации о тренировке..." />
        )}
      </section>

      {pendingStatus && (
        <ConfirmStatusModal
          status={pendingStatus}
          isSaving={isStatusSaving}
          onCancel={() => setPendingStatus(null)}
          onConfirm={() => void saveTrainingStatus(pendingStatus)}
        />
      )}

      {pendingAbsent && (
        <ConfirmAttendanceModal
          athleteName={pendingAbsent.athlete?.name || `Спортсмен #${pendingAbsent.athleteId}`}
          isSaving={savingAttendanceId === pendingAbsent.id}
          onCancel={() => setPendingAbsent(null)}
          onConfirm={() => void saveAttendance(pendingAbsent, 'absent')}
        />
      )}

      {pendingDelete && details && (
        <ConfirmDeleteTrainingModal
          isSaving={isDeleting}
          onCancel={() => setPendingDelete(false)}
          onConfirm={() => void deleteTraining()}
        />
      )}
    </main>
  );
}

function TrainingDetailsView({
  details,
  exercises,
  token,
  user,
  isStatusSaving,
  savingAttendanceId,
  onStatusChange,
  onAttendanceChange,
  onAssignmentsSaved,
  onNotice,
}: {
  details: TrainingDetails;
  exercises: Exercise[];
  token: string;
  user: User;
  isStatusSaving: boolean;
  savingAttendanceId: string | null;
  onStatusChange: (status: TrainingStatus) => void;
  onAttendanceChange: (training: AthleteTraining, status: AttendanceStatus) => void;
  onAssignmentsSaved: () => Promise<void>;
  onNotice: (notice: Notice | null) => void;
}) {
  if (details.type === 'athlete') {
    const training = details.training;
    return (
      <div className="details-stack">
        <TrainingDetailsHeader
          title={training.athlete?.name || `Спортсмен #${training.athleteId}`}
          type="Индивидуальная"
          startsAt={training.startsAt}
          endsAt={training.endsAt}
          status={training.status}
          isStatusSaving={isStatusSaving}
          onStatusChange={onStatusChange}
        />
        <AthleteItemsBlock
          training={training}
          effectiveStatus={training.status}
          exercises={exercises}
          savingAttendanceId={savingAttendanceId}
          token={token}
          user={user}
          onAttendanceChange={onAttendanceChange}
          onAssignmentsSaved={onAssignmentsSaved}
          onNotice={onNotice}
        />
      </div>
    );
  }

  const training = details.training;

  return (
    <div className="details-stack">
      <TrainingDetailsHeader
        title={`Группа #${training.groupId}`}
        type="Групповая"
        startsAt={training.startsAt}
        endsAt={training.endsAt}
        status={training.status}
        isStatusSaving={isStatusSaving}
        onStatusChange={onStatusChange}
      />

      {(training.athleteTrainings ?? []).map((athleteTraining) => (
        <AthleteItemsBlock
          key={athleteTraining.id}
          training={athleteTraining}
          effectiveStatus={training.status}
          exercises={exercises}
          savingAttendanceId={savingAttendanceId}
          token={token}
          user={user}
          onAttendanceChange={onAttendanceChange}
          onAssignmentsSaved={onAssignmentsSaved}
          onNotice={onNotice}
        />
      ))}

      {!training.athleteTrainings?.length && <EmptyState text="В тренировке пока нет назначений спортсменам." />}
    </div>
  );
}

function TrainingDetailsHeader({
  title,
  type,
  startsAt,
  endsAt,
  status,
  isStatusSaving,
  onStatusChange,
}: {
  title: string;
  type: string;
  startsAt: string;
  endsAt: string;
  status: TrainingStatus;
  isStatusSaving: boolean;
  onStatusChange: (status: TrainingStatus) => void;
}) {
  const availableStatuses = [status, ...trainingStatusTransitions[status]];

  return (
    <div className="training-details-header">
      <div>
        <strong>{title}</strong>
        <small>{type} тренировка</small>
        <small>{formatTimeRange(startsAt, endsAt)}</small>
      </div>
      <label className="status-control">
        <span>Статус</span>
        <div className="status-select-wrap">
          <select value={status} disabled={isStatusSaving || availableStatuses.length < 2} onChange={(event) => onStatusChange(event.target.value as TrainingStatus)}>
            {availableStatuses.map((option) => (
              <option key={option} value={option}>
                {statusLabels[option] ?? option}
              </option>
            ))}
          </select>
        </div>
      </label>
    </div>
  );
}

function AthleteItemsBlock({
  training,
  effectiveStatus,
  exercises,
  savingAttendanceId,
  token,
  user,
  onAttendanceChange,
  onAssignmentsSaved,
  onNotice,
}: {
  training: AthleteTraining;
  effectiveStatus: TrainingStatus;
  exercises: Exercise[];
  savingAttendanceId: string | null;
  token: string;
  user: User;
  onAttendanceChange: (training: AthleteTraining, status: AttendanceStatus) => void;
  onAssignmentsSaved: () => Promise<void>;
  onNotice: (notice: Notice | null) => void;
}) {
  const attendanceStatus = training.attendanceStatus ?? 'unknown';
  const items = useMemo(() => (attendanceStatus === 'absent' ? [] : [...(training.items ?? [])].sort((first, second) => first.orderIndex - second.orderIndex)), [attendanceStatus, training.items]);
  const athleteName = training.athlete?.name || `Спортсмен #${training.athleteId}`;
  const isSavingAttendance = savingAttendanceId === training.id;
  const isFinalTraining = finalStatuses.includes(effectiveStatus);
  const canEditAssignments = editableAssignmentStatuses.includes(effectiveStatus) && attendanceStatus !== 'absent';
  const canComment = effectiveStatus === 'completed';
  const [isEditing, setIsEditing] = useState(false);
  const [draftItems, setDraftItems] = useState<DraftTrainingItem[]>(() => toDraftItems(items));
  const [removedItems, setRemovedItems] = useState<TrainingItem[]>([]);
  const [isSavingAssignments, setIsSavingAssignments] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setDraftItems(toDraftItems(items));
      setRemovedItems([]);
    }
  }, [isEditing, items]);

  const availableExercises = useMemo(() => mergeExercises(exercises, items), [exercises, items]);

  const addItem = () => {
    const firstExercise = availableExercises[0];
    if (!firstExercise) return;
    setDraftItems((current) => [...current, { exerciseId: firstExercise.id, targetAttempts: '10' }]);
  };

  const updateItem = (index: number, patch: Partial<DraftTrainingItem>) => {
    setDraftItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  };

  const removeItem = (index: number) => {
    const item = draftItems[index];
    if (!item) return;

    if (item.id && item.originalStatus !== 'not_started') return;

    const original = items.find((trainingItem) => trainingItem.id && String(trainingItem.id) === String(item.id));
    if (original) {
      setRemovedItems((current) => [...current, original]);
    }
    setDraftItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const saveAssignments = async () => {
    const invalidItem = draftItems.find((item) => {
      const attempts = Number(item.targetAttempts);
      return !Number.isInteger(attempts) || attempts < 1;
    });

    if (invalidItem) {
      onNotice({ type: 'error', text: `Проверьте количество повторений у спортсмена ${athleteName}: должно быть не меньше 1.` });
      return;
    }

    setIsSavingAssignments(true);
    onNotice(null);

    try {
      await Promise.all(
        removedItems.map((item) => apiFetch(`/trainings/athlete/${training.id}/items/${item.id}`, token, { method: 'DELETE' })),
      );

      const changedExistingItems = draftItems.filter((item, index) => item.id && isDraftItemChanged(item, index));
      const newItems = draftItems.filter((item) => !item.id);

      await Promise.all(
        changedExistingItems.map((item) =>
          apiFetch(`/trainings/athlete/${training.id}/items/${item.id}`, token, {
            method: 'PATCH',
            body: JSON.stringify({
              exerciseId: Number(item.exerciseId),
              orderIndex: draftItems.findIndex((draftItem) => draftItem === item),
              targetAttempts: Number(item.targetAttempts),
            }),
          }),
        ),
      );

      await Promise.all(
        newItems.map((item) =>
          apiFetch(`/trainings/athlete/${training.id}/items`, token, {
            method: 'POST',
            body: JSON.stringify({
              exerciseId: Number(item.exerciseId),
              orderIndex: draftItems.findIndex((draftItem) => draftItem === item),
              targetAttempts: Number(item.targetAttempts),
            }),
          }),
        ),
      );

      setIsEditing(false);
      setRemovedItems([]);
      onNotice({ type: 'success', text: 'Назначения обновлены.' });
      await onAssignmentsSaved();
    } catch (caught) {
      onNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось сохранить назначения.' });
    } finally {
      setIsSavingAssignments(false);
    }
  };

  const cancelEditing = () => {
    setDraftItems(toDraftItems(items));
    setRemovedItems([]);
    setIsEditing(false);
  };

  return (
    <article className={`athlete-details-card attendance-card attendance-${attendanceStatus}`}>
      <div className="athlete-details-head">
        <div>
          <h3>{athleteName}</h3>
          <span className={`attendance-pill attendance-${attendanceStatus}`}>{attendanceLabels[attendanceStatus]}</span>
        </div>
        <div className="attendance-actions">
          {canEditAssignments && !isEditing && (
            <button className="assignment-edit-button compact-button" type="button" onClick={() => setIsEditing(true)} disabled={!availableExercises.length}>
              Редактировать назначения
            </button>
          )}
          <button className={`attendance-action-button present ${attendanceStatus === 'present' ? 'active' : ''}`} type="button" onClick={() => onAttendanceChange(training, 'present')} disabled={isSavingAttendance || isFinalTraining}>
            Был
          </button>
          <button className={`attendance-action-button absent ${attendanceStatus === 'absent' ? 'active' : ''}`} type="button" onClick={() => onAttendanceChange(training, 'absent')} disabled={isSavingAttendance || isFinalTraining}>
            Не пришел
          </button>
        </div>
      </div>

      {attendanceStatus === 'absent' && <EmptyState text="Спортсмен отмечен отсутствующим. Упражнения скрыты и не участвуют в результативности." />}

      {attendanceStatus !== 'absent' && !isEditing && (
        <AssignmentsTable items={items} />
      )}

      {attendanceStatus !== 'absent' && isEditing && (
        <div className="details-assignment-editor">
          <div className="panel-head">
            <h3>Назначения</h3>
            <button className="ghost-button compact-button" type="button" onClick={addItem} disabled={!availableExercises.length || isSavingAssignments}>
              Добавить упражнение
            </button>
          </div>
          <TrainingItemsEditor
            exercises={availableExercises}
            items={draftItems}
            onUpdate={updateItem}
            onRemove={removeItem}
            isSaving={isSavingAssignments}
          />
          <div className="form-actions assignment-edit-actions">
            <button className="ghost-button" type="button" onClick={cancelEditing} disabled={isSavingAssignments}>
              Отмена
            </button>
            <button className="primary-button" type="button" onClick={() => void saveAssignments()} disabled={isSavingAssignments}>
              {isSavingAssignments ? 'Сохраняем...' : 'Сохранить назначения'}
            </button>
          </div>
        </div>
      )}

      {attendanceStatus !== 'absent' && !isEditing && !items.length && <EmptyState text="Упражнения этому спортсмену не назначены." />}
      {canComment && <TrainingComments athleteTrainingId={training.id} token={token} mode="coach" currentUserId={user.id} canCreate />}
    </article>
  );
}

function AssignmentsTable({ items }: { items: TrainingItem[] }) {
  if (!items.length) return null;

  return (
    <div className="details-table">
      <div className="details-table-head">
        <span>Упражнение</span>
        <span>План</span>
        <span>Факт</span>
        <span>Статус</span>
      </div>

      {items.map((item) => (
        <div className="details-table-row" key={item.id ?? `${item.exerciseId}-${item.orderIndex}`}>
          <span>{item.exercise?.title || `Упражнение #${item.exerciseId}`}</span>
          <span>{item.targetAttempts ?? 0} попыток</span>
          <span>{item.status === 'completed' ? `${item.resultSuccesses ?? 0} / ${item.resultAttempts ?? item.targetAttempts ?? 0}` : '-'}</span>
          <span className={`item-status-pill item-status-${item.status ?? 'not_started'}`}>{itemStatusLabel(item.status)}</span>
        </div>
      ))}
    </div>
  );
}

function TrainingItemsEditor({
  exercises,
  items,
  isSaving,
  onUpdate,
  onRemove,
}: {
  exercises: Exercise[];
  items: DraftTrainingItem[];
  isSaving: boolean;
  onUpdate: (index: number, patch: Partial<DraftTrainingItem>) => void;
  onRemove: (index: number) => void;
}) {
  if (!items.length) {
    return <EmptyState text="Упражнения этому спортсмену не назначены." />;
  }

  return (
    <div className="item-list details-assignment-list">
      <div className="training-item-editor training-item-editor-head" aria-hidden="true">
        <span>№</span>
        <strong>Упражнение</strong>
        <strong>Повторения</strong>
        <strong />
      </div>
      {items.map((item, index) => {
        const canRemove = !item.id || item.originalStatus === 'not_started';
        return (
          <div className="training-item-editor" key={`${item.id ?? 'new'}-${index}`}>
            <span>{index + 1}</span>
            <select value={item.exerciseId} onChange={(event) => onUpdate(index, { exerciseId: event.target.value })} disabled={isSaving}>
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
              disabled={isSaving}
            />
            <button className="icon-button danger" type="button" onClick={() => onRemove(index)} aria-label="Удалить упражнение" disabled={!canRemove || isSaving}>
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ConfirmStatusModal({
  status,
  isSaving,
  onCancel,
  onConfirm,
}: {
  status: TrainingStatus;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-status-title">
        <h2 id="confirm-status-title">Подтвердите изменение статуса</h2>
        <p>
          Статус будет изменен на «{statusLabels[status]}». После этого вернуть тренировку в работу уже нельзя.
        </p>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={isSaving}>
            Отмена
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Сохраняем...' : 'Подтвердить'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmAttendanceModal({
  athleteName,
  isSaving,
  onCancel,
  onConfirm,
}: {
  athleteName: string;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-attendance-title">
        <h2 id="confirm-attendance-title">Спортсмен не пришел?</h2>
        <p>
          Для «{athleteName}» активные упражнения будут скрыты из этой тренировки и не попадут в результативность.
        </p>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={isSaving}>
            Отмена
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Сохраняем...' : 'Не пришел'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDeleteTrainingModal({
  isSaving,
  onCancel,
  onConfirm,
}: {
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-training-title">
        <h2 id="confirm-delete-training-title">Удалить тренировку?</h2>
        <p>Тренировка и связанные с ней назначения будут удалены.</p>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={isSaving}>
            Отмена
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Удаляем...' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>
  );
}

function toDraftItems(items: TrainingItem[]): DraftTrainingItem[] {
  return items.map((item) => ({
    id: item.id,
    originalStatus: item.status ?? 'not_started',
    originalExerciseId: String(item.exerciseId),
    originalTargetAttempts: item.targetAttempts ?? 1,
    originalOrderIndex: item.orderIndex,
    exerciseId: String(item.exerciseId),
    targetAttempts: String(item.targetAttempts ?? 1),
  }));
}

function isDraftItemChanged(item: DraftTrainingItem, index: number) {
  return item.originalExerciseId !== String(item.exerciseId) || item.originalTargetAttempts !== Number(item.targetAttempts) || item.originalOrderIndex !== index;
}

function mergeExercises(exercises: Exercise[], items: TrainingItem[]) {
  const map = new Map<string, Exercise>();
  exercises.forEach((exercise) => map.set(String(exercise.id), exercise));
  items.forEach((item) => {
    if (item.exercise && !map.has(String(item.exercise.id))) {
      map.set(String(item.exercise.id), item.exercise);
    }
  });
  return [...map.values()];
}

function formatTimeRange(startsAt: string, endsAt: string) {
  const formatter = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return `${formatter.format(new Date(startsAt))} - ${formatter.format(new Date(endsAt))}`;
}

function itemStatusLabel(status?: TrainingItem['status']) {
  const labels: Record<NonNullable<TrainingItem['status']>, string> = {
    not_started: 'Не начато',
    in_progress: 'В процессе',
    completed: 'Выполнено',
    skipped: 'Пропущено',
  };

  return status ? labels[status] : 'Не начато';
}