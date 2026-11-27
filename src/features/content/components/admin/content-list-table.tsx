import Image from "next/image";

import { buttonClass } from "@/components/ui/button";
import { AdminTable } from "@/components/ui/admin-table";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton, MoveButtons } from "@/features/content/components/admin/row-actions";
import { exposureStatus } from "@/features/content/period";
import { kstDateTime } from "@/lib/utils/kst";

type FormAction = (formData: FormData) => Promise<void>;

export type ContentListRow = {
  id: string;
  name: string;
  detail?: string;
  href: string;
  image_src: string;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  extra?: string;
};

function period(row: ContentListRow) {
  if (!row.starts_at && !row.ends_at) return "상시";
  return `${row.starts_at ? kstDateTime(row.starts_at) : "즉시"} ~ ${row.ends_at ? kstDateTime(row.ends_at) : "계속"}`;
}

/** 배너 · 릴리즈 목록 공용 표 — 순서, 노출 상태(활성 + 기간), 켜기/끄기, 순서 이동, 수정. */
export function ContentListTable({
  rows,
  editBase,
  onToggle,
  onMove,
  empty,
  thumbClass = "aspect-square",
}: {
  rows: ContentListRow[];
  /** "/admin/content/banners" — 뒤에 /{id} 를 붙인다 */
  editBase: string;
  onToggle: FormAction;
  onMove: FormAction;
  empty: string;
  thumbClass?: string;
}) {
  return (
    <AdminTable<ContentListRow>
      rows={rows}
      rowKey={(row) => row.id}
      empty={empty}
      columns={[
        { key: "order", label: "순서", width: "48px", render: (row) => rows.indexOf(row) + 1 },
        {
          key: "image",
          label: "이미지",
          width: "64px",
          render: (row) => (
            <span className={`relative block w-12 overflow-hidden rounded-field border border-line bg-surface-soft ${thumbClass}`}>
              <Image src={row.image_src} alt="" fill unoptimized sizes="48px" className="object-cover" />
            </span>
          ),
        },
        {
          key: "name",
          label: "내용",
          width: "minmax(180px,1.4fr)",
          render: (row) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{row.name}</span>
              {row.detail && <span className="truncate text-[12px] text-muted">{row.detail}</span>}
            </span>
          ),
        },
        { key: "href", label: "링크", width: "minmax(120px,1fr)", render: (row) => <span className="truncate text-muted">{row.href}</span> },
        { key: "period", label: "노출 기간 (KST)", width: "200px", render: (row) => <span className="text-[13px]">{period(row)}</span> },
        {
          key: "status",
          label: "상태",
          width: "88px",
          render: (row) => {
            const status = exposureStatus(row);
            return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
          },
        },
        {
          key: "actions",
          label: "",
          width: "240px",
          align: "end",
          render: (row) => {
            const index = rows.indexOf(row);
            return (
              <span className="flex items-center gap-2">
                <ActionButton
                  action={onToggle}
                  hidden={{ id: row.id, isActive: String(!row.is_active) }}
                  label={row.is_active ? "내리기" : "켜기"}
                />
                <MoveButtons action={onMove} hidden={{ id: row.id }} first={index === 0} last={index === rows.length - 1} />
                <LocaleLink href={`${editBase}/${row.id}`} className={buttonClass({ tone: "outline-strong", size: "sm" })}>
                  수정
                </LocaleLink>
              </span>
            );
          },
        },
      ]}
    />
  );
}
