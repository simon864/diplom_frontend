import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../shared/api/client';
import type { Notice } from '../../shared/types/domain';
import { EmptyState } from '../../shared/ui/EmptyState';
import { NoticeBanner } from '../../shared/ui/NoticeBanner';
import { PageTitle } from '../../shared/ui/PageTitle';

type AnalyticsTab = 'attendance' | 'performance' | 'progress';
type PeriodMode = 'month' | 'prev' | 'year' | '90' | 'custom';
type Trend = 'growth' | 'decline' | 'stable';

interface FilterOption {
  id: string | number;
  name?: string;
  title?: string;
  email?: string;
}

interface AnalyticsFilters {
  groups: FilterOption[];
  athletes: FilterOption[];
  exercises: FilterOption[];
}

interface AttendanceAnalytics {
  kpi?: {
    presentCount?: number;
    missedCount?: number;
    attendanceRate?: number;
    riskAthletes?: Array<Record<string, unknown>>;
  };
  byDate?: Array<Record<string, unknown>>;
  byTraining?: Array<Record<string, unknown>>;
  byAthlete?: Array<Record<string, unknown>>;
}

interface PerformanceAnalytics {
  kpi?: {
    accuracy?: number;
    assignedItemsCount?: number;
    completedItemsCount?: number;
    totalAttempts?: number;
  };
  accuracyByDate?: Array<Record<string, unknown>>;
  volumeByDate?: Array<Record<string, unknown>>;
  table?: {
    mode?: 'summary' | 'detail';
    rows?: Array<Record<string, unknown>>;
  };
}

interface ProgressAnalytics {
  pairsCount?: number;
  growthCount?: number;
  declineCount?: number;
  stableCount?: number;
  chartSeries?: Array<Record<string, unknown>>;
  rows?: Array<Record<string, unknown>>;
}

const tabLabels: Record<AnalyticsTab, string> = {
  attendance: 'Посещаемость',
  performance: 'Результативность',
  progress: 'Прогресс по упражнениям',
};

const chartColors = {
  blue: '#0f63ce',
  green: '#55c461',
  red: '#df4f63',
  orange: '#f0a319',
  violet: '#7c5cff',
  grid: '#d8e2ef',
  text: '#607089',
};

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getRange(mode: PeriodMode) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (mode === 'prev') {
    return {
      from: toDateInputValue(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      to: toDateInputValue(new Date(today.getFullYear(), today.getMonth(), 0)),
    };
  }

  if (mode === 'year') {
    return {
      from: toDateInputValue(new Date(today.getFullYear(), 0, 1)),
      to: toDateInputValue(new Date(today.getFullYear(), 11, 31)),
    };
  }

  if (mode === '90') {
    const from = new Date(today);
    from.setDate(from.getDate() - 90);
    return { from: toDateInputValue(from), to: toDateInputValue(today) };
  }

  return {
    from: toDateInputValue(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toDateInputValue(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
  };
}

function getOptionLabel(option: FilterOption) {
  return option.name ?? option.title ?? option.email ?? `#${option.id}`;
}

function valueOf(row: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '-';
}

function stringOf(value: unknown) {
  return value === undefined || value === null ? '-' : String(value);
}

function numberOf(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function percent(value: unknown) {
  return `${Math.round(numberOf(value))}%`;
}

function buildQuery(params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const value = query.toString();
  return value ? `?${value}` : '';
}

export function AnalyticsPage({ token }: { token: string }) {
  const defaultRange = useMemo(() => getRange('month'), []);
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('attendance');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);
  const [groupId, setGroupId] = useState('');
  const [athleteId, setAthleteId] = useState('');
  const [exerciseId, setExerciseId] = useState('');
  const [filters, setFilters] = useState<AnalyticsFilters>({ groups: [], athletes: [], exercises: [] });
  const [attendance, setAttendance] = useState<AttendanceAnalytics | null>(null);
  const [performance, setPerformance] = useState<PerformanceAnalytics | null>(null);
  const [progress, setProgress] = useState<ProgressAnalytics | null>(null);
  const [attendanceMode, setAttendanceMode] = useState<'trainings' | 'athletes'>('trainings');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const baseParams = useMemo(
    () => ({ dateFrom, dateTo, groupId: groupId || undefined, athleteId: athleteId || undefined }),
    [athleteId, dateFrom, dateTo, groupId],
  );

  const applyPeriod = (mode: PeriodMode) => {
    setPeriodMode(mode);
    if (mode !== 'custom') {
      const range = getRange(mode);
      setDateFrom(range.from);
      setDateTo(range.to);
    }
  };

  const resetFilters = () => {
    const range = getRange('month');
    setPeriodMode('month');
    setDateFrom(range.from);
    setDateTo(range.to);
    setGroupId('');
    setAthleteId('');
    setExerciseId('');
  };

  const loadFilters = useCallback(async () => {
    try {
      const data = await apiFetch<{ ok: true; filters: AnalyticsFilters }>(`/analytics/filters${buildQuery(baseParams)}`, token);
      setFilters(data.filters);
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось загрузить фильтры аналитики.' });
    }
  }, [baseParams, token]);

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setNotice(null);
    try {
      const attendanceQuery = buildQuery(baseParams);
      const detailQuery = buildQuery({ ...baseParams, exerciseId: exerciseId || undefined });
      const [attendanceData, performanceData, progressData] = await Promise.all([
        apiFetch<{ ok: true; attendance: AttendanceAnalytics }>(`/analytics/attendance${attendanceQuery}`, token),
        apiFetch<{ ok: true; performance: PerformanceAnalytics }>(`/analytics/performance${detailQuery}`, token),
        apiFetch<{ ok: true; progress: ProgressAnalytics }>(`/analytics/progress${detailQuery}`, token),
      ]);
      setAttendance(attendanceData.attendance);
      setPerformance(performanceData.performance);
      setProgress(progressData.progress);
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Не удалось загрузить аналитику.' });
    } finally {
      setIsLoading(false);
    }
  }, [baseParams, exerciseId, token]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleGroupChange = (value: string) => {
    setGroupId(value);
    setAthleteId('');
    setExerciseId('');
  };

  const handleAthleteChange = (value: string) => {
    setAthleteId(value);
    setExerciseId('');
  };

  return (
    <main className="page analytics-page analytics-dashboard">
      <PageTitle title="Аналитика" subtitle="Посещаемость, результативность и прогресс спортсменов." />
      {notice && <NoticeBanner notice={notice} onClose={() => setNotice(null)} />}

      <section className="panel analytics-filter-card">
        <div className="analytics-filter-head">
          <div>
            <h2>Фильтры</h2>
            <small>Выберите период, группу и детализацию для графиков.</small>
          </div>
          <button className="ghost-button compact-button" type="button" onClick={resetFilters}>
            Сбросить фильтры
          </button>
        </div>
        <div className="analytics-filter-grid compact">
          <label>
            Период
            <select value={periodMode} onChange={(event) => applyPeriod(event.target.value as PeriodMode)}>
              <option value="month">Текущий месяц</option>
              <option value="prev">Прошлый месяц</option>
              <option value="year">Текущий год</option>
              <option value="90">Последние 90 дней</option>
              <option value="custom">Произвольный период</option>
            </select>
          </label>
          <label>
            С даты
            <input type="date" value={dateFrom} disabled={periodMode !== 'custom'} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label>
            По дату
            <input type="date" value={dateTo} disabled={periodMode !== 'custom'} onChange={(event) => setDateTo(event.target.value)} />
          </label>
          <label>
            Группа
            <select value={groupId} onChange={(event) => handleGroupChange(event.target.value)}>
              <option value="">Все группы</option>
              {filters.groups.map((group) => (
                <option key={group.id} value={group.id}>{getOptionLabel(group)}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <nav className="analytics-tabs" aria-label="Разделы аналитики">
        {(Object.keys(tabLabels) as AnalyticsTab[]).map((tab) => (
          <button key={tab} className={activeTab === tab ? 'active' : ''} type="button" onClick={() => setActiveTab(tab)}>
            {tabLabels[tab]}
          </button>
        ))}
      </nav>

      {isLoading && <span className="pill analytics-loading-pill">Загрузка...</span>}

      {activeTab === 'attendance' && (
        <AttendanceSection
          attendance={attendance}
          athletes={filters.athletes}
          athleteId={athleteId}
          groupSelected={Boolean(groupId)}
          mode={attendanceMode}
          onModeChange={setAttendanceMode}
          onAthleteChange={handleAthleteChange}
        />
      )}

      {activeTab === 'performance' && (
        <PerformanceSection
          performance={performance}
          athletes={filters.athletes}
          exercises={filters.exercises}
          athleteId={athleteId}
          exerciseId={exerciseId}
          groupSelected={Boolean(groupId)}
          onAthleteChange={handleAthleteChange}
          onExerciseChange={setExerciseId}
        />
      )}

      {activeTab === 'progress' && (
        <ProgressSection
          progress={progress}
          athletes={filters.athletes}
          exercises={filters.exercises}
          athleteId={athleteId}
          exerciseId={exerciseId}
          groupSelected={Boolean(groupId)}
          onAthleteChange={handleAthleteChange}
          onExerciseChange={setExerciseId}
        />
      )}
    </main>
  );
}

function ScopedFilters({
  athletes,
  exercises,
  athleteId,
  exerciseId,
  groupSelected,
  showExercise,
  onAthleteChange,
  onExerciseChange,
}: {
  athletes: FilterOption[];
  exercises?: FilterOption[];
  athleteId: string;
  exerciseId?: string;
  groupSelected: boolean;
  showExercise?: boolean;
  onAthleteChange: (value: string) => void;
  onExerciseChange?: (value: string) => void;
}) {
  return (
    <section className={`panel analytics-filter-card ${showExercise ? 'two' : 'one'}`}>
      <label>
        Спортсмен
        <select value={athleteId} disabled={!groupSelected} onChange={(event) => onAthleteChange(event.target.value)}>
          <option value="">{groupSelected ? 'Все спортсмены' : 'Сначала выберите группу'}</option>
          {athletes.map((athlete) => (
            <option key={athlete.id} value={athlete.id}>{getOptionLabel(athlete)}</option>
          ))}
        </select>
      </label>
      {showExercise && (
        <label>
          Упражнение
          <select value={exerciseId} onChange={(event) => onExerciseChange?.(event.target.value)}>
            <option value="">Все упражнения</option>
            {(exercises ?? []).map((exercise) => (
              <option key={exercise.id} value={exercise.id}>{getOptionLabel(exercise)}</option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}

function AttendanceSection({
  attendance,
  athletes,
  athleteId,
  groupSelected,
  mode,
  onModeChange,
  onAthleteChange,
}: {
  attendance: AttendanceAnalytics | null;
  athletes: FilterOption[];
  athleteId: string;
  groupSelected: boolean;
  mode: 'trainings' | 'athletes';
  onModeChange: (mode: 'trainings' | 'athletes') => void;
  onAthleteChange: (value: string) => void;
}) {
  const kpi = attendance?.kpi;
  const byDate = attendance?.byDate ?? [];
  const byTraining = attendance?.byTraining ?? [];
  const byAthlete = attendance?.byAthlete ?? [];
  const risks = getRiskAthletes(kpi?.riskAthletes?.length ? kpi.riskAthletes : byAthlete);

  return (
    <section className="analytics-tab-content">
      <ScopedFilters athletes={athletes} athleteId={athleteId} groupSelected={groupSelected} onAthleteChange={onAthleteChange} />

      <div className="analytics-kpi-grid four">
        <KpiCard label="Посещений" value={kpi?.presentCount ?? 0} tone="success" />
        <KpiCard label="Пропусков" value={kpi?.missedCount ?? 0} tone="danger" />
        <KpiCard label="Средняя посещаемость" value={percent(kpi?.attendanceRate ?? 0)} tone="info" />
        <KpiCard label="Зона внимания" value={<RiskAthletesList athletes={risks} />} tone="warning" />
      </div>

      <div className="analytics-chart-grid two">
        <ChartCard title="Посещаемость по датам">
          <AttendanceByDateChart rows={byDate} />
        </ChartCard>
        <ChartCard title="Посещаемость спортсменов">
          <AthleteAttendanceChart rows={byAthlete} />
        </ChartCard>
      </div>

      <div className="panel analytics-table-card">
        <div className="analytics-table-headline">
          <h3>Детализация посещаемости</h3>
          <div className="analytics-mode-toggle">
            <button type="button" className={mode === 'trainings' ? 'active' : ''} onClick={() => onModeChange('trainings')}>По тренировкам</button>
            <button type="button" className={mode === 'athletes' ? 'active' : ''} onClick={() => onModeChange('athletes')}>По спортсменам</button>
          </div>
        </div>
        {mode === 'trainings' ? (
          <AnalyticsTable rows={byTraining} columns={[["Дата", ['date', 'startsAt']], ["Группа", ['groupName']], ["Было", ['presentCount']], ["Не пришло", ['missedCount']], ["Посещаемость", ['attendanceRate']]]} />
        ) : (
          <AnalyticsTable rows={byAthlete} columns={[["Спортсмен", ['athleteName', 'name']], ["Группа", ['groupName']], ["Был", ['presentCount']], ["Не пришел", ['missedCount']], ["Посещаемость", ['attendanceRate']]]} />
        )}
      </div>
    </section>
  );
}

function PerformanceSection({
  performance,
  athletes,
  exercises,
  athleteId,
  exerciseId,
  groupSelected,
  onAthleteChange,
  onExerciseChange,
}: {
  performance: PerformanceAnalytics | null;
  athletes: FilterOption[];
  exercises: FilterOption[];
  athleteId: string;
  exerciseId: string;
  groupSelected: boolean;
  onAthleteChange: (value: string) => void;
  onExerciseChange: (value: string) => void;
}) {
  const kpi = performance?.kpi;

  return (
    <section className="analytics-tab-content">
      <ScopedFilters athletes={athletes} exercises={exercises} athleteId={athleteId} exerciseId={exerciseId} groupSelected={groupSelected} showExercise onAthleteChange={onAthleteChange} onExerciseChange={onExerciseChange} />

      <div className="analytics-kpi-grid four">
        <KpiCard label="Общая точность" value={percent(kpi?.accuracy ?? 0)} tone="success" />
        <KpiCard label="Назначено упражнений" value={kpi?.assignedItemsCount ?? 0} />
        <KpiCard label="Выполнено упражнений" value={kpi?.completedItemsCount ?? 0} tone="info" />
        <KpiCard label="Всего попыток" value={kpi?.totalAttempts ?? 0} tone="violet" />
      </div>

      <div className="analytics-chart-grid two">
        <ChartCard title="Точность по датам">
          <AccuracyChart rows={performance?.accuracyByDate ?? []} />
        </ChartCard>
        <ChartCard title="Объем работы по датам">
          <WorkVolumeChart rows={performance?.volumeByDate ?? []} />
        </ChartCard>
      </div>

      <div className="panel analytics-table-card">
        <h3>Результативность тренировок и упражнений</h3>
        <AnalyticsTable rows={performance?.table?.rows ?? []} columns={[["Дата", ['date', 'startsAt']], ["Спортсмен", ['athleteName', 'name']], ["Группа", ['groupName']], ["Упражнение", ['exerciseTitle', 'title']], ["Назначено", ['assignedItemsCount', 'assignedCount']], ["Выполнено", ['completedItemsCount', 'completedCount']], ["Точность", ['accuracy']]]} />
      </div>
    </section>
  );
}

function ProgressSection({
  progress,
  athletes,
  exercises,
  athleteId,
  exerciseId,
  groupSelected,
  onAthleteChange,
  onExerciseChange,
}: {
  progress: ProgressAnalytics | null;
  athletes: FilterOption[];
  exercises: FilterOption[];
  athleteId: string;
  exerciseId: string;
  groupSelected: boolean;
  onAthleteChange: (value: string) => void;
  onExerciseChange: (value: string) => void;
}) {
  return (
    <section className="analytics-tab-content">
      <ScopedFilters athletes={athletes} exercises={exercises} athleteId={athleteId} exerciseId={exerciseId} groupSelected={groupSelected} showExercise onAthleteChange={onAthleteChange} onExerciseChange={onExerciseChange} />

      <div className="analytics-kpi-grid four">
        <KpiCard label="Пар спортсмен + упражнение" value={progress?.pairsCount ?? 0} />
        <KpiCard label="Растут" value={progress?.growthCount ?? 0} tone="success" />
        <KpiCard label="Снижаются" value={progress?.declineCount ?? 0} tone="danger" />
        <KpiCard label="Без явного изменения" value={progress?.stableCount ?? 0} />
      </div>

      <ChartCard title="Динамика точности по парам спортсмен + упражнение">
        <ProgressChart series={progress?.chartSeries ?? []} fallbackRows={progress?.rows ?? []} />
      </ChartCard>

      <div className="panel analytics-table-card">
        <h3>Прогресс спортсменов по конкретным упражнениям</h3>
        <AnalyticsTable rows={progress?.rows ?? []} columns={[["Спортсмен", ['athleteName']], ["Группа", ['groupName']], ["Упражнение", ['exerciseTitle']], ["Выполнений", ['executions']], ["Попыток", ['attempts']], ["Ср. точность", ['avgAccuracy']], ["Первые выполнения", ['firstAvg']], ["Последние выполнения", ['lastAvg']], ["Дельта", ['delta']], ["Тренд", ['trend']]]} />
      </div>
    </section>
  );
}

function getRiskAthletes(rows: Array<Record<string, unknown>>) {
  return rows
    .map((row) => ({
      name: stringOf(valueOf(row, ['athleteName', 'name', 'fullName', 'email'])),
      rate: numberOf(valueOf(row, ['attendanceRate', 'rate'])),
    }))
    .filter((athlete) => athlete.name !== '-' && athlete.rate <= 50)
    .sort((left, right) => left.rate - right.rate)
    .slice(0, 3);
}

function RiskAthletesList({ athletes }: { athletes: Array<{ name: string; rate: number }> }) {
  if (!athletes.length) {
    return <small className="analytics-risk-empty">Нет спортсменов ниже 50%</small>;
  }

  return (
    <ul className="analytics-risk-list">
      {athletes.map((athlete) => (
        <li key={`${athlete.name}-${athlete.rate}`}>
          <span>{athlete.name}</span>
          <strong>{Math.round(athlete.rate)}%</strong>
        </li>
      ))}
    </ul>
  );
}
function KpiCard({ label, value, tone = 'default' }: { label: string; value: ReactNode; tone?: 'default' | 'success' | 'danger' | 'info' | 'warning' | 'violet' }) {
  return (
    <article className={`analytics-kpi-card tone-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel analytics-chart-card recharts-card">
      <h3>{title}</h3>
      <div className="analytics-chart-box recharts-box">{children}</div>
    </section>
  );
}

function AttendanceByDateChart({ rows }: { rows: Array<Record<string, unknown>> }) {
  const data = rows.slice(0, 14).map((row) => ({
    label: shortDateLabel(stringOf(valueOf(row, ['date', 'trainingDate']))),
    fullLabel: formatDateLabel(stringOf(valueOf(row, ['date', 'trainingDate']))),
    present: numberOf(valueOf(row, ['presentCount', 'present'])),
    missed: numberOf(valueOf(row, ['missedCount', 'missed'])),
  }));
  if (!data.length) return <EmptyState text="Данных пока нет." />;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 12, right: 18, left: 0, bottom: 8 }}>
        <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fill: chartColors.text, fontSize: 13 }} />
        <YAxis allowDecimals={false} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''} formatter={(value, _, props) => [value, props.dataKey === 'present' ? 'Был' : 'Не пришел']} />
        <Legend formatter={(_, entry) => (entry.dataKey === 'present' ? 'Был' : 'Не пришел')} />
        <Bar dataKey="present" name="Был" stackId="attendance" fill={chartColors.green} />
        <Bar dataKey="missed" name="Не пришел" stackId="attendance" fill={chartColors.red} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function AthleteAttendanceChart({ rows }: { rows: Array<Record<string, unknown>> }) {
  const data = rows.slice(0, 12).map((row) => {
    const rate = numberOf(valueOf(row, ['attendanceRate', 'rate']));
    return {
      name: stringOf(valueOf(row, ['athleteName', 'name'])),
      rate,
      present: numberOf(valueOf(row, ['presentCount', 'present'])),
      missed: numberOf(valueOf(row, ['missedCount', 'missed'])),
      fill: rate >= 70 ? chartColors.green : chartColors.red,
    };
  });
  if (!data.length) return <EmptyState text="Данных пока нет." />;

  return (
    <ResponsiveContainer width="100%" height={Math.max(300, data.length * 30)}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 24, bottom: 8 }}>
        <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
        <XAxis type="number" domain={[0, 100]} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <YAxis type="category" dataKey="name" width={92} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <Tooltip formatter={(value, _, props) => [`${Math.round(Number(value))}%`, `Посещаемость (${props.payload.present} был, ${props.payload.missed} не пришел)`]} />
        <Bar dataKey="rate">
          {data.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function AccuracyChart({ rows }: { rows: Array<Record<string, unknown>> }) {
  const data = rows.slice(0, 18).map((row) => ({
    label: shortDateLabel(stringOf(valueOf(row, ['date']))),
    fullLabel: formatDateLabel(stringOf(valueOf(row, ['date']))),
    accuracy: numberOf(valueOf(row, ['accuracy'])),
  }));
  if (!data.length) return <EmptyState text="Данных пока нет." />;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <RechartsLineChart data={data} margin={{ top: 12, right: 24, left: 0, bottom: 8 }}>
        <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fill: chartColors.text, fontSize: 13 }} />
        <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''} formatter={(value) => [`${Math.round(Number(value))}%`, 'Точность']} />
        <Legend />
        <Line type="monotone" dataKey="accuracy" name="Точность" stroke={chartColors.blue} strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 7 }} />
      </RechartsLineChart>
    </ResponsiveContainer>
  );
}

function WorkVolumeChart({ rows }: { rows: Array<Record<string, unknown>> }) {
  const data = rows.slice(0, 14).map((row) => ({
    label: shortDateLabel(stringOf(valueOf(row, ['date']))),
    fullLabel: formatDateLabel(stringOf(valueOf(row, ['date']))),
    assigned: numberOf(valueOf(row, ['assignedItemsCount', 'assignedCount', 'assigned'])),
    completed: numberOf(valueOf(row, ['completedItemsCount', 'completedCount', 'completed'])),
  }));
  if (!data.length) return <EmptyState text="Данных пока нет." />;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 12, right: 18, left: 0, bottom: 8 }}>
        <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fill: chartColors.text, fontSize: 13 }} />
        <YAxis allowDecimals={false} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''} formatter={(value, _, props) => [value, props.dataKey === 'assigned' ? 'Назначено' : 'Выполнено']} />
        <Legend formatter={(_, entry) => (entry.dataKey === 'assigned' ? 'Назначено' : 'Выполнено')} />
        <Bar dataKey="assigned" name="Назначено" fill={chartColors.blue} />
        <Bar dataKey="completed" name="Выполнено" fill={chartColors.green} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function ProgressChart({ series, fallbackRows }: { series: Array<Record<string, unknown>>; fallbackRows: Array<Record<string, unknown>> }) {
  const seriesData = normalizeProgressRows(series);
  const fallbackData = normalizeProgressRows(fallbackRows);
  const dataSource = hasVisibleProgress(seriesData) ? seriesData : fallbackData;
  const data = dataSource.slice(0, 12);
  if (!data.length) return <EmptyState text="Данных пока нет." />;

  return (
    <ResponsiveContainer width="100%" height={340}>
      <BarChart data={data} margin={{ top: 12, right: 24, left: 0, bottom: 24 }}>
        <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="shortName" interval={0} tick={{ fill: chartColors.text, fontSize: 12 }} />
        <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fill: chartColors.text, fontSize: 13 }} />
        <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.name ?? ''} formatter={(value, _, props) => [`${Math.round(Number(value))}%`, props.dataKey === 'first' ? 'Первые выполнения' : `Последние выполнения, дельта ${props.payload.delta > 0 ? '+' : ''}${Math.round(props.payload.delta)} п.п.`]} />
        <Legend formatter={(_, entry) => (entry.dataKey === 'first' ? 'Первые выполнения' : 'Последние выполнения')} />
        <Bar dataKey="first" fill={chartColors.blue} />
        <Bar dataKey="last" fill={chartColors.violet} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function normalizeProgressRows(rows: Array<Record<string, unknown>>) {
  return rows.map((row) => {
    const athleteName = stringOf(valueOf(row, ['athleteName', 'name', 'athlete']));
    const exerciseTitle = stringOf(valueOf(row, ['exerciseTitle', 'title', 'exerciseName', 'exercise']));
    const first = numberOf(valueOf(row, ['firstAvg', 'firstAccuracy', 'startAccuracy', 'first', 'firstValue']));
    const last = numberOf(valueOf(row, ['lastAvg', 'lastAccuracy', 'endAccuracy', 'avgAccuracy', 'last', 'lastValue']));
    const trend = stringOf(valueOf(row, ['trend'])) as Trend;
    return {
      name: exerciseTitle === '-' ? athleteName : `${athleteName} / ${exerciseTitle}`,
      shortName: exerciseTitle === '-' ? shortLabel(athleteName) : `${shortLabel(athleteName)} / ${shortLabel(exerciseTitle)}`,
      first,
      last,
      delta: numberOf(valueOf(row, ['delta'])),
      trend,
    };
  });
}

function hasVisibleProgress(data: Array<{ first: number; last: number }>) {
  return data.some((row) => row.first > 0 || row.last > 0);
}

function AnalyticsTable({ rows, columns }: { rows: Array<Record<string, unknown>>; columns: Array<[string, string[]]> }) {
  if (!rows.length) return <EmptyState text="Данных пока нет." />;
  return (
    <div className="analytics-table-wrap">
      <table className="analytics-table">
        <thead>
          <tr>{columns.map(([label]) => <th key={label}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(0, 250).map((row, index) => (
            <tr key={index}>
              {columns.map(([label, keys]) => {
                  const value = valueOf(row, keys);
                  return (
                    <td key={label} className={getAnalyticsCellClass(value, keys)}>
                      {formatCell(value, label, keys)}
                    </td>
                  );
                })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatCell(value: unknown, label: string, keys: string[]) {
  if (value === '-') return value;
  if (keys.includes('trend')) {
    const labels: Record<string, string> = { growth: 'Растет', decline: 'Снижается', stable: 'Ровно' };
    return <span className={`analytics-badge trend-${String(value)}`}>{labels[String(value)] ?? String(value)}</span>;
  }
  if (keys.includes('delta')) {
    const number = numberOf(value);
    return <span className={`analytics-badge ${getDeltaTone(number)}`}>{number > 0 ? '+' : ''}{Math.round(number)} п.п.</span>;
  }
  if (isPercentColumn(keys, label)) {
    return <span className={`analytics-badge ${getPercentTone(numberOf(value))}`}>{percent(value)}</span>;
  }
  if (isPositiveCountColumn(keys)) {
    return <span className="analytics-count-pill good">{stringOf(value)}</span>;
  }
  if (isNegativeCountColumn(keys)) {
    return <span className="analytics-count-pill bad">{stringOf(value)}</span>;
  }
  return stringOf(value);
}

function getAnalyticsCellClass(value: unknown, keys: string[]) {
  if (keys.includes('trend')) return `analytics-cell-colored trend-${String(value)}`;
  if (keys.includes('delta')) return `analytics-cell-colored ${getDeltaTone(numberOf(value))}`;
  if (isPercentColumn(keys, '')) return `analytics-cell-colored ${getPercentTone(numberOf(value))}`;
  if (isPositiveCountColumn(keys)) return 'analytics-cell-colored good';
  if (isNegativeCountColumn(keys)) return 'analytics-cell-colored bad';
  return undefined;
}

function isPercentColumn(keys: string[], label: string) {
  return keys.some((key) => ['attendanceRate', 'rate', 'accuracy', 'avgAccuracy', 'firstAvg', 'lastAvg'].includes(key)) || label === '%';
}

function isPositiveCountColumn(keys: string[]) {
  return keys.some((key) => ['presentCount', 'present', 'completedItemsCount', 'completedCount', 'executions'].includes(key));
}

function isNegativeCountColumn(keys: string[]) {
  return keys.some((key) => ['missedCount', 'missed'].includes(key));
}

function getPercentTone(value: number) {
  if (value >= 75) return 'good';
  if (value >= 45) return 'warn';
  return 'bad';
}

function getDeltaTone(value: number) {
  if (value > 0) return 'good';
  if (value < 0) return 'bad';
  return 'neutral';
}

function formatDateLabel(value: string) {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T00:00:00`));
  }
  return value;
}

function shortDateLabel(value: string) {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split('-');
    return `${day}.${month}.${year.slice(2)}`;
  }
  return shortLabel(value);
}

function shortLabel(value: string) {
  return value.length > 12 ? `${value.slice(0, 12)}...` : value;
}