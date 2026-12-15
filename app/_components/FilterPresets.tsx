// 여러 화면이 똑같이 쓰는 필터 조합 (서버 컴포넌트에서 바로 쓴다). 고르는 값의 URL 이름(g·band·range/from/to)이 화면마다 같아야
// 화면을 옮겨 다녀도 조건이 유지되므로 한곳에서 만든다.
import { OptionList, ParamSelect, RangeList } from "./Filters";
import { BAND_OPTIONS, bandValue, type AreaBand } from "@/lib/area";
import { isManyGroups } from "@/lib/groups";
import { groupOptions, groupValue } from "@/lib/params";
import { currentYm, type MonthRange } from "@/lib/range";

type Group = { id: number; name: string; regions: { sido: string }[] };

/** 왼쪽 필터 레일: 전용면적 (전체 + 구간) */
export function BandOptions({ band }: { band: AreaBand | null }) {
  return <OptionList label="전용면적" param="band" value={bandValue(band)} cols={4} options={BAND_OPTIONS} />;
}

/** 왼쪽 필터 레일: 지역 (전체 + 시군구). 지역이 많으면 시도별로 묶은 선택 상자 */
export function GroupOptions({ groups, groupId }: { groups: Group[]; groupId: number | null | undefined }) {
  if (isManyGroups(groups)) return <ParamSelect label="지역" param="g" value={groupValue(groupId)} options={groupOptions(groups)} wide />;
  return <OptionList label="지역" param="g" value={groupValue(groupId)} cols={2} options={groupOptions(groups)} />;
}

/** 목록 화면 위쪽 필터 줄: 지역 선택 상자 */
export function GroupSelect({ groups, groupId }: { groups: Group[]; groupId: number | null }) {
  return <ParamSelect label="지역" param="g" value={groupValue(groupId)} options={groupOptions(groups)} />;
}

/** 왼쪽 필터 레일: 기간 (프리셋 + 직접 지정, 이번 달까지) */
export function PeriodOptions({ range }: { range: MonthRange }) {
  return <RangeList rangeKey={range.key} from={range.from} to={range.to} max={currentYm()} />;
}
