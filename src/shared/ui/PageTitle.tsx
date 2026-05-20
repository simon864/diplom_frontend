export function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="page-title">
      <p className="eyebrow">Тренер</p>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
  );
}
