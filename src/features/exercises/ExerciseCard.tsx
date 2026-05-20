import type { Exercise } from '../../shared/types/domain';
import { ExercisePreview } from './ExercisePreview';

export function ExerciseCard({ exercise }: { exercise: Exercise }) {
  const ballsCount = exercise.position?.balls?.length ?? 0;
  const linesCount = exercise.position?.lines?.length ?? 0;

  return (
    <article className="exercise-card">
      <ExercisePreview exercise={exercise} />
      <div>
        <div className="exercise-card-head">
          <h3>{exercise.title}</h3>
          <span className="pill">{ballsCount} шар.</span>
        </div>
        <p>{exercise.description || 'Без описания'}</p>
        <div className="inline-pill-list">
          <span className="pill">{linesCount} лин.</span>
          {exercise.position?.power && <span className="pill">сила {exercise.position.power}</span>}
        </div>
      </div>
    </article>
  );
}
