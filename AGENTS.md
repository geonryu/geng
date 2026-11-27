<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 젠지 글로벌 스토어 (Gen.G Online Store) — 프로젝트 지침

**카페24를 대체하는 독립 스토어.** 상품·주문·회원·결제 기록·재고의 원본을 내 DB가 갖고, 결제는 PG에 위임한다. 카페24는 데이터 이전 원천일 뿐이며 이전 완료 후 종료한다. b.stage·무신사·유튜브쇼핑 등 외부 판매 채널은 계속 연동한다.

**스택:** Next.js (App Router) + React + TypeScript + Tailwind + shadcn/ui / Supabase(PostgreSQL) / Inngest

> 지금은 **Phase 1**: 국내샵 독립 오픈(MVP). 결제·주문 코어가 Phase 1 범위다 — 그만큼 아래 **금전·주문 안전 규칙**이 최우선이다.
> 새 세션에서 기능 구현 전, 먼저 **현재 프로젝트 구조를 분석**하고 이 문서의 구조와 대조한 뒤 진행한다.

---

## 1. 절대 규칙 (위반 금지 — 최우선)

이 규칙은 다른 어떤 요구사항보다 우선한다.

### 결제

- **금액은 서버만 계산한다.** 클라이언트가 보낸 금액·할인·배송비를 믿지 않는다. 결제 승인 시 **PG 승인 금액 = 서버 주문 금액**을 대조하고, 불일치면 즉시 승인 취소한다.
- **카드번호 등 결제수단 원문을 받거나 저장하지 않는다.** PG 결제창/SDK만 사용한다(PCI 범위 밖 유지).
- **PG 결과는 검증 후에만 반영한다.** 리다이렉트 파라미터만으로 결제완료 처리하지 않는다 — PG 조회 API 또는 서명 검증된 웹훅으로 확인한다. 웹훅·승인 처리는 **멱등**(PG 거래 ID 기준)이어야 한다.
- **환불은 PG 취소 API로만.** 부분환불 누계는 결제 금액을 넘을 수 없고, 모든 환불은 기록을 남긴다.
- **금액은 정수 최소 단위**(원)로 다룬다. 부동소수점 금지.

### 주문

- **주문 상태 전이는 `features/orders`의 상태머신 함수로만.** `status` 컬럼을 직접 UPDATE하지 않는다. 허용되지 않은 전이는 에러다. 모든 전이는 이력(누가·언제·왜)을 남긴다.

### 재고

- **재고 차감은 DB 원자 연산으로만.** 조건부 UPDATE(`stock >= qty`) 또는 트랜잭션 RPC로 처리하고, 앱에서 읽고-계산하고-쓰는(read-then-write) 방식 금지. 결제 실패·만료·취소 시 복원한다.

### 적립금·예치금·쿠폰

- **원장(ledger) 기반 append-only.** 잔액 컬럼을 직접 고치지 않는다. 잔액은 원장의 합이다.

### 데이터 흐름

- **외부 채널:** 내 DB → (push) → 외부 채널 / 외부 채널 주문 → (read-only 미러) → 내 DB. 외부 채널 원본을 내 DB에서 고쳐 되쓰지 않는다.
- **카페24:** 이전 원천으로만 읽는다(read-only). 새 기능을 카페24에 의존해 만들지 않는다.

### 소유권 경계

| 소유자 | 데이터 |
|---|---|
| **내 DB (Supabase)** | 상품·옵션·가격, 자사몰 주문·주문 이력, 회원, 재고, 적립금/예치금/쿠폰 원장, 결제 기록(PG 거래 ID·상태 사본), 콘텐츠, 예약, 검색 키워드, Pasto 오케스트레이션 상태, 외부 채널 통합 read-model |
| **PG** | 결제 승인·취소·정산 — **금액의 최종 원본** |
| **외부 채널** (b.stage·무신사·유튜브쇼핑) | 그 채널에서 발생한 주문·결제·정산 |
| **카페24** | 이전 대상 데이터(회원·주문 이력·적립금). 이전 완료 후 종료 |

---

## 2. Phase 범위 (요구사항 매핑)

> 출시 범위는 **"국내샵 먼저 오픈"을 가정**한다. 해외샵 동시 오픈 여부는 **미확정** — 확정되면 이 표를 갱신한다.
>
> **PG:** 국내 = **토스페이먼츠** (확정). 해외 = **검토 중** (미정 — 확정 전 해외 결제 코드 작성 금지).

### Phase 1 — 국내샵 독립 오픈 (MVP)

| REQ | 내용 |
|---|---|
| REQ004-01 | 상품 등록 표준 템플릿·옵션·가격, 이미지 자동 리사이즈·크롭 (상품 원본 관리) |
| REQ002-03 (국내) | 토스페이먼츠 연동 — 체크아웃·결제 승인·취소 |
| — | 주문 코어: 주문 생성·상태머신·주문 조회 |
| REQ001-03 | 교환/반품/환불 처리 (PG 취소 연동) + 클레임 대시보드 |
| REQ001-02 | 출고 자동화 (주문 → Pasto 연동 → 출고·송장) |
| REQ003-02 | 마스터 재고 + 주문 시점 차감 |
| REQ003-03 | 상품/배너 예약 (5분 단위, 진열/판매/판매종료/노출종료 상태 토글) |
| REQ003-04 | 회원등급별 노출·구매권한·수량제한·시크릿 판매 (체크아웃에서 강제) |
| REQ003-05 | 자동 전시 규칙 + 프론트 UI (할인율·롤링·가격표시 규칙) |
| REQ002-01 | 배너/테마 관리자 직접 변경 |
| — | 적립금·예치금·쿠폰 |
| — | 카페24 데이터 이전 (회원·주문 이력·적립금, 개인정보 이전 고지/동의 포함) |
| — | 법무·세무 (전자상거래법 표기, 현금영수증·세금계산서), 기존 URL 리다이렉트 |

### Phase 2 — 오픈 후 확장 (우선순위 확정 필요)

- 해외샵(영문·중문): 다통화, 해외 PG
- REQ002-03 중 젠지 전용 간편결제
- 멤버십몰
- REQ001-01 외부 채널 통합 주문 수집 (b.stage·무신사) — CSV 인제스트 기반은 이미 있음
- REQ003-02 중 외부 채널 재고 push
- REQ005-01 유튜브 쇼핑 API 연동
- REQ003-01 검색 키워드 자동 등록·매핑
- REQ002-02 CS FAQ 챗봇 (Claude API)

---

## 3. 도메인 컨텍스트

- **대상 플랫폼:** Gen.G Online Store (자사 독립 스토어)
- **판매 채널:** 자사몰(국내샵·해외샵 영문/중문·멤버십몰) + 외부 채널(b.stage, 무신사, 유튜브쇼핑)
- **외부 채널마다 연동 방식이 다르다:** API 제공 채널은 자동 폴링/웹훅, 미제공 채널은 **CSV 수동 업로드(반자동)**. 외부 주문은 공통 스키마로 정규화해 어드민이 출처를 의식하지 않게 한다.
- **생산 시스템:** Pasto (주문 → 데이터 변환 → Pasto API → 생산 → 출고)
- **카페24:** 현행 몰. 이전 완료 후 종료.

---

## 4. 기술 규칙

- **TypeScript strict** 모드.
- **App Router** 사용.
- **Server Component가 기본**이다. Client Component는 상호작용·브라우저 API가 꼭 필요한 경우에만 사용하고, 파일 상단에 `"use client"`를 명시한다.
- import alias는 **`@/*`**.
- 재사용 UI는 **`src/components/ui`**, 레이아웃은 **`src/components/layout`**.
- 도메인별 기능은 **`src/features`**, 공통 유틸은 **`src/lib`**.
- **임의의 UI 스타일을 만들지 않는다.** 디자인 시스템 토큰을 우선 사용하고, shadcn/ui 컴포넌트를 기반으로 한다.
- **기존 컴포넌트가 있으면 반드시 재사용한다.** 새로 만들기 전에 `components/ui`·`features/*`를 먼저 확인한다.
- DB는 **Supabase PostgreSQL**. 접근은 `lib/supabase`를 통해서만. 스키마 변경은 `db/migrations` 마이그레이션으로만(임의 테이블 생성 금지).
- 백그라운드 잡·예약·외부 연동은 **Inngest 함수**로. API 라우트에서 직접 장시간 작업 금지.
- **환경변수·secret을 코드에 직접 작성하지 않는다.** `SUPABASE_SERVICE_ROLE_KEY`, PG 시크릿 키 등 서버 시크릿을 클라이언트 컴포넌트나 `NEXT_PUBLIC_`에 노출하지 않는다. 개발 환경에는 **PG 테스트 키만** 둔다.
- **새 dependency 설치 전 반드시 이유를 설명**하고 승인받는다.

---

## 5. 디렉터리 구조

```
src/
├── app/
│   ├── [locale]/
│   │   ├── (storefront)/      # 고객용 스토어프론트
│   │   └── (admin)/           # 운영자 어드민
│   └── api/
│       ├── inngest/route.ts   # Inngest 엔드포인트
│       └── webhooks/          # PG·외부 채널 웹훅 (서명 검증 필수)
├── components/
│   ├── ui/                    # 재사용 UI (shadcn 기반)
│   └── layout/                # 레이아웃 (헤더/사이드바/셸)
├── features/                  # 도메인별 기능 (feature 내부에 components/actions/queries/types)
│   ├── account/               # 회원·로그인·마이페이지
│   ├── admin/                 # 관리자 권한·감사 로그
│   ├── products/              # 상품 원본·옵션·가격·진열
│   ├── cart/                  # 장바구니·위시리스트
│   ├── checkout/              # 체크아웃 (금액 계산은 서버)
│   ├── payments/              # PG 승인·취소·검증·웹훅 처리
│   ├── orders/                # 주문 코어·상태머신 + 외부 채널 통합 read-model
│   ├── claims/                # 교환/반품/환불
│   ├── rewards/               # 적립금·예치금·쿠폰 원장
│   ├── fulfillment/           # Pasto 출고 오케스트레이션
│   ├── inventory/             # 마스터 재고·차감·외부 채널 push
│   ├── scheduling/            # 예약 발행 (상태 토글)
│   ├── content/               # 배너/테마 관리
│   ├── search/                # 검색 키워드 매핑
│   ├── ingestion/             # CSV 수집·정규화 파이프라인
│   ├── migration/             # 카페24 → 내 DB 데이터 이전
│   └── chatbot/               # CS FAQ 챗봇
├── lib/
│   ├── supabase/              # DB 클라이언트
│   ├── inngest/               # Inngest 클라이언트·함수 등록
│   ├── integrations/          # 외부 어댑터 (pg, pasto, bstage, musinsa, youtube, cafe24=이전용)
│   └── utils/                 # 순수 유틸
└── db/
    ├── schema.sql
    └── migrations/
```

**경계가 폴더에 드러난다:** 외부와 통신하는 코드는 `lib/integrations` 어댑터에만, 외부 데이터 정규화는 `features/ingestion`에만. 금액·주문 상태·재고 차감·원장 쓰기는 각각 `payments`·`orders`·`inventory`·`rewards` 안의 함수로만 — 다른 곳에서 직접 쓰면 경계 위반이다.

---

## 6. 핵심 구현 규칙

- **결제 흐름:** 주문 생성(결제대기, 재고 선점) → PG 결제창 → 서버 승인(금액 대조) → 결제완료 전이 → 출고 대기. 결제대기 주문은 만료 시간을 두고, 만료 시 재고를 복원한다(Inngest).
- **토스페이먼츠:** successUrl로 돌아온 `paymentKey`·`orderId`·`amount` 중 `amount`를 서버 주문 금액과 대조한 뒤에만 결제 승인 API를 호출한다. 웹훅을 받으면 결제 조회 API로 상태를 다시 확인하고 나서 반영한다. 시크릿 키는 서버에만 두고, 클라이언트 키만 브라우저에 노출한다. 어댑터는 `lib/integrations/pg/toss`.
- **예약 발행 = 생성이 아니라 상태 토글.** 상품은 미리 미진열 상태로 만들어두고, 예약 시각에 진열/판매/판매종료/노출종료 **상태만 전환**한다. 대상은 내 DB 상품이다. 5분 단위 스케줄은 Inngest가 담당하고, 배너·팝업 오픈을 같은 스케줄에 동기화한다. (REQ003-03)
- **CSV 인제스트는 멱등이 원칙.** 멱등키(채널ID + 원본주문번호) → 업서트 → **미리보기 → 확인 → 커밋**. 같은 파일 재업로드로 중복이 생기면 안 된다.
- **자사몰 주문 vs 외부 채널 주문.** 자사몰 주문은 내 DB가 원본(상태머신 적용). 외부 채널 주문(`unified_orders`)은 read-model 사본이며 되쓰지 않는다. 어드민 목록은 둘을 함께 보여줄 수 있지만 쓰기 경로는 분리한다.
- **재고:** 자사몰은 주문 시점 원자 차감. 외부 채널은 마스터 재고 → push(API) / 내보내기(CSV).
- **외부 API 페이싱.** 대량 호출은 각 API의 rate limit에 맞춰 Inngest 큐로 페이싱 + 재시도. (카페24 이전 시: Leaky Bucket 버킷 10, 초당 1 회복)

---

## 7. 작업 방식

- 기능 구현 전 **현재 구조를 먼저 분석**하고, 이 문서의 규칙·구조와 대조한다.
- 다음 작업은 **plan mode로 계획을 먼저 제시**하고 승인받은 뒤 실행한다: 스키마 변경, 외부 API 쓰기(POST/PUT), **결제·주문 상태·재고·원장에 닿는 모든 것**, 데이터 이전, 새 dependency 도입.
- 결제·주문 상태머신·재고 차감·원장 코드는 **테스트를 함께 작성**한다(허용/거부 전이, 금액 불일치, 중복 웹훅, 동시 차감).
- 애매하면 추측하지 말고 질문한다.
- Phase 2 범위 기능이 필요해지면 구현 전에 사람에게 알린다.

---

## 8. 명령어

패키지 매니저는 **npm** 이다 (`package-lock.json`). pnpm 을 실행하면 node_modules 구조가 바뀌니 쓰지 않는다.

- 개발: `npm run dev`
- 빌드: `npm run build`
- 타입체크: `npm run typecheck`
- 린트: `npm run lint`
- 단위 테스트: `npm test` (vitest)
- DB 함수 테스트: `src/db/tests/*.sql` 을 Supabase SQL Editor 에서 실행 (rollback 되며 `ALL PASSED` 확인)

---

*2026-11-26 개정: "카페24 위 운영 허브" → "카페24 대체 독립 스토어". 출시 범위(해외샵 동시 오픈 여부)와 PG사 확정 시 2장을 갱신한다.*
