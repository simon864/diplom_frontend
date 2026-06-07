import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import type { TrainingComment } from '../types/domain';
import { EmptyState } from './EmptyState';

interface TrainingCommentsProps {
  athleteTrainingId: string;
  token: string;
  mode: 'coach' | 'athlete';
  currentUserId?: string | number;
  canCreate?: boolean;
}

function formatCommentDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function normalizeComment(data: unknown): TrainingComment | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  return (record.comment ?? data) as TrainingComment;
}

export function TrainingComments({ athleteTrainingId, token, mode, currentUserId, canCreate = false }: TrainingCommentsProps) {
  const [comments, setComments] = useState<TrainingComment[]>([]);
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [deletingComment, setDeletingComment] = useState<TrainingComment | null>(null);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const loadComments = useCallback(async () => {
    setIsLoading(true);
    setMessage(null);

    try {
      const data = await apiFetch<{ ok: true; comments: TrainingComment[] }>(`/trainings/athlete/${athleteTrainingId}/comments`, token);
      setComments(data.comments ?? []);
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось загрузить комментарии.' });
    } finally {
      setIsLoading(false);
    }
  }, [athleteTrainingId, token]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const createComment = async () => {
    const nextText = text.trim();
    if (!nextText) {
      setMessage({ type: 'error', text: 'Напишите комментарий перед сохранением.' });
      return;
    }

    if (nextText.length > 4000) {
      setMessage({ type: 'error', text: 'Комментарий не должен быть длиннее 4000 символов.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const data = await apiFetch<{ ok: true; comment: TrainingComment }>(`/trainings/athlete/${athleteTrainingId}/comments`, token, {
        method: 'POST',
        body: JSON.stringify({ text: nextText }),
      });
      const created = normalizeComment(data.comment);
      if (created) setComments((current) => [...current, created]);
      setText('');
      setMessage({ type: 'success', text: 'Комментарий сохранен.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось сохранить комментарий.' });
    } finally {
      setIsSaving(false);
    }
  };

  const startEdit = (comment: TrainingComment) => {
    setEditingId(comment.id);
    setEditingText(comment.text);
    setMessage(null);
  };

  const saveEdit = async (commentId: string | number) => {
    const nextText = editingText.trim();
    if (!nextText) {
      setMessage({ type: 'error', text: 'Комментарий не может быть пустым.' });
      return;
    }

    if (nextText.length > 4000) {
      setMessage({ type: 'error', text: 'Комментарий не должен быть длиннее 4000 символов.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const data = await apiFetch<{ ok: true; comment: TrainingComment }>(`/trainings/athlete/${athleteTrainingId}/comments/${commentId}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ text: nextText }),
      });
      const updated = normalizeComment(data.comment);
      if (updated) {
        setComments((current) => current.map((comment) => (String(comment.id) === String(commentId) ? updated : comment)));
      }
      setEditingId(null);
      setEditingText('');
      setMessage({ type: 'success', text: 'Комментарий обновлен.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось обновить комментарий.' });
    } finally {
      setIsSaving(false);
    }
  };

  const deleteComment = async () => {
    if (!deletingComment) return;
    setIsSaving(true);
    setMessage(null);

    try {
      await apiFetch(`/trainings/athlete/${athleteTrainingId}/comments/${deletingComment.id}`, token, { method: 'DELETE' });
      setComments((current) => current.filter((comment) => String(comment.id) !== String(deletingComment.id)));
      setDeletingComment(null);
      setMessage({ type: 'success', text: 'Комментарий удален.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось удалить комментарий.' });
    } finally {
      setIsSaving(false);
    }
  };

  const canManage = mode === 'coach';
  const hasOwnComment = currentUserId !== undefined && comments.some((comment) => String(comment.authorId) === String(currentUserId));
  const canShowCreateForm = canManage && canCreate && !hasOwnComment;

  return (
    <section className="training-comments-block">
      <div className="training-comments-head">
        <div>
          <h4>Комментарий тренера</h4>
          <small>{comments.length ? `${comments.length} записей` : 'Комментариев пока нет'}</small>
        </div>
        {isLoading && <span className="pill">Загрузка...</span>}
      </div>

      {message && <p className={`inline-message ${message.type}`}>{message.text}</p>}

      <div className="training-comments-list">
        {comments.map((comment) => {
          const isAuthor = currentUserId !== undefined && String(comment.authorId) === String(currentUserId);
          const isEditing = String(editingId) === String(comment.id);

          return (
            <article className="training-comment-card" key={comment.id}>
              <div className="training-comment-meta">
                <strong>{comment.authorName || 'Тренер'}</strong>
                <span>{formatCommentDate(comment.updatedAt || comment.createdAt)}</span>
              </div>

              {isEditing ? (
                <div className="comment-edit-form">
                  <textarea value={editingText} maxLength={4000} onChange={(event) => setEditingText(event.target.value)} />
                  <div className="comment-actions">
                    <button className="ghost-button compact-button" type="button" onClick={() => setEditingId(null)} disabled={isSaving}>
                      Отмена
                    </button>
                    <button className="primary-button compact-button" type="button" onClick={() => void saveEdit(comment.id)} disabled={isSaving}>
                      Сохранить
                    </button>
                  </div>
                </div>
              ) : (
                <p>{comment.text}</p>
              )}

              {canManage && isAuthor && !isEditing && (
                <div className="comment-actions">
                  <button className="ghost-button compact-button" type="button" onClick={() => startEdit(comment)} disabled={isSaving}>
                    Редактировать
                  </button>
                  <button className="danger-button compact-button" type="button" onClick={() => setDeletingComment(comment)} disabled={isSaving}>
                    Удалить
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {!isLoading && comments.length === 0 && mode === 'athlete' && <EmptyState text="Комментарий тренера пока не добавлен." />}

      {canShowCreateForm && (
        <div className="comment-create-form">
          <textarea value={text} maxLength={4000} placeholder="Например: хорошо пошел дальний удар, но нужно доработать контроль скорости битка." onChange={(event) => setText(event.target.value)} />
          <div className="comment-create-footer">
            <small>{text.trim().length}/4000</small>
            <button className="primary-button compact-button" type="button" onClick={() => void createComment()} disabled={isSaving}>
              {isSaving ? 'Сохраняем...' : 'Добавить комментарий'}
            </button>
          </div>
        </div>
      )}

      {deletingComment && (
        <div className="modal-backdrop" role="presentation">
          <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-comment-delete-title">
            <h2 id="confirm-comment-delete-title">Удалить комментарий?</h2>
            <p>Комментарий исчезнет из этой тренировки спортсмена.</p>
            <div className="modal-actions">
              <button className="ghost-button" type="button" onClick={() => setDeletingComment(null)} disabled={isSaving}>
                Отмена
              </button>
              <button className="danger-button" type="button" onClick={() => void deleteComment()} disabled={isSaving}>
                {isSaving ? 'Удаляем...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}