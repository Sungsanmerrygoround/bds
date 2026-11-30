-- 반복 거래 쌍: '오래된 미등기 제외'를 등기일이 공개되는 2023-01 계약부터만 적용.
-- 국토부 실거래 자료의 등기일(rgst_date)은 2023년 계약부터 채워져 2021~2022년 거래는 모두 비어 있다(운영 DB에서 100%).
-- 22번은 이 거래들을 모두 미등기로 보고 빼서 지수가 2023년부터만 나왔다. 함수 본문은 그 한 줄만 다르다.
create or replace function repeat_sale_pairs(p_group_id int, p_area_band smallint, p_from char(6))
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
      and not (a.rgst_date is null and a.deal_date >= date '2023-01-01' and a.deal_date < current_date - 180)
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

revoke execute on function repeat_sale_pairs(int, smallint, char) from public, anon, authenticated;
