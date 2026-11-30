import Link from "next/link";
import type { ReactNode } from "react";
import { FavButton } from "./FavButton";

// 좁은 화면(1024px 미만)의 거래 목록. 넓은 화면은 같은 데이터를 표로 그리고, 이 목록은 lg에서 숨긴다.
// 표는 390px 폭에서 계약일·단지까지만 보이고 거래가·변동은 가로로 밀어야 보여서, 한 거래를 2~3줄 카드 행으로 접는다.
//
//   [☆] 단지명                      4.80억
//       84㎡ · 12층 · 영통구 망포동  +12.9%
//       [▲ 신고가] 최고 4.25억 · 3건

/** 목록 전체. label은 스크린 리더용 이름 */
export function DealList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="panel lg:hidden">
      {children}
    </ul>
  );
}

/** 목록 안 묶음 머리 (예: 수집일) */
export function DealGroup({ children }: { children: ReactNode }) {
  return <li className="border-t border-line bg-surface-2 px-3 py-1.5 text-meta font-semibold text-ink-2 first:border-t-0">{children}</li>;
}

/** 목록이 비었을 때 */
export function DealEmpty({ children }: { children: ReactNode }) {
  return <li className="px-3 py-12 text-center text-muted">{children}</li>;
}

export function DealItem({ aptSeq, name, area, fav, value, change, changeTone = "muted", meta, extra, struck }: {
  aptSeq: string;
  name: string;
  area?: number | null;
  /** 주면 앞에 관심 단지 ★ 버튼 (true = 이미 관심 단지) */
  fav?: boolean;
  /** 오른쪽 위 큰 값 (거래가·보증금) */
  value: ReactNode;
  /** 오른쪽 아래 변동 */
  change?: ReactNode;
  changeTone?: "up" | "down" | "muted";
  /** 둘째 줄 왼쪽: 면적·층·위치·날짜 */
  meta: ReactNode;
  /** 셋째 줄: 배지·비교값 */
  extra?: ReactNode;
  /** 해제·정정된 거래 (줄 긋고 흐리게) */
  struck?: boolean;
}) {
  const tone = { up: "text-up", down: "text-down", muted: "text-muted" }[changeTone];
  return (
    <li className={`flex gap-1 border-t border-line px-3 py-2.5 first:border-t-0 ${struck ? "text-muted line-through" : ""}`}>
      {fav != null && <FavButton aptSeq={aptSeq} on={fav} name={name} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <Link
            href={`/complex/${encodeURIComponent(aptSeq)}${area == null ? "" : `?area=${area}`}`}
            className="min-w-0 truncate py-1 text-body font-medium hover:underline"
          >
            {name}
          </Link>
          <span className="mono shrink-0 text-body font-medium">{value}</span>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-meta">
          <span className="tnum min-w-0 truncate text-ink-2">{meta}</span>
          {change != null && <span className={`mono shrink-0 ${tone}`}>{change}</span>}
        </div>
        {extra != null && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">{extra}</div>}
      </div>
    </li>
  );
}
