import type { FormEvent } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExercisePreview } from '../../features/exercises/ExercisePreview';
import { apiFetch } from '../../shared/api/client';
import type { Exercise, Folder, Notice } from '../../shared/types/domain';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

interface LibraryPageProps {
  token: string;
}

interface FlattenedFolder extends Folder {
  level: number;
}

const ROOT_FOLDER_ID = 'root';
const FOLDER_PARENTS_STORAGE_KEY = 'billiard-library-folder-parents';

function readArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) {
    return data as T[];
  }

  if (data && typeof data === 'object') {
    for (const key of keys) {
      const value = (data as Record<string, unknown>)[key];
      if (Array.isArray(value)) {
        return value as T[];
      }
    }
  }

  return [];
}

function normalizeId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  return String(value);
}

function normalizeFolder(folder: Folder): Folder {
  return {
    ...folder,
    id: String(folder.id),
    name: folder.name ?? folder.title ?? 'Папка',
    title: folder.title ?? folder.name ?? 'Папка',
    parentId: normalizeId(folder.parentId),
  };
}

function normalizeExercise(exercise: Exercise): Exercise {
  return {
    ...exercise,
    id: String(exercise.id),
    folderId: normalizeId(exercise.folderId),
  };
}

function flattenFolders(folders: Folder[], parentId: string | null = null, level = 0): FlattenedFolder[] {
  return folders
    .filter((folder) => folder.parentId === parentId)
    .flatMap((folder) => [{ ...folder, level }, ...flattenFolders(folders, folder.id, level + 1)]);
}

function readEntity<T>(data: unknown, keys: string[]): T | null {
  if (data && typeof data === 'object') {
    for (const key of keys) {
      const value = (data as Record<string, unknown>)[key];
      if (value && typeof value === 'object') {
        return value as T;
      }
    }
  }

  return null;
}

function readFolderParents(): Record<string, string | null> {
  try {
    const rawValue = window.localStorage.getItem(FOLDER_PARENTS_STORAGE_KEY);
    return rawValue ? (JSON.parse(rawValue) as Record<string, string | null>) : {};
  } catch {
    return {};
  }
}

function saveFolderParent(folderId: string, parentId: string | null) {
  const parents = readFolderParents();
  parents[folderId] = parentId;
  window.localStorage.setItem(FOLDER_PARENTS_STORAGE_KEY, JSON.stringify(parents));
}

function isDescendantFolder(folders: Folder[], folderId: string, possibleParentId: string): boolean {
  const parent = folders.find((folder) => folder.id === possibleParentId);

  if (!parent?.parentId) {
    return false;
  }

  if (parent.parentId === folderId) {
    return true;
  }

  return isDescendantFolder(folders, folderId, parent.parentId);
}

export function LibraryPage({ token }: LibraryPageProps) {
  const navigate = useNavigate();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState(ROOT_FOLDER_ID);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [draggedExerciseId, setDraggedExerciseId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const flatFolders = useMemo(() => flattenFolders(folders), [folders]);
  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId) ?? null;
  const childFolders = useMemo(
    () => folders.filter((folder) => folder.parentId === (selectedFolderId === ROOT_FOLDER_ID ? null : selectedFolderId)),
    [folders, selectedFolderId],
  );
  const selectedExercises = useMemo(() => {
    if (selectedFolderId === ROOT_FOLDER_ID) {
      return exercises.filter((exercise) => !exercise.folderId);
    }

    return exercises.filter((exercise) => exercise.folderId === selectedFolderId);
  }, [exercises, selectedFolderId]);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [folderData, exerciseData] = await Promise.all([
        apiFetch<unknown>('/folders', token),
        apiFetch<unknown>('/exercises?limit=100', token),
      ]);

      const localParents = readFolderParents();
      setFolders(
        readArray<Folder>(folderData, ['folders', 'items', 'data']).map((folder) => {
          const normalized = normalizeFolder(folder);
          return {
            ...normalized,
            parentId: normalized.parentId ?? localParents[normalized.id] ?? null,
          };
        }),
      );
      setExercises(readArray<Exercise>(exerciseData, ['exercises', 'items', 'data']).map(normalizeExercise));
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось загрузить библиотеку.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    setRenameValue(selectedFolder?.name ?? '');
  }, [selectedFolder]);

  async function createFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newFolderName.trim();

    if (!name) {
      setNotice({ type: 'error', text: 'Введите название папки.' });
      return;
    }

    setSaving(true);
    try {
      const data = await apiFetch<unknown>('/folders', token, {
        method: 'POST',
        body: JSON.stringify({
          title: name,
        }),
      });
      const createdFolder = readEntity<Folder>(data, ['folder', 'data']);
      if (createdFolder?.id) {
        saveFolderParent(String(createdFolder.id), selectedFolderId === ROOT_FOLDER_ID ? null : selectedFolderId);
      }
      setNewFolderName('');
      setIsCreateFolderOpen(false);
      setNotice({ type: 'success', text: 'Папка создана.' });
      await loadLibrary();
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось создать папку.' });
    } finally {
      setSaving(false);
    }
  }

  async function renameFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedFolder) {
      return;
    }

    const name = renameValue.trim();
    if (!name) {
      setNotice({ type: 'error', text: 'Введите новое название папки.' });
      return;
    }

    setSaving(true);
    try {
      await apiFetch(`/folders/${selectedFolder.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ title: name }),
      });
      setNotice({ type: 'success', text: 'Папка переименована.' });
      await loadLibrary();
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось переименовать папку.' });
    } finally {
      setSaving(false);
    }
  }

  const moveExercise = useCallback(async (exerciseId: string, folderId: string) => {
    setSaving(true);
    try {
      await apiFetch(`/exercises/${exerciseId}`, token, {
        method: 'PUT',
        body: JSON.stringify({
          folderId: folderId === ROOT_FOLDER_ID ? null : Number(folderId),
        }),
      });
      setNotice({ type: 'success', text: 'Упражнение перемещено.' });
      await loadLibrary();
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось переместить упражнение.' });
    } finally {
      setSaving(false);
    }
  }, [loadLibrary, token]);

  const moveFolder = useCallback((folderId: string, parentId: string) => {
    if (folderId === parentId || (parentId !== ROOT_FOLDER_ID && isDescendantFolder(folders, folderId, parentId))) {
      setNotice({ type: 'error', text: 'Нельзя переместить папку внутрь самой себя.' });
      return;
    }

    const nextParentId = parentId === ROOT_FOLDER_ID ? null : parentId;
    saveFolderParent(folderId, nextParentId);
    setFolders((current) =>
      current.map((folder) => (folder.id === folderId ? { ...folder, parentId: nextParentId } : folder)),
    );
    setNotice({ type: 'success', text: 'Папка перемещена.' });
  }, [folders]);

  function dropFolder(targetFolderId: string) {
    if (draggedFolderId) {
      moveFolder(draggedFolderId, targetFolderId);
      setDraggedFolderId(null);
      setDropTargetId(null);
      return;
    }

    if (draggedExerciseId) {
      void moveExercise(draggedExerciseId, targetFolderId);
      setDraggedExerciseId(null);
      setDropTargetId(null);
      return;
    }
  }

  useEffect(() => {
    if (!draggedFolderId && !draggedExerciseId) {
      return;
    }

    const handleDragOver = (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.library-window')) {
        return;
      }

      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }
    };

    const handleDrop = (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.library-window')) {
        return;
      }

      event.preventDefault();

      if (draggedFolderId) {
        moveFolder(draggedFolderId, ROOT_FOLDER_ID);
      }

      if (draggedExerciseId) {
        void moveExercise(draggedExerciseId, ROOT_FOLDER_ID);
      }

      setDraggedFolderId(null);
      setDraggedExerciseId(null);
      setDropTargetId(null);
    };

    document.addEventListener('dragover', handleDragOver);
    document.addEventListener('drop', handleDrop);

    return () => {
      document.removeEventListener('dragover', handleDragOver);
      document.removeEventListener('drop', handleDrop);
    };
  }, [draggedExerciseId, draggedFolderId, moveExercise, moveFolder]);

  const hasDraggedItem = Boolean(draggedFolderId || draggedExerciseId);

  return (
    <main className={`page library-page ${hasDraggedItem ? 'can-drop-desktop' : ''}`}>
      <PageTitle title="Библиотека" subtitle="Сохраненные упражнения и папки." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <div className="library-layout">
        <section className="library-content">
          {selectedFolder && (
            <form className="panel library-rename-panel" onSubmit={renameFolder}>
              <label>
                Название папки
                <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
              </label>
              <label>
                Расположение
                <select
                  value={selectedFolder.parentId ?? ROOT_FOLDER_ID}
                  onChange={(event) => moveFolder(selectedFolder.id, event.target.value)}
                  disabled={saving}
                >
                  <option value={ROOT_FOLDER_ID}>Без родительской папки</option>
                  {flatFolders
                    .filter((folder) => folder.id !== selectedFolder.id && !isDescendantFolder(folders, selectedFolder.id, folder.id))
                    .map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {'— '.repeat(folder.level)}
                        {folder.name}
                      </option>
                    ))}
                </select>
              </label>
              <button className="primary-button" type="submit" disabled={saving}>
                Переименовать
              </button>
            </form>
          )}

          <section
            className="panel library-window"
            onDragOver={(event) => {
              if (draggedFolderId || draggedExerciseId) {
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            <div className="panel-head">
              <div>
                <h2>{selectedFolder?.name ?? 'Без папки'}</h2>
                <small>
                  {loading
                    ? 'Загрузка...'
                    : `${childFolders.length} папок, ${selectedExercises.length} упражнений`}
                </small>
              </div>
              <div className="library-head-actions">
                {selectedFolderId !== ROOT_FOLDER_ID && (
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => setSelectedFolderId(selectedFolder?.parentId ?? ROOT_FOLDER_ID)}
                  >
                    Назад
                  </button>
                )}
                <button className="primary-button" type="button" onClick={() => setIsCreateFolderOpen(true)}>
                  Добавить папку
                </button>
              </div>
            </div>

            {childFolders.length > 0 && (
              <div className="library-folder-grid">
                {childFolders.map((folder) => (
                  <button
                    className={`library-folder-card ${dropTargetId === folder.id ? 'drop-target' : ''}`}
                    key={folder.id}
                    draggable
                    onClick={() => setSelectedFolderId(folder.id)}
                    onDragStart={(event) => {
                      setDraggedFolderId(folder.id);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', folder.id);
                    }}
                    onDragEnd={() => {
                      setDraggedFolderId(null);
                      setDropTargetId(null);
                    }}
                    onDragOver={(event) => {
                      if (
                        (draggedExerciseId || draggedFolderId) &&
                        draggedFolderId !== folder.id &&
                        (!draggedFolderId || !isDescendantFolder(folders, draggedFolderId, folder.id))
                      ) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setDropTargetId(folder.id);
                      }
                    }}
                    onDragLeave={() => setDropTargetId((current) => (current === folder.id ? null : current))}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      dropFolder(folder.id);
                    }}
                  >
                    <span className="folder-illustration" aria-hidden="true" />
                    <span>{folder.name}</span>
                  </button>
                ))}
              </div>
            )}

            {selectedExercises.length ? (
              <div className="library-exercise-grid">
                {selectedExercises.map((exercise) => (
                  <article
                    className="exercise-card library-exercise-card"
                    key={exercise.id}
                    draggable
                    onClick={() => navigate(`/library/exercises/${exercise.id}`)}
                    onDragStart={(event) => {
                      setDraggedExerciseId(exercise.id);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', exercise.id);
                    }}
                    onDragEnd={() => {
                      setDraggedExerciseId(null);
                      setDropTargetId(null);
                    }}
                  >
                    <ExercisePreview exercise={exercise} />
                    <div>
                      <div className="exercise-card-head">
                        <h3>{exercise.title}</h3>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : childFolders.length === 0 ? (
              <div className="empty-state">
                {loading ? 'Загружаем упражнения...' : 'В этой папке пока нет упражнений.'}
              </div>
            ) : null}
          </section>
        </section>
      </div>

      {isCreateFolderOpen && (
        <div className="modal-backdrop">
          <form className="confirm-modal library-create-modal" onSubmit={createFolder}>
            <h2>Новая папка</h2>
            <label>
              Название папки
              <input
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                placeholder="Название"
                autoFocus
              />
            </label>
            <div className="modal-actions">
              <button
                className="ghost-button"
                type="button"
                onClick={() => {
                  setNewFolderName('');
                  setIsCreateFolderOpen(false);
                }}
              >
                Отмена
              </button>
              <button className="primary-button" type="submit" disabled={saving}>
                Создать
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
