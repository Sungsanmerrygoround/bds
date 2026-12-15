# BDS — 아파트 실거래·입주물량 대시보드

관심 지역(영통, 평촌·범계, 구성남, 강동)의 국토부 매매·전월세 실거래와 청약홈 입주 물량을 Supabase에 모아 보여 준다.
보조 데이터: 한국은행 금리(ECOS), 한국부동산원 주간 매매·전세 지수(R-ONE), 공동주택 단지 기본정보(K-apt).

- `ingest/` 수집 스크립트 (`npm run ingest -- backfill | daily | supply | refresh | rates | index | kapt | repeat | check`)
  - `run.ts` 진입점(인자는 `args.ts`), 작업별 실행은 `jobs/`, API별 호출·응답 파싱은 `molit.ts`·`applyhome.ts`·`ecos.ts`·`reb.ts`·`kapt.ts`
- `supabase/migrations/` 스키마·집계 함수 (`npm run db:push`로 적용, `-- --dry-run`으로 미리 보기)
- `app/` 대시보드 (Next.js, 인증 없음. DB 키는 서버에서만 사용)
  - `/` 추이(+전고점 대비, 부동산원 주간 지수, 금리) · `/compare` 지역 비교(+전고점 대비, 주간 매매지수. 지역이 많으면 5곳까지 골라서) · `/rank` 단지 순위(세대수·회전율·전세가율·갭) · `/renewal` 전세 갱신(+금리)
  - `/new` 새로 신고된 거래(수집에서 처음 본 날 기준, 직전 거래 대비. `?fav=1`은 관심 단지만 — 알림 대신 이 주소를 즐겨찾기) · `/rent` 월세(월세 비중, 전월세 전환율)
  - `/events` 신고가·하락(미등기 표시) · `/events/cancelled` 해제된 거래(계약 당시 신고가였던 해제) · `/complex` 단지 · `/vs` 단지 비교(A·B 1:1, 전용면적은 따로 고름. 여러 단지는 `/complex/compare`) · `/supply` 입주 물량(+입주 전후 전세, 직접 입력한 입주·이주)
  - `/watch` 관심 단지: ★로 저장, 로그인 없이 브라우저 쿠키(`bds_fav`)에 기기별로 보관
  - 넓은 화면은 왼쪽 필터 레일, 좁은 화면(1024px 미만)은 요약 칩 + 바텀시트
- `lib/` 순수 로직(기간·면적 구간·차트 경로·순위 지표)과 서버 전용 DB 조회(`queries/`, 영역별 파일)
  - 화면 공통 부품은 `app/_components/ui.tsx`(단지 링크·빈 행·표로 보기 등), 입력칸·버튼 모양은 `styles.ts`
- `scripts/verify/` 브라우저 화면 검사 도구(운영과 픽셀 비교, e2e 등 — 앱과 의존성 분리, 사용법은 그 폴더 README)

## 조회 캐시

화면의 DB 조회 결과는 Vercel 데이터 캐시에 둔다(`lib/queries/cache.ts`의 `cached`, 1시간). 수집이 끝나면 GitHub Actions가
`POST /api/revalidate`(헤더 `Authorization: Bearer <REVALIDATE_SECRET>`)를 불러 캐시를 비우므로, 수집 직후에도 새 데이터가 보인다.
이 호출이 없거나 실패해도 1시간이 지나면 다음 요청이 이전 결과를 바로 받고 뒤에서 새로 조회한다.
DB를 직접 고친 뒤(예: `manual_supply` 입력) 바로 보려면 같은 주소를 직접 부르면 된다.

## 집계 기준

- 전세 중위가는 **갱신 계약을 뺀 값**이 기본이다(추이·순위·관심 단지·단지·단지 비교·입주 전후 전세). 갱신은 종전 보증금에 묶여 지금 시세보다
  낮게 찍히고, 최근에는 전세 계약의 절반쯤이 갱신이다. 계약 구분이 없는 행(구분 신고 이전 등)은 신규로 본다. 추이 화면에서 `전세 기준 → 전체`로
  갱신 포함 값을 볼 수 있다.
- 전월세 전환율 = 월세 × 12 ÷ (기준 전세 − 월세 보증금). 기준 전세는 같은 단지·같은 전용면적의 계약일 전후 90일 전세(갱신 제외) 중위.
- '새로 신고된 거래'는 `first_seen_at`(수집에서 처음 본 시각) 기준이다. 5년치를 한꺼번에 받은 2026-09-28 이전은 새 신고로 보지 않는다.

## 입주 물량 직접 입력

청약홈 공고에 안 잡히는 입주(재건축 조합원분 등)와 재건축·재개발 이주는 `manual_supply` 표에 직접 넣는다(Supabase SQL Editor).
`kind`가 `입주`면 입주 세대 합계와 차트에 더해지고, `이주`면 차트에서 0 아래 막대로 따로 나온다(전세 수요). 둘 다 입주 물량 목록에 '직접 입력'으로 표시된다.

```sql
-- region_id는 regions 표의 id (select id, sigungu_name from regions)
insert into manual_supply (region_id, name, ym, households, kind, note)
values (1, '○○주공 재건축 이주', '202705', 1200, '이주', '관리처분 인가 기준');
```

## DB 백업 (이 PC)

Supabase 무료 플랜은 자동 백업이 없다. 거래는 API에서 다시 받을 수 있지만 '처음 본 시각'(새 신고)·신고가 판정 이력·직접 입력한 값은 다시 만들 수 없어 따로 받아 둔다.

- `npm run db:backup` → `backups/<시각>/`에 표마다 CSV.gz + `manifest.json` (약 6MB, 10초). 최근 8개만 남긴다.
  표 구조는 마이그레이션에 있으므로 데이터만 담고, 거래의 원본 응답(`raw`)은 뺀다(`--with-raw`로 포함).
  `backups/`는 git에서 빠지고 OneDrive가 클라우드로 동기화한다. 다른 곳에 두려면 `BACKUP_DIR`.
- `npm run db:verify-backup` → 가장 최근 백업을 메모리 Postgres(PGlite, 마이그레이션 적용)에 실제로 복원해 행 수를 대조한다.
- 자동 실행: `powershell -ExecutionPolicy Bypass -File scripts\backup-task-install.ps1`로 작업 스케줄러에 등록한다.
  매일 12:30(꺼져 있었으면 켜진 뒤)에 돌지만 최근 백업이 6일 안이면 건너뛰므로 사실상 주 1회이고, 새 백업은 바로 복원 검증한다.
  기록은 `backups/backup.log`. 지우기: `Unregister-ScheduledTask -TaskName "BDS DB backup" -Confirm:$false`
- 복원: 새 Postgres(새 Supabase 프로젝트 등)에 `npx supabase db push --db-url <대상>`으로 마이그레이션을 적용한 뒤
  `npm run db:restore -- backups/<시각> --target <대상 주소> --yes`. 대상의 같은 표를 모두 비우고 채운다
  (운영 DB 주소면 `--force-production` 없이는 거절).

## 수집 점검

매일 수집 뒤 `npm run ingest -- check`가 '성공했는데 이상한' 경우를 찾는다. 메일은 보내지 않고(실패로 끝내지 않음),
GitHub Actions 실행 화면에 경고(노란 주석)로만 남는다. 로컬에서 `npm run ingest -- check`로 바로 볼 수도 있다.

- 신고가 끝난 달(2달 전)의 시군구별 매매·전월세가 직전 6개월 중위의 15% 미만 (5년치에서 가장 크게 빠진 달이 18.6%)
- 10일이 지났는데 지난달 거래가 0건
- 최근 수집에서 한 시군구·달의 거래가 10건 넘게 응답에서 사라졌거나, 20% 넘게 사라져 반영을 건너뜀
- 부동산원 주간 지수가 14일, 금리가 3개월보다 오래됨

## 같은 단지 반복 거래 지수

추이 화면의 '같은 단지 가격 지수'는 매일 수집 뒤 `npm run ingest -- repeat`가 계산해 `repeat_index_monthly`에 저장한 값이다
(DB 안 거래만 쓰고 외부 호출 없음, 약 10초). 같은 단지·같은 전용면적의 직전 거래 대비 변화로 만든 BMN 지수라
중위가의 구성 효과(비싼 단지가 많이 팔린 달)가 빠진다. 설계와 부동산원 비교는 `docs/design/repeat-sales-index.md`,
운영 반영 전 확인은 `npx tsx scripts/repeat-index-check.ts`(최근 백업을 PGlite에 복원해 계산·비교, 수십 분 걸림).

## 데이터 범위와 용량

송파는 2026-10-11 DB 용량 때문에 뺐다(전월세 행의 1/3). 다시 넣는 방법은 `supabase/migrations/20261011000015_drop_songpa.sql` 주석 참고.
DB가 다시 한도에 가까워지면 거래 행의 원본 응답(`raw`, 약 130MB, 화면에서 안 씀)을 비우는 것이 다음 순서.

운영(클라우드) DB는 매매·전월세를 2021년 10월부터 5년치만 보관한다(Supabase 무료 한도 500MB 안). 더 긴 기간과 수도권 전체는 아래 로컬 DB에서 본다. 과거 달을 더 받으려면
`npm run ingest -- backfill --from YYYYMM --to YYYYMM`. 새로 받는 거래는 원본 응답(`raw`)을 저장하지 않는다.

## 수도권 로컬 DB (이 PC)

서울·인천·경기 시군구 83곳 전체와 API가 주는 전 기간(매매 2006년 1월~, 전월세 2011년 1월~)은 무료 클라우드 DB에 들어가지 않아
이 PC의 로컬 Supabase(Docker)에 받는다. 클라우드와 배포 사이트는 관심 지역 5곳·5년치 그대로다.

- 지역은 `regions.is_active`로 켠다. 마이그레이션은 새 지역을 꺼진 채로 넣고, `localdb:start`가 로컬에서만 모두 켠다(로컬 주소가 아니면 멈춤).
- 지역 코드는 현재 코드만 쓴다. API가 과거 계약월도 새 코드로 주므로(옛 부천·화성·인천 중구 코드는 과거 달도 0건) 따로 이을 필요가 없다.

1. Docker Desktop을 켠다(BIOS에서 CPU 가상화가 켜져 있어야 한다).
2. `npm run localdb:start`: 로컬 Supabase를 띄우고 `.env.localdb`를 만든다. 끌 때는 `npm run localdb:stop`(데이터는 남는다).
3. 과거 자료 받기. 최근 달부터 모든 지역을 받고, API 하루 호출 한도에 걸려 멈추면 다음 날 같은 명령으로 이어 받는다(`--resume`: 이미 받은 지역·달은 건너뜀).
   - `npm run ingest:localdb -- backfill --from 200601 --to YYYYMM --kind trade --resume`
   - `npm run ingest:localdb -- backfill --from 200601 --to YYYYMM --kind rent --resume`
4. 매일 자동: `powershell -ExecutionPolicy Bypass -File scripts\localdb-task-install.ps1`로 작업 스케줄러에 등록한다.
   매일 08:00(꺼져 있었으면 켜진 뒤)에 Docker·로컬 Supabase를 켜고 `daily` → 매매·전월세 백필 이어 받기 순으로 돈다. 백필이 모두 끝난 뒤부터는 이어서 `index`(부동산원 주간 지수, 군 5곳은 지수 없음) · `supply` · `kapt` · `repeat`도 받는다. 기록은 `logs/localdb.log`.
   지우기: `Unregister-ScheduledTask -TaskName "BDS local DB ingest" -Confirm:$false`
5. `npm run dev:localdb` → http://localhost:3001 (클라우드를 보는 `npm run dev`의 3000번과 같이 띄울 수 있다. 기간에 10년·전체가 추가된다)

## 배포

https://bds-black.vercel.app — Vercel(`hj20/bds`, 함수 지역 서울 `icn1`). `main`에 push하면 자동 배포된다.
Vercel 환경변수: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REVALIDATE_SECRET`(GitHub Secret과 같은 값).
`main`에 push하면 `.github/workflows/ci.yml`이 타입 검사·테스트·린트를 돌린다(실패하면 메일).

## 로컬 실행

1. `.env.example`을 `.env.local`로 복사하고 값을 채운다.
2. `npm ci` → `npm run dev` → http://localhost:3000
3. 점검: `npx tsx scripts/check-db.ts`, 테스트: `npm test`

## 자동 수집 (GitHub Actions)

`.github/workflows/ingest.yml`이 실행하는 작업:

| 언제 (KST) | 작업 |
|---|---|
| 매일 07:10 | `daily` 실거래 최근 3개월 + 신고가·하락 판단, `index` 부동산원 주간 지수(목요일 발표) |
| 월요일 07:40 | `supply` 입주 물량, `refresh` 3~8개월 전 매매 재수집(등기일 반영), `rates` 금리, `kapt` K-apt 단지 기본정보 |

저장소 Settings → Secrets and variables → Actions에 다음을 등록해야 한다.

| 이름 | 값 |
|---|---|
| `DATA_GO_KR_SERVICE_KEY` | 공공데이터포털 인증키 (Decoding) |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role 키 |
| `ECOS_API_KEY` | 한국은행 ECOS 인증키 (`rates`) |
| `REB_API_KEY` | 한국부동산원 R-ONE 인증키 (`index`) |
| `REVALIDATE_SECRET` | 수집 후 대시보드 캐시 비우기용 임의 문자열 (Vercel에도 같은 값. 없으면 캐시가 1시간 뒤에 갱신될 뿐) |

주 작업이 실패하면 20분 뒤 한 번 더 실행한다. 월요일 실행은 워크플로를 다시 켜 두어, 공개 저장소에 60일 동안 커밋이 없어도
예약 실행이 꺼지지 않게 한다. 비정상 종료로 `running`에 남은 수집 기록은 다음 실행이 닫는다.

`SUPABASE_DB_URL`은 마이그레이션용이라 등록하지 않는다. Actions 탭에서 `ingest` → Run workflow로 수동 실행할 수 있다.


## 단지 기본정보 짝짓기 (K-apt)

K-apt 단지마다 받은 정보를 `kapt_complexes`에 바로 저장하고(없는 단지·60일 지난 단지만 다시 받음), 이 캐시로
실거래 단지(`apt_seq`)와 K-apt 단지를 같은 법정동 + 지번 → 같은 법정동 안 이름 순으로 짝지어 `complex_info`에 쓴다(`ingest/kapt.ts`).
K-apt API는 가끔 수십 번 호출 뒤 한동안 오류(04)를 내는데, 그러면 받기를 멈추고 다음 실행이 이어 받는다.
K-apt는 의무관리 대상(대략 150세대 이상)만 있어 소규모 단지는 짝이 없다. `npm run ingest -- kapt --dry`로 매칭률과
짝 없는 단지(최근 거래 많은 순)를 볼 수 있고, 틀리거나 못 찾은 단지는 `complex_kapt_override`에 직접 넣는다
(`kapt_code`가 null이면 짝 없음으로 확정).
