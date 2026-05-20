import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../../shared/api/client';
import type { Group, Notice, User } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

interface GroupEditForm {
  name: string;
  description: string;
}

export function GroupDetailPage({ token }: { token: string }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [group, setGroup] = useState<Group | null>(null);
  const [athletes, setAthletes] = useState<User[]>([]);
  const [form, setForm] = useState<GroupEditForm>({ name: '', description: '' });
  const [athleteId, setAthleteId] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingRemoveAthlete, setPendingRemoveAthlete] = useState<User | null>(null);
  const [isDeleteGroupModalOpen, setIsDeleteGroupModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isRemovingAthlete, setIsRemovingAthlete] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);

  const groupAthleteIds = useMemo(() => new Set((group?.athletes ?? []).map((athlete) => athlete.id)), [group]);
  const availableAthletes = useMemo(() => athletes.filter((athlete) => !groupAthleteIds.has(athlete.id)), [athletes, groupAthleteIds]);

  const reloadGroup = useCallback(async () => {
    if (!id) return;
    const groupData = await apiFetch<{ ok: true; group: Group }>(`/groups/${id}`, token);
    setGroup(groupData.group);
  }, [id, token]);

  const load = useCallback(async () => {
    if (!id) return;

    setIsLoading(true);
    setNotice(null);

    try {
      const [groupData, athletesData] = await Promise.all([
        apiFetch<{ ok: true; group: Group }>(`/groups/${id}`, token),
        apiFetch<{ ok: true; users: User[] }>('/users?role=athlete', token),
      ]);
      setGroup(groupData.group);
      setForm({ name: groupData.group.name, description: groupData.group.description ?? '' });
      setAthletes(athletesData.users);
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось загрузить группу' });
    } finally {
      setIsLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setAthleteId(availableAthletes[0]?.id ?? '');
  }, [availableAthletes]);

  const saveGroup = async (event: FormEvent) => {
    event.preventDefault();
    if (!id) return;

    setNotice(null);

    if (!form.name.trim()) {
      setNotice({ type: 'error', text: 'Введите название группы.' });
      return;
    }

    setIsSaving(true);

    try {
      const data = await apiFetch<{ ok: true; group: Group }>(`/groups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim() || null,
        }),
      });
      setGroup(data.group);
      setForm({ name: data.group.name, description: data.group.description ?? '' });
      setNotice({ type: 'success', text: 'Группа обновлена.' });
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось сохранить группу' });
    } finally {
      setIsSaving(false);
    }
  };

  const addAthlete = async () => {
    if (!id || !athleteId) return;

    setIsAssigning(true);
    setNotice(null);

    try {
      await apiFetch<{ ok: true }>(`/groups/${id}/athletes`, token, {
        method: 'POST',
        body: JSON.stringify({ athleteId: Number(athleteId) }),
      });
      setNotice({ type: 'success', text: 'Спортсмен добавлен в группу.' });
      await reloadGroup();
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось добавить спортсмена в группу' });
    } finally {
      setIsAssigning(false);
    }
  };

  const removeAthlete = async () => {
    if (!id || !pendingRemoveAthlete) return;

    setIsRemovingAthlete(true);
    setNotice(null);

    try {
      await apiFetch<{ ok: true }>(`/groups/${id}/athletes/${pendingRemoveAthlete.id}`, token, {
        method: 'DELETE',
      });
      setNotice({ type: 'success', text: `Спортсмен ${pendingRemoveAthlete.name} удален из группы.` });
      setPendingRemoveAthlete(null);
      await reloadGroup();
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось удалить спортсмена из группы' });
      setPendingRemoveAthlete(null);
    } finally {
      setIsRemovingAthlete(false);
    }
  };

  const deleteGroup = async () => {
    if (!id) return;

    setIsDeletingGroup(true);
    setNotice(null);

    try {
      await apiFetch<{ ok: true; group: Group }>(`/groups/${id}`, token, {
        method: 'DELETE',
      });
      navigate('/groups', { replace: true });
    } catch (caught) {
      setNotice({ type: 'error', text: caught instanceof Error ? caught.message : 'Не удалось удалить группу' });
      setIsDeleteGroupModalOpen(false);
    } finally {
      setIsDeletingGroup(false);
    }
  };

  return (
    <main className="page">
      <PageTitle title={group?.name ?? 'Группа'} subtitle="Редактирование группы и управление участниками." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <div className="panel-head">
        <button className="ghost-button compact" type="button" onClick={() => navigate('/groups')}>
          Назад к группам
        </button>
        {isLoading && <span className="pill">Загрузка...</span>}
      </div>

      <section className="content-grid group-detail-grid">
        <form className="panel training-form group-detail-card" onSubmit={saveGroup}>
          <h2>Данные группы</h2>
          <label>
            Название
            <input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <label>
            Описание
            <textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} rows={5} />
          </label>
          <button className="primary-button" disabled={isSaving || !group}>
            {isSaving ? 'Сохраняем...' : 'Сохранить изменения'}
          </button>

          <div className="tool-section">
            <h3>Добавить спортсмена</h3>
            <label>
              Спортсмен
              <select value={athleteId} onChange={(event) => setAthleteId(event.target.value)} disabled={!availableAthletes.length}>
                {availableAthletes.map((athlete) => (
                  <option key={athlete.id} value={athlete.id}>
                    {athlete.name} - {athlete.email}
                  </option>
                ))}
                {!availableAthletes.length && <option value="">Нет доступных спортсменов</option>}
              </select>
            </label>
            <button className="primary-button" type="button" onClick={addAthlete} disabled={isAssigning || !athleteId}>
              {isAssigning ? 'Добавляем...' : 'Добавить в группу'}
            </button>
          </div>
        </form>

        <section className="panel athletes-list-panel group-detail-card group-members-panel">
          <div className="panel-head athletes-list-head">
            <div>
              <h2>Участники группы</h2>
              <small>{group?.athletes?.length ?? 0} спортсменов</small>
            </div>
          </div>

          <div className="stack-list athletes-scroll-list group-members-scroll">
            {(group?.athletes ?? []).map((athlete) => (
              <div className="list-row athlete-list-row" key={athlete.id}>
                <div>
                  <strong>{athlete.name}</strong>
                  <small>{athlete.email}</small>
                </div>
                <div className="group-actions">
                  <button className="ghost-button compact-button" type="button" onClick={() => navigate(`/athletes/${athlete.id}`)}>
                    Открыть
                  </button>
                  <button className="danger-button compact-button" type="button" onClick={() => setPendingRemoveAthlete(athlete)}>
                    Удалить из группы
                  </button>
                </div>
              </div>
            ))}
            {!group?.athletes?.length && <EmptyState text="В группе пока нет спортсменов." />}
          </div>
        </section>
      </section>

      <section className="panel danger-zone">
        <div>
          <h2>Удаление группы</h2>
          <p>Группа будет удалена из списка тренера. Участники останутся зарегистрированными спортсменами.</p>
        </div>
        <button className="danger-button" type="button" onClick={() => setIsDeleteGroupModalOpen(true)} disabled={!group}>
          Удалить группу
        </button>
      </section>

      {pendingRemoveAthlete && (
        <ConfirmRemoveAthleteModal
          athleteName={pendingRemoveAthlete.name}
          groupName={group?.name ?? 'группы'}
          isSaving={isRemovingAthlete}
          onCancel={() => setPendingRemoveAthlete(null)}
          onConfirm={() => void removeAthlete()}
        />
      )}

      {isDeleteGroupModalOpen && (
        <ConfirmDeleteGroupModal
          groupName={group?.name ?? 'группу'}
          isDeleting={isDeletingGroup}
          onCancel={() => setIsDeleteGroupModalOpen(false)}
          onConfirm={() => void deleteGroup()}
        />
      )}
    </main>
  );
}

function ConfirmRemoveAthleteModal({
  athleteName,
  groupName,
  isSaving,
  onCancel,
  onConfirm,
}: {
  athleteName: string;
  groupName: string;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-remove-athlete-title">
        <h2 id="confirm-remove-athlete-title">Удалить из группы?</h2>
        <p>
          Спортсмен «{athleteName}» будет удален из группы «{groupName}».
        </p>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={isSaving}>
            Отмена
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Удаляем...' : 'Удалить из группы'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmDeleteGroupModal({
  groupName,
  isDeleting,
  onCancel,
  onConfirm,
}: {
  groupName: string;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-group-title">
        <h2 id="confirm-delete-group-title">Удалить группу?</h2>
        <p>
          Группа «{groupName}» будет удалена. Это действие нельзя отменить.
        </p>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={isDeleting}>
            Отмена
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={isDeleting}>
            {isDeleting ? 'Удаляем...' : 'Удалить группу'}
          </button>
        </div>
      </div>
    </div>
  );
}
