import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/** 단위 테스트 — 결제·주문 상태·금액 규칙 (AGENTS.md §7). DB 함수 테스트는 src/db/tests/*.sql */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
