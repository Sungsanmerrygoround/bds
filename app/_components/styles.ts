// 여러 화면이 같이 쓰는 입력칸·버튼 모양.
// "use client" 파일(Filters 등)에서 내보낸 문자열은 서버 컴포넌트에서 문자열로 쓸 수 없어(클라이언트 참조가 된다) 따로 둔다.

/** 글자 크기 6단계(px). globals.css의 --text-* 토큰과 같은 값 — SVG 차트의 fontSize·태그 폭 계산에 쓴다 */
export const FONT = { caption: 11, meta: 13, body: 15, title: 18, stat: 28, hero: 40 } as const;

export const inputCls = "min-h-10 rounded border border-line bg-surface-2 px-2.5 text-body text-ink";

/** 테두리만 있는 링크 버튼 (단지 비교 등) */
export const outlineLinkCls = "flex min-h-10 items-center rounded border border-line px-3 text-body text-ink-2 hover:bg-wash";
