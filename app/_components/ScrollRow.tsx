"use client";

import { useEffect, useRef, type ComponentProps } from "react";

/**
 * 가로로 넘치는 줄(.scroll-row)에 data-fade="start end"를 붙인다.
 * 스크롤바는 CSS에서 숨기고, 더 볼 것이 있는 쪽 끝만 흐리게 해 '더 있다'를 알린다.
 */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const fade = [el.scrollLeft > 1 && "start", el.scrollLeft < max - 1 && "end"].filter(Boolean).join(" ");
      if (fade) el.dataset.fade = fade;
      else delete el.dataset.fade;
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // 줄 폭뿐 아니라 항목 폭(글꼴 로딩 등)이 바뀌어도 다시 잰다
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);
  return ref;
}

/** 서버 컴포넌트에서 쓰는 가로 스크롤 줄 */
export function ScrollRow({ className = "", ...rest }: ComponentProps<"div">) {
  const ref = useScrollFade<HTMLDivElement>();
  return <div ref={ref} className={`scroll-row ${className}`} {...rest} />;
}
