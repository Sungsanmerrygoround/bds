import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FONT } from "./styles";

const APP = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !e.name.endsWith(".test.ts") ? [p] : [];
  });
}

describe("글자 크기 토큰", () => {
  it("globals.css의 --text-* 값과 FONT가 같다", () => {
    const css = readFileSync(join(APP, "globals.css"), "utf8");
    const tokens = Object.fromEntries([...css.matchAll(/--text-([a-z]+):\s*(\d+)px/g)].map((m) => [m[1], Number(m[2])]));
    expect(tokens).toEqual(FONT);
  });

  it("화면 코드에 단계 밖 글자 크기(임의 px, Tailwind 기본 크기, 숫자 fontSize)가 없다", () => {
    const bad = sources(APP).flatMap((f) => {
      const src = readFileSync(f, "utf8");
      const hits = [
        ...src.matchAll(/\btext-\[\d+(?:\.\d+)?px\]/g),
        ...src.matchAll(/\btext-(?:xs|sm|base|lg|[2-9]?xl)\b/g),
        ...src.matchAll(/fontSize(?:=\{|:\s*)\d/g),
      ];
      return hits.map((m) => `${f.slice(APP.length + 1)}: ${m[0]}`);
    });
    expect(bad).toEqual([]);
  });
});
