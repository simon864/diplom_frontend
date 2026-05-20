import type { Exercise } from '../../shared/types/domain';

export function ExerciseMini({ exercise }: { exercise: Exercise }) {
  return (
    <div className="list-row">
      <div>
        <strong>{exercise.title}</strong>
        <small>{exercise.description || 'Без описания'}</small>
      </div>
      <span className="pill">{exercise.position?.balls?.length ?? 0} шар.</span>
    </div>
  );
}
