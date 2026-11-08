import { CheckMarkIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils/cn";

/**
 * Success — 컴포넌트 가이드 / Guideline : Success (node 349:17116, 349:18175)
 * 프로세스가 끝나는 화면에 쓴다. 로고(선택) · 45px 완료 아이콘 · 24px 제목 ·
 * 16px 보조 문구 · 회색 pill 안내(선택) 순서이며, 블록 사이 50 / 24 간격을 지킨다.
 */
export function SuccessState({
  title,
  description,
  info,
  showLogo = true,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  /** 회색 pill 안의 한 줄 안내 (Info Text, optional) */
  info?: React.ReactNode;
  showLogo?: boolean;
  /** 안내 아래에 붙는 버튼 영역 */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-[550px] flex-col items-center gap-[50px]",
        className,
      )}
    >
      {showLogo && (
        <p className="flex items-center gap-1 text-[14px] font-bold text-ink">
          Gen.G Online Store
          <Logo className="size-4" />
        </p>
      )}

      <div className="flex w-full flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-6">
          <span className="flex size-[45px] items-center justify-center rounded-full bg-ink text-white">
            <CheckMarkIcon className="size-7" />
          </span>
          <h1 className="text-center text-[24px] font-bold text-ink">{title}</h1>
          {description && (
            <div className="flex flex-col items-center gap-3 text-center text-[16px] text-ink">
              {description}
            </div>
          )}
        </div>

        {(info || children) && (
          <div className="flex w-full flex-col items-center gap-3">
            {info && (
              <p className="flex min-h-[41px] w-full items-center justify-center gap-1 rounded-pill bg-surface-soft px-4 py-3 text-center text-[14px] text-ink">
                <span aria-hidden="true" className="text-[13px]">
                  ∙
                </span>
                {info}
              </p>
            )}
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
