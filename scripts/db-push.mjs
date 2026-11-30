// 마이그레이션을 운영 DB에 적용: npm run db:push [-- --dry-run]
// DB 주소(.env.local의 SUPABASE_DB_URL, 비밀번호 포함)를 셸 명령 문자열에 넣지 않고 인자 배열로 넘긴다.
// 문자열로 넣으면 비밀번호의 " $ & % 때문에 명령이 깨지고, 실패하면 오류 메시지에 비밀번호가 그대로 찍혔다(감사 L3).
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL이 없습니다 (.env.local)");
  process.exit(1);
}
const cli = createRequire(import.meta.url).resolve("supabase/dist/supabase.js");
const r = spawnSync(process.execPath, [cli, "db", "push", "--db-url", url, ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(r.status ?? 1);
