import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../../shared/api/client';
import { statusLabels } from '../../shared/constants/training';
import type { AthleteTraining, GroupTraining, Notice, TrainingItem, TrainingStatus } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

type TrainingDetails =
  | { type: 'group'; training: GroupTraining }
  | { type: 'athlete'; training: AthleteTraining };

const trainingStatusTransitions: Record<TrainingStatus, TrainingStatus[]> = {
  scheduled: ['in_progress', 'cancelled', 'missed'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  missed: [],
};

const finalStatuses: TrainingStatus[] = ['completed', 'cancelled', 'missed'];

export function TrainingDetailsPage({ token }: { token: string }) {
  const { type, id } = useParams();
  const navigate = useNavigate();
  const [details, setDetails] = useState<TrainingDetails | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingStatus, setPendingStatus] = useState<TrainingStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStatusSaving, setIsStatusSaving] = useState(false);

  const loadDetails = useCallback(async () => {
    if ((type !== 'group' && type !== 'athlete') || !id) {
      return;
    }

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
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось открыть тренировку' });
    } finally {
      setIsLoading(false);
    }
  }, [token, type, id]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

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
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось обновить статус тренировки' });
    } finally {
      setIsStatusSaving(false);
    }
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
      <PageTitle title="Информация о тренировке" subtitle="Назначенные упражнения, план попыток, факт выполнения и статусы." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <div className="panel-head">
        <button className="ghost-button compact" type="button" onClick={() => navigate('/')}>
          Назад в календарь
        </button>
        {isLoading && <span className="pill">Загрузка...</span>}
      </div>

      <section className="panel training-details-panel">
        {details ? (
          <TrainingDetailsView details={details} isStatusSaving={isStatusSaving} onStatusChange={handleStatusChange} />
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
    </main>
  );
}

function TrainingDetailsView({
  details,
  isStatusSaving,
  onStatusChange,
}: {
  details: TrainingDetails;
  isStatusSaving: boolean;
  onStatusChange: (status: TrainingStatus) => void;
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
        <AthleteItemsBlock athleteName={training.athlete?.name || `Спортсмен #${training.athleteId}`} items={training.items ?? []} />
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
          athleteName={athleteTraining.athlete?.name || `Спортсмен #${athleteTraining.athleteId}`}
          items={athleteTraining.items ?? []}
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

function AthleteItemsBlock({ athleteName, items }: { athleteName: string; items: TrainingItem[] }) {
  return (
    <article className="athlete-details-card">
      <h3>{athleteName}</h3>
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

      {!items.length && <EmptyState text="Упражнения этому спортсмену не назначены." />}
    </article>
  );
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
