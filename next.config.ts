import path from "node:path";
import type { NextConfig } from "next";

/** 업로드 이미지(Supabase Storage 공개 버킷) 를 next/image 로 그리기 위한 허용 호스트 */
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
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
