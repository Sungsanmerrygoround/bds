import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 수도권 로컬 DB로 띄우는 화면(npm run dev:localdb)은 빌드 폴더를 따로 써서, 클라우드 DB로 띄운 npm run dev와 동시에 돌 수 있다
  // (next dev는 빌드 폴더 안의 잠금 파일로 같은 폴더의 두 번째 실행을 막는다).
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
