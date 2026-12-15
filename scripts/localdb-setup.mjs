// 수도권 로컬 DB 준비 (npm run localdb:start 가 supabase start 뒤에 부른다. 여러 번 불러도 같다)
//   1. 로컬 Supabase 주소·키를 .env.localdb 에 쓴다 → npm run dev:localdb / npm run ingest:localdb 가 이 파일로 로컬 DB에 붙는다
//   2. 로컬 DB에서만 수도권 모든 시군구를 수집 대상으로 켠다 (클라우드는 무료 용량 때문에 5곳만 켜 둔다)
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const cli = createRequire(import.meta.url).resolve("supabase/dist/supabase.js");
const r = spawnSync(process.execPath, [cli, "status", "-o", "env"], { encoding: "utf8" });
if (r.status !== 0) {
  console.error(r.stderr || "supabase status 실패 — Docker Desktop이 켜져 있고 npx supabase start 가 끝났는지 확인");
  process.exit(1);
}
const env = Object.fromEntries(
  r.stdout.split(/\r?\n/).map((l) => /^([A-Z_]+)="?(.*?)"?$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const url = env.API_URL;
const key = env.SERVICE_ROLE_KEY || env.SECRET_KEY;
if (!url || !key) {
  console.error("supabase status 출력에서 API_URL / SERVICE_ROLE_KEY 를 찾지 못함");
  process.exit(1);
}
// 운영(클라우드) DB의 지역을 켜 버리는 일이 없게 로컬 주소만 받는다
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  console.error(`로컬 주소가 아님: ${url}`);
  process.exit(1);
}

writeFileSync(
  ".env.localdb",
  [
    "# 수도권 로컬 DB — npm run localdb:start 가 만든다 (직접 고치지 말 것, git 제외)",
    "# 나머지 키(DATA_GO_KR_SERVICE_KEY 등)는 .env.local 에서 읽는다",
    `SUPABASE_URL=${url}`,
    `SUPABASE_SERVICE_ROLE_KEY=${key}`,
    "NEXT_DIST_DIR=.next-localdb",
    "NEXT_PUBLIC_DATA_START=200601",
    "REVALIDATE_URL=http://localhost:3001/api/revalidate",
    "",
  ].join("\n"),
);
console.log(`.env.localdb 작성: ${url}`);

const db = createClient(url, key, { auth: { persistSession: false } });
const res = await db.from("regions").update({ is_active: true }).eq("is_active", false).select("sigungu_name");
if (res.error) {
  console.error(`지역 켜기 실패: ${res.error.message}`);
  process.exit(1);
}
const { count } = await db.from("regions").select("id", { count: "exact", head: true }).eq("is_active", true);
console.log(`수집 대상 지역: ${count}곳 (이번에 켠 곳 ${res.data.length})`);
