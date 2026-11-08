/**
 * 어드민 화면 상단 — 위치(1Depth · 2Depth) 13px muted + 화면명 24px bold,
 * 오른쪽에 Box Button 을 둔다. 아래 line 구분선. (IA: ADM-LAY-001)
 */
export function AdminPageHeader({
  section,
  title,
  description,
  actions,
}: {
  /** 사이드바 그룹명 */
  section: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div className="flex flex-col gap-[6px]">
        <p className="text-[13px] text-muted">
          {section} · {title}
        </p>
        <h1 className="text-[24px] font-bold text-ink">{title}</h1>
        {description && (
          <p className="max-w-[80ch] text-[14px] text-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
