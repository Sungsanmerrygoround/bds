"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useScrollFade } from "./ScrollRow";

const LINKS = [
  { href: "/", label: "추이" },
  { href: "/new", label: "새 신고" },
  { href: "/compare", label: "지역 비교" },
  { href: "/rank", label: "순위" },
  { href: "/renewal", label: "전세 갱신" },
  { href: "/rent", label: "월세" },
  { href: "/events", label: "신고가·하락" },
  { href: "/complex", label: "단지" },
  { href: "/vs", label: "단지 비교" },
  { href: "/supply", label: "입주 물량" },
  { href: "/watch", label: "★ 관심" },
] as const;

export function NavLinks() {
  const path = usePathname();
  const ref = useScrollFade<HTMLElement>();
  // 좁은 화면에서 지금 화면의 탭이 오른쪽 밖에 있으면(★ 관심 등) 보이게 가로로만 스크롤
  useEffect(() => {
    const nav = ref.current;
    const cur = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nav || !cur) return;
    const n = nav.getBoundingClientRect(), c = cur.getBoundingClientRect();
    if (c.left < n.left || c.right > n.right) nav.scrollBy({ left: c.left - n.left - (n.width - c.width) / 2 });
  }, [path, ref]);
  return (
    <nav ref={ref} aria-label="주요 화면" className="scroll-row -mx-4 flex w-[calc(100%+2rem)] gap-1 px-2 text-body sm:mx-0 sm:w-auto sm:px-0">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-11 shrink-0 items-center whitespace-nowrap px-3 sm:rounded sm:px-3.5 ${active ? "font-semibold text-ink shadow-[inset_0_-2px_0_var(--series-1)] sm:bg-raised sm:shadow-none" : "text-ink-2 hover:bg-wash"}`}
          >
            {l.label}
            <PendingBar />
          </Link>
        );
      })}
    </nav>
  );
}

/** 메뉴를 누른 뒤 새 화면이 올 때까지 그 메뉴 아래에 깜박이는 줄 (Link 안에서만 동작) */
function PendingBar() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 animate-pulse rounded-full bg-s2" />;
}
