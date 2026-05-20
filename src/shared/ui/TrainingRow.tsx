import { statusLabels } from '../constants/training';
import type { AthleteTraining, GroupTraining } from '../types/domain';
import { formatDate } from '../utils/date';

export function TrainingRow({ training }: { training: GroupTraining | AthleteTraining }) {
  const isAthleteTraining = 'athleteId' in training;
  const title = isAthleteTraining ? training.athlete?.name || `Спортсмен #${training.athleteId}` : `Группа #${training.groupId}`;

  return (
    <div className="list-row">
      <div>
        <strong>{title}</strong>
        <small>
          {formatDate(training.startsAt)} - {formatDate(training.endsAt)}
        </small>
      </div>
      <span className={`pill status-${training.status}`}>{statusLabels[training.status] ?? training.status}</span>
    </div>
  );
}
