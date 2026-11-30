// 화면용 DB 조회 (서버 전용). 영역별 파일로 나눠 두고 여기서 한꺼번에 내보낸다 — 화면은 "@/lib/queries"만 쓴다
export { DATA_TAG } from "./cache";
export * from "./complex";
export * from "./deals";
export * from "./events";
export * from "./groups";
export * from "./rent";
export * from "./status";
export * from "./supply";
export * from "./trend";
