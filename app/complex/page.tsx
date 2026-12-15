import type { Metadata } from "next";
import Link from "next/link";
import { DealEmpty, DealItem, DealList } from "../_components/DealList";
import { inputCls, outlineLinkCls } from "../_components/styles";
import { ComplexLink, EmptyRow } from "../_components/ui";
import { getFavorites } from "@/lib/favorites";
import { shortDate, shortPlace } from "@/lib/format";
import { findGroup, searchParam } from "@/lib/params";
import { getGroups, searchComplexes } from "@/lib/queries";

export const metadata: Metadata = { title: "단지 찾기" };

export default async function ComplexSearchPage({ searchParams }: PageProps<"/complex">) {
  const sp = await searchParams;
  const q = searchParam(sp.q);
  const [groups, favs] = await Promise.all([getGroups(), getFavorites()]);
  const groupId = findGroup(groups, sp.g)?.id ?? null;
  const rows = await searchComplexes(q, groupId);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title font-semibold">단지</h1>
        <Link href="/complex/compare" className={outlineLinkCls}>여러 단지 비교</Link>
      </div>
      <form className="panel mb-4 flex flex-wrap items-end gap-3 px-4 py-3" action="/complex">
        <label className="block">
          <span className="cap mb-1 block">단지명</span>
          <input name="q" defaultValue={q} placeholder="예: 고덕아르테온" className={`${inputCls} w-56`} />
        </label>
        <label className="block">
          <span className="cap mb-1 block">지역</span>
          <select name="g" defaultValue={groupId ? String(groupId) : ""} className={inputCls}>
            <option value="">전체</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <button className="min-h-10 rounded bg-s1 px-4 text-body font-semibold text-page">검색</button>
      </form>

      <p className="mb-2 text-body text-ink-2">
        {q ? `'${q}' 검색 결과` : "최근 12개월 매매가 많은 순"} {rows.length}개{rows.length >= 100 && " (상위 100개)"}
      </p>
      <DealList label="단지 목록">
        {rows.map((r) => (
          <DealItem
            key={r.apt_seq}
            aptSeq={r.apt_seq}
            name={r.apt_nm}
            fav={favs.includes(r.apt_seq)}
            value={`${r.trades_12m}건`}
            change="12개월 매매"
            meta={<>{shortPlace(r.sigungu_name, r.umd_nm)} · {r.build_year ?? "-"}년{r.last_deal_date && ` · 마지막 ${shortDate(r.last_deal_date)}`}</>}
          />
        ))}
        {rows.length === 0 && <DealEmpty>검색 결과가 없습니다.</DealEmpty>}
      </DealList>
      <div className="panel hidden overflow-x-auto lg:block">
        <table className="mono w-full min-w-[560px] text-meta">
          <thead className="text-meta text-muted">
            <tr className="text-right">
              <th className="px-3 py-2 text-left font-normal">단지</th>
              <th className="px-3 text-left font-normal">위치</th>
              <th className="px-3 font-normal">준공</th>
              <th className="px-3 font-normal">최근 12개월 매매</th>
              <th className="px-3 font-normal">마지막 거래</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.apt_seq} className="border-t border-line text-right hover:bg-wash">
                <td className="px-3 py-2 text-left font-sans">
                  <ComplexLink aptSeq={r.apt_seq} name={r.apt_nm} fav={favs.includes(r.apt_seq)} />
                </td>
                <td className="px-3 text-left font-sans text-ink-2">{r.sigungu_name} {r.umd_nm}</td>
                <td className="px-3">{r.build_year ?? "-"}</td>
                <td className="px-3">{r.trades_12m}건</td>
                <td className="px-3 text-ink-2">{r.last_deal_date ?? "-"}</td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={5}>검색 결과가 없습니다.</EmptyRow>}
          </tbody>
        </table>
      </div>
    </>
  );
}
