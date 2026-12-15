-- =========================================================
-- 수도권 전체 시군구 + 지역은 시군구 단위 (2026-12-14 결정)
--   - 그룹 하나 = 시군구 하나. 그룹 이름은 시군구 이름(예: '수원시 영통구', '서울 강동구').
--     화면·집계 함수는 그대로 group_id로 동작한다.
--   - 구성남(수정구+중원구) 그룹을 나누고, 수정구의 창곡동(위례) 제외를 없앤다 (시군구 전체 기준).
--     클라우드는 이 마이그레이션 뒤 수정구를 다시 받아 창곡동을 채운다:
--       npm run ingest -- backfill --lawd 41131 --from 202110 --to <이번 달>
--   - 서울·인천·경기 시군구를 모두 넣되 새로 넣는 곳은 is_active=false.
--     클라우드(무료 DB 500MB)는 지금의 5곳만 수집하고, 로컬 DB에서만 모두 켠다 (README '수도권 로컬 DB').
--   - 지역 코드는 실거래 API 기준 현재 코드. API는 과거 계약월도 새 코드로 다시 매겨 두어
--     (2026-12-14 실측: 부천 41190·화성 41590·인천 중구 28110 등 옛 코드는 과거 달도 0건)
--     새 코드 하나로 2006년부터 받을 수 있다.
-- =========================================================

-- ---------- 기존 지역: 그룹 이름을 시군구 이름으로, 구성남 나누기 ----------

update region_groups g set name = r.sigungu_name
from regions r
where r.group_id = g.id and r.lawd_cd in ('41117', '41173', '41131', '11740');

insert into region_groups (name, sort_order) values ('성남시 중원구', 0);
update regions set group_id = (select id from region_groups where name = '성남시 중원구')
where lawd_cd = '41133';

update regions set exclude_dongs = '{}' where lawd_cd = '41131';

-- ---------- 수도권 시군구 ----------

create temporary table capital_area (sigungu_name text, lawd_cd char(5), patterns text[]) on commit drop;

-- 청약홈 주소 매칭 패턴: 서울·인천은 시도 표기 3가지, 경기는 '시 구' 또는 '경기도 시'.
-- 광주시는 광주광역시와 섞이지 않게 '경기도 광주시'만.
insert into capital_area (sigungu_name, lawd_cd, patterns)
select '서울 ' || n, c, array['서울특별시 ' || n, '서울시 ' || n, '서울 ' || n]
from (values
  ('11110', '종로구'), ('11140', '중구'), ('11170', '용산구'), ('11200', '성동구'), ('11215', '광진구'),
  ('11230', '동대문구'), ('11260', '중랑구'), ('11290', '성북구'), ('11305', '강북구'), ('11320', '도봉구'),
  ('11350', '노원구'), ('11380', '은평구'), ('11410', '서대문구'), ('11440', '마포구'), ('11470', '양천구'),
  ('11500', '강서구'), ('11530', '구로구'), ('11545', '금천구'), ('11560', '영등포구'), ('11590', '동작구'),
  ('11620', '관악구'), ('11650', '서초구'), ('11680', '강남구'), ('11710', '송파구'), ('11740', '강동구')
) as v(c, n)
union all
select '인천 ' || n, c, array['인천광역시 ' || n, '인천시 ' || n, '인천 ' || n]
from (values
  ('28125', '제물포구'), ('28155', '영종구'), ('28177', '미추홀구'), ('28185', '연수구'), ('28200', '남동구'),
  ('28237', '부평구'), ('28245', '계양구'), ('28275', '서해구'), ('28290', '검단구'), ('28710', '강화군'), ('28720', '옹진군')
) as v(c, n)
union all
select n, c, case when n like '% %' then array[n] else array['경기도 ' || n, '경기 ' || n] end
from (values
  ('41111', '수원시 장안구'), ('41113', '수원시 권선구'), ('41115', '수원시 팔달구'), ('41117', '수원시 영통구'),
  ('41131', '성남시 수정구'), ('41133', '성남시 중원구'), ('41135', '성남시 분당구'), ('41150', '의정부시'),
  ('41171', '안양시 만안구'), ('41173', '안양시 동안구'), ('41192', '부천시 원미구'), ('41194', '부천시 소사구'),
  ('41196', '부천시 오정구'), ('41210', '광명시'), ('41220', '평택시'), ('41250', '동두천시'),
  ('41271', '안산시 상록구'), ('41273', '안산시 단원구'), ('41281', '고양시 덕양구'), ('41285', '고양시 일산동구'),
  ('41287', '고양시 일산서구'), ('41290', '과천시'), ('41310', '구리시'), ('41360', '남양주시'),
  ('41370', '오산시'), ('41390', '시흥시'), ('41410', '군포시'), ('41430', '의왕시'),
  ('41450', '하남시'), ('41461', '용인시 처인구'), ('41463', '용인시 기흥구'), ('41465', '용인시 수지구'),
  ('41480', '파주시'), ('41500', '이천시'), ('41550', '안성시'), ('41570', '김포시'),
  ('41591', '화성시 만세구'), ('41593', '화성시 효행구'), ('41595', '화성시 병점구'), ('41597', '화성시 동탄구'),
  ('41610', '광주시'), ('41630', '양주시'), ('41650', '포천시'), ('41670', '여주시'),
  ('41800', '연천군'), ('41820', '가평군'), ('41830', '양평군')
) as v(c, n);

-- 송파(11710)는 2026-10-11 용량 때문에 지웠다가 여기서 꺼진 상태로 다시 들어간다 (로컬에서만 켬).
insert into region_groups (name, sort_order)
select a.sigungu_name, 0 from capital_area a
where not exists (select 1 from regions r where r.lawd_cd = a.lawd_cd);

insert into regions (group_id, sigungu_name, lawd_cd, supply_address_patterns, is_active)
select g.id, a.sigungu_name, a.lawd_cd, a.patterns, false
from capital_area a
join region_groups g on g.name = a.sigungu_name
where not exists (select 1 from regions r where r.lawd_cd = a.lawd_cd);

-- 정렬: 지역 코드 순 (11 서울 → 28 인천 → 41 경기)
with ordered as (
  select r.id, row_number() over (order by r.lawd_cd) as n from regions r
)
update regions r set sort_order = o.n from ordered o where o.id = r.id;

update region_groups g set sort_order = r.sort_order from regions r where r.group_id = g.id;
