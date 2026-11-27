/**
 * 정책 문서(이용약관·개인정보처리방침·이용안내) 구조.
 * 법적 문구라 기계번역하지 않는다 — 한국어 원문만 둔다.
 */
export type PolicyTable = {
  head: string[];
  rows: string[][];
};

export type PolicySection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: PolicyTable;
  /** 표 아래에 붙는 보충 문단 */
  after?: string[];
};

export type PolicyDocument = {
  title: string;
  /** 시행일. 확정 전이면 null */
  effectiveDate: string | null;
  intro?: string;
  sections: PolicySection[];
};
