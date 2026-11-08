import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // 홈 디렉터리(/Users/mac)에 있는 package-lock.json 때문에 워크스페이스 루트가
    // 잘못 추론되는 것을 막는다.
    root: path.join(__dirname),
  },
  experimental: {
    serverActions: {
      // 어드민 CSV 업로드(주문·재고)가 서버 액션으로 파일을 보낸다. 기본 1MB 는
      // 수천 줄 주문 파일에 모자란다.
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
