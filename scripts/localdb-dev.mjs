// npm run dev:localdb — .env.localdb(로컬 Supabase 주소·키, 3001번용 빌드 폴더)를 읽고 next dev를 3001번으로 띄운다.
// node --env-file 로 넘기면 Next dev가 자식 프로세스에 NODE_OPTIONS로 물려주다 Node가 거절해서 이렇게 한다.
// 이미 있는 환경변수는 덮어쓰지 않고, 나머지 키는 Next가 .env.local 에서 읽는다.
import { createRequire } from "node:module";

process.loadEnvFile(".env.localdb");
process.argv = [process.argv[0], "next", "dev", "-p", "3001", ...process.argv.slice(2)];
createRequire(import.meta.url)("next/dist/bin/next");
