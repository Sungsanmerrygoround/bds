@AGENTS.md

## 작업 완료 조건
- 마치기 전에 npx next typegen 후 npm run typecheck, npm test, npm run lint를 모두 통과시킨다.
- 고친 동작에는 테스트를 추가하거나 고친다.
- 실제 DB나 API 키가 필요한 명령(ingest, db:push, db:restore)은 실행하지 않는다.
