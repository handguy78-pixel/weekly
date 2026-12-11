# 설계 메모 — 경영지원팀 주간업무보고

## 1. 화면
| 파일 | 쓰는 사람 | 하는 일 |
|---|---|---|
| `public/index.html` | 팀원 (PC) | Google 로그인, 명단 확인, 가입 신청, 보고 쓰기(임시저장·제출), 지난주 계획 불러오기, 내가 쓴 보고 목록 |
| `public/leader.html` | 팀장 | 가입 신청 승인·거절, 주간 취합 탭(표·합치기·복사·CSV), 대시보드 탭(8주 현황) |

- 공통 파일: `style.css`(다크 대시보드), `app.js`(두 화면의 로직, `body[data-page]`로 구분), `firebase-config.js`
- 팀장도 자기 보고는 `index.html`에서 쓴다. 팀장이면 `index.html` 위에 '팀장 화면 열기' 띠가 보인다.
- 확인 창은 브라우저 기본 `confirm()` 대신 화면 안 확인 창(`askConfirm`)을 쓴다. (앱 안 브라우저·미리보기에서는 기본 확인 창이 자동 취소되어 버튼이 안 눌려 보이기 때문)

## 2. 데이터 (Firestore)
- `members/{소문자 이메일}`: `name` ← 팀원 명단. 콘솔 등록 또는 가입 신청 승인으로 생성.
- `admins/{uid}`: `role` ← 팀장. 콘솔에서만 등록.
- `joinRequests/{소문자 이메일}`: `email`, `name`, `uid`, `requestedAt`(서버 시각) ← 가입 신청.
- `reports/{uid}_{주차}`: `uid`, `email`, `name`, `week`, `done`, `plan`, `issue`, `status`, `updatedAt` ← 주간보고.
  - `week`는 그 주 월요일 `YYYY-MM-DD`. 예: `Ab12..._2026-12-07`
  - `status`는 `draft`(임시저장) 또는 `submitted`(제출). 각 칸 `done`·`plan`·`issue`는 2000자까지.
  - 화면의 '지난주 실적'=`done`, '이번 주 계획'=`plan`, '이슈·요청'=`issue`.

## 3. 자동화 (손으로 하던 일 → 화면이 대신)
1. 지난주 계획 불러오기: 7일 전 주차(`uid` + `week` 조건으로 검색)의 `plan`을 이번 주 `done` 칸에 초안으로 채운다.
2. 주차 계산: 월요일 날짜를 화면이 계산한다(내 컴퓨터의 연·월·일 기준, `toISOString()` 안 씀).
3. 팀장 취합: `week` + `status == 'submitted'`로 불러와 이름순 표, 제출·미제출·이슈 숫자, 한 번에 합친 글, 복사, CSV.
4. 미제출 판단: `members` 명단의 이메일과 제출된 보고의 이메일을 비교한다(이름 아님).
5. 대시보드: `week in [8주]` + `status == 'submitted'` 한 번으로 불러와 제출률·이슈 건수·막대그래프·사람별 표를 계산한다. 새로 저장하는 데이터는 없다.
6. 가입 신청: 신청 → 팀장 승인 시 `writeBatch`로 `members` 생성 + 신청 삭제. 팀원 화면은 `members` 문서를 `onSnapshot`으로 지켜보다가 생기면 새로고침한다.

## 4. 권한 (`firestore.rules`)
| 대상 | 읽기 | 쓰기 |
|---|---|---|
| 비로그인·이메일 미확인 | 없음 | 없음 |
| 로그인했지만 명단 밖 | 내 `members` 문서, 내 `joinRequests` | 내 `joinRequests`(이름 1~20자, 정해진 4칸, 서버 시각) 쓰기·지우기 |
| 팀원(명단 안) | 내 보고(임시저장 포함) | 내 보고 쓰기·고치기·지우기. `name`은 명단 그대로, `email`은 로그인 이메일 그대로 |
| 팀장(`admins`) | `members` 전체, `joinRequests` 전체, **제출된** 보고만 | `members` 새로 만들기(`name` 한 칸), `joinRequests` 지우기. 남의 보고는 못 고침 |
| 운영자(콘솔) | 전부 | `admins` 등록, `members` 이름 고치기·지우기 등 |

- `members`는 앱에서 고치거나 지울 수 없고, 새로 만들기는 팀장만 한다.
- 임시저장본은 팀장도 읽을 수 없다(규칙이 막는다. 화면에서 숨기는 것이 아니다).
- 이미 명단에 있는 사람은 가입 신청을 만들 수 없다.

## 5. 도구와 배포
- Firebase 웹 SDK(CDN, gstatic 모듈), Google 로그인(팝업), Cloud Firestore, Firebase Hosting
- 프로젝트: `weekly-58663`, 주소: https://weekly-58663.web.app
- 배포: `firebase deploy --only "firestore:rules,hosting" --project weekly-58663` (규칙과 화면은 함께 배포)
- `firebase.json`: 공개 폴더 `public`, HTML·JS·CSS에 `Cache-Control: no-cache`(옛 코드가 캐시되는 문제를 막기 위함)

## 6. 알아 둘 점
- 팀장 지정 절차: 팀장이 한 번 `leader.html`에 로그인하면 '권한이 없습니다' 화면에 UID가 나온다. 이를 콘솔 `admins`에 문서 ID로 등록한다.
- 예전에 `status` 없이 저장된 보고는 팀장에게 보이지 않고 팀원 화면에서는 임시저장으로 나온다. 다시 제출하면 보인다.
- 대시보드는 지금 명단 기준으로 계산한다. 명단에 나중에 들어온 사람은 그 전 주가 미제출로 보인다.
- 작성 화면 기본 주차는 월요일 아침에도 새 주이다. 지난주 보고를 늦게 내려면 ◀로 한 주 돌아간다. (팀장 화면은 월~목에 지난주가 기본)
