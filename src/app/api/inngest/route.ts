import { serve } from "inngest/next";

import { inngest } from "@/lib/inngest/client";
import { functions } from "@/lib/inngest/functions";

/** Inngest 엔드포인트 — 함수 등록과 실행 요청을 받는다. 서명 검증은 SDK 가 한다. */
export const { GET, POST, PUT } = serve({ client: inngest, functions });
