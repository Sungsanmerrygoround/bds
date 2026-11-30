-- =========================================================
-- 설계: docs/design/repeat-sales-index.md (2026-11-30 승인)
--
-- 같은 단지 반복 거래 지수 (repeat-sales)
-- 중위가는 그달 어떤 단지가 많이 팔렸는지(구성)에 따라 튄다. 같은 단지·같은 전용면적의
-- 이전 거래 대비 가격 변화만 모아 지수를 만들면 구성 효과가 빠진다.
-- 실거래 공개 자료에는 호수가 없어 '같은 집'이 아니라 '같은 단지·같은 전용면적(0.1㎡)'을 한 칸으로 본다.
-- =========================================================

-- 거래 쌍: 각 거래(이번 달)를 같은 칸의 '가장 최근 이전 달' 중위가와 짝짓는다.
--   * 같은 달끼리는 짝짓지 않는다 (시간 더미가 같아 정보가 없다)
--   * 이전 달이 36개월보다 오래되면 버린다 (노후·리모델링 등 단지 자체 변화가 섞인다)
--   * 해제·정정, 직거래(가족 간 거래 등 시세와 먼 값), 계약 180일이 지나도 미등기인 거래는 뺀다
--   * 기준(이전 달)도 같은 조건을 거친 거래의 중위가
-- 지수 계산(BMN 회귀)은 수집 작업(ingest/jobs/repeat-index.ts, lib/repeatIndex.ts)이 하고 repeat_index_monthly에 쓴다.
create function repeat_sale_pairs(p_group_id int, p_area_band smallint, p_from char(6))
returns table (apt_seq text, area_type numeric, ym_prev char(6), ym char(6), log_ratio float8)
language sql stable as $$
  with t as (
    select a.apt_seq, a.area_type, a.deal_ymd, a.price_man
    from apt_trades a
    where a.region_id in (select id from regions where group_id = p_group_id)
      and a.area_band is not null
      and (p_area_band is null or a.area_band = p_area_band) -- 전용면적이 같으면 면적대도 같다
      and not a.is_cancelled and a.missing_since is null
      and a.is_direct is not true
      and not (a.rgst_date is null and a.deal_date < current_date - 180)
  ),
  cell as (
    select t.apt_seq, t.area_type, t.deal_ymd as ym,
           percentile_cont(0.5) within group (order by t.price_man) as med
    from t
    group by t.apt_seq, t.area_type, t.deal_ymd
  ),
  ref as (
    select c.apt_seq, c.area_type, c.ym,
           lag(c.ym) over w as ym_prev, lag(c.med) over w as med_prev
    from cell c
    window w as (partition by c.apt_seq, c.area_type order by c.ym)
  )
  select t.apt_seq, t.area_type, r.ym_prev, t.deal_ymd, ln(t.price_man / r.med_prev)
  from t
  join ref r on r.apt_seq = t.apt_seq and r.area_type = t.area_type and r.ym = t.deal_ymd
  where r.ym_prev is not null
    and t.deal_ymd >= p_from
    and (left(t.deal_ymd, 4)::int * 12 + right(t.deal_ymd, 2)::int)
      - (left(r.ym_prev, 4)::int * 12 + right(r.ym_prev, 2)::int) <= 36
$$;

-- 수집 작업이 받는 형태: (이전 달, 이번 달)마다 로그 변화율 배열. 쌍이 수만 개라도 행은 천여 개라
-- PostgREST 1000행 제한 안에서 몇 쪽이면 끝나고, 정렬이 고정돼 나눠 받아도 안전하다.
create function repeat_sale_pair_groups(p_group_id int, p_area_band smallint, p_from char(6))
returns table (ym_prev char(6), ym char(6), log_ratios float8[])
language sql stable as $$
  select p.ym_prev, p.ym, array_agg(p.log_ratio order by p.log_ratio)
  from repeat_sale_pairs(p_group_id, p_area_band, p_from) p
  group by p.ym_prev, p.ym
  order by p.ym, p.ym_prev
$$;

-- 계산 결과. method는 비교용으로 두 방식(bmn = BMN 회귀, chain = 중위 변화율 연쇄)을 담을 수 있게 했고, 화면은 bmn만 쓴다.
create table repeat_index_monthly (
  group_id    int      not null references region_groups(id),
  area_band   smallint not null default 0,  -- 0 = 전체 면적 (기본 키라 null 대신 0)
  method      text     not null check (method in ('bmn', 'chain')),
  ym          char(6)  not null,
  value       numeric(8,3),                 -- 첫 달 = 100. 표본이 모자란 달은 null
  pairs       int      not null,            -- 그달에 끝나는 거래 쌍 수
  computed_at timestamptz not null default now(),
  primary key (group_id, area_band, method, ym)
);
alter table repeat_index_monthly enable row level security;

revoke execute on function repeat_sale_pairs(int, smallint, char)       from public, anon, authenticated;
revoke execute on function repeat_sale_pair_groups(int, smallint, char) from public, anon, authenticated;
