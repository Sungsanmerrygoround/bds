// 수집 명령줄 인자: run.ts <job> [--lawd A,B] [--from YYYYMM --to YYYYMM] [--kind trade|rent] [--dry] [--resume]
import type { Kind } from "./molit";

export const JOBS = ["backfill", "daily", "supply", "refresh", "rates", "index", "kapt", "check", "repeat"] as const;
export type Job = (typeof JOBS)[number];

export function parseArgs(argv: string[]) {
  const [job, ...rest] = argv;
  if (!(JOBS as readonly string[]).includes(job)) {
    throw new Error(`사용법: run.ts <${JOBS.join("|")}> [--lawd A,B] [--from YYYYMM --to YYYYMM] [--kind trade|rent] [--dry] [--resume]`);
  }
  const opt = (name: string) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  return {
    job: job as Job,
    lawd: opt("lawd")?.split(","),
    from: opt("from"),
    to: opt("to"),
    // refresh는 등기일 반영용이라 매매만
    kinds: (opt("kind") ? [opt("kind")] : job === "refresh" ? ["trade"] : ["trade", "rent"]) as Kind[],
    dry: rest.includes("--dry"),
    // backfill: 이전 backfill에서 이미 성공한 (지역, 달, 종류)는 건너뜀 — 호출 한도로 멈춘 긴 수집을 다음 날 이어 받기
    resume: rest.includes("--resume"),
  };
}

export type Args = ReturnType<typeof parseArgs>;
