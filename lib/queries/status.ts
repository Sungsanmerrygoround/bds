// 수집 상태 (머리글의 '수집 정상 · 시각')
import { db } from "../db";
import { check } from "../supa";
import { cached } from "./cache";

// 매일 아침 수집하므로 30시간 넘게 성공 기록이 없으면 지연으로 본다
const STALE_MS = 30 * 3600_000;

export async function getIngestStatus(): Promise<{ finishedAt: string | null; stale: boolean }> {
  const last = await getLastIngest().catch(() => null);
  return {
    finishedAt: last?.finished_at ?? null,
    stale: !last || Date.now() - new Date(last.finished_at).getTime() > STALE_MS,
  };
}

const getLastIngest = cached("getLastIngest", async (): Promise<{ finished_at: string; job: string } | null> => {
  const res = await db()
    .from("ingest_runs")
    .select("finished_at, job")
    .eq("status", "ok")
    .in("source", ["trade", "rent"]) // 금리·지수 수집이 실거래 수집 지연을 가리지 않게
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return check(res, "ingest_runs") as { finished_at: string; job: string } | null;
});
