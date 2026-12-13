import Link from "next/link";
import type { ReactNode } from "react";
import { FavButton } from "./FavButton";

// 좁은 화면(1024px 미만)의 목록. 넓은 화면은 같은 데이터를 표로 그리고, 이 목록은 lg에서 숨긴다.
// 표는 390px 폭에서 앞의 한두 칸(날짜·단지)까지만 보이고 가격·변동은 가로로 밀어야 보여서, 한 행을 2~3줄로 접는다.
//
//   [☆] 단지명                      4.80억     ← title / value
//       84㎡ · 12층 · 영통구 망포동  +12.9%    ← meta / change
//       [▲ 신고가] 최고 4.25억 · 3건           ← extra

/** 목록 전체. label은 스크린 리더용 이름. 이미 패널 안에 있으면 framed={false} */
export function DealList({ label, framed = true, children }: { label: string; framed?: boolean; children: ReactNode }) {
  return (
    <ul aria-label={label} className={framed ? "panel lg:hidden" : "-mx-4 border-y border-line lg:hidden"}>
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

/** 제목 링크: 줄 높이는 그대로 두고 위아래 여백으로 터치 영역을 24px 이상으로 (WCAG 2.5.8) */
export const TITLE_LINK = "-my-1 block truncate py-1 hover:underline";

const toneCls = { up: "text-up", down: "text-down", muted: "text-muted", ink: "" } as const;

/** 한 행. title은 링크든 글이든 그대로 그린다 (단지 화면 링크는 DealItem) */
export function ListRow({ lead, title, value, change, changeTone = "muted", meta, extra, struck, dim }: {
  /** 맨 앞 (관심 단지 ★ 버튼 등) */
  lead?: ReactNode;
  title: ReactNode;
  /** 오른쪽 위 큰 값 (거래가·보증금·세대) */
  value?: ReactNode;
  /** 오른쪽 아래 변동 */
  change?: ReactNode;
  changeTone?: keyof typeof toneCls;
  /** 둘째 줄 왼쪽: 면적·층·위치·날짜 */
  meta: ReactNode;
  /** 셋째 줄: 배지·비교값 */
  extra?: ReactNode;
  /** 해제·정정된 거래 (줄 긋고 흐리게) */
  struck?: boolean;
  /** 흐리게만 (제외된 공고 등) */
  dim?: boolean;
}) {
  return (
    <li className={`flex gap-1 border-t border-line px-3 py-2.5 first:border-t-0 ${struck ? "text-muted line-through" : dim ? "text-muted" : ""}`}>
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0 truncate py-1 text-body font-medium">{title}</div>
          {value != null && <span className="mono shrink-0 text-body font-medium">{value}</span>}
        </div>
        <div className="flex items-baseline justify-between gap-3 text-meta">
          <span className="tnum min-w-0 truncate text-ink-2">{meta}</span>
          {change != null && <span className={`mono shrink-0 ${toneCls[changeTone]}`}>{change}</span>}
        </div>
        {extra != null && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">{extra}</div>}
      </div>
    </li>
  );
}

/** 거래 한 건: 제목이 단지 화면(area가 있으면 그 전용면적) 링크 */
export function DealItem({ aptSeq, name, area, fav, ...rest }: {
  aptSeq: string;
  name: string;
  area?: number | null;
  /** 주면 앞에 관심 단지 ★ 버튼 (true = 이미 관심 단지) */
  fav?: boolean;
} & Omit<Parameters<typeof ListRow>[0], "lead" | "title">) {
  return (
    <ListRow
      {...rest}
      lead={fav != null ? <FavButton aptSeq={aptSeq} on={fav} name={name} /> : undefined}
      title={<Link href={`/complex/${encodeURIComponent(aptSeq)}${area == null ? "" : `?area=${area}`}`} className={TITLE_LINK}>{name}</Link>}
    />
  );
}
