# 설계 메모 — 우리 팀 주간보고 취합기

## 1. 화면
| 파일 | 쓰는 사람 | 하는 일 |
|---|---|---|
| `public/index.html` | 팀원 (PC) | Google 로그인, 이번 주 보고 쓰기·고치기·지우기, 지난주 계획 불러오기 |
| `public/leader.html` | 팀장 | 주차별 취합 표, 합친 글, CSV, 미제출자 |

- 팀장도 자기 보고는 `index.html`에서 쓴다.
- 공통 파일: `style.css`, `app.js`, `firebase-config.js`

## 2. 데이터 (Firestore)
- `members/{이메일}`: `name` ← 팀원 명단, 프로젝트 운영자가 콘솔에서 등록
- `admins/{uid}`: `role` ← 팀장, 프로젝트 운영자가 콘솔에서 등록
- `reports/{uid}_{주차}`: `uid`, `email`, `name`, `week`, `done`, `plan`, `issue`, `updatedAt` ← 주간보고
  - 예: `Ab12..._2026-12-07`
  - `week`는 그 주 월요일 `YYYY-MM-DD`

## 3. 자동화
1. 지난주 계획 불러오기: 내 uid와 7일 전 월요일로 찾은 보고(`{uid}_{지난주}`)의 `plan`을 이번 주 `done` 칸에 초안으로 채운다.
2. 팀장 화면: 주차로 모아 이름순 표, 한 번에 합친 글, CSV, 명단 이메일과 비교한 미제출자.

## 4. 권한
- 명단(`members`)에 있는 사람만 쓰고 읽는다.
- 자기 보고만 쓰고 고치고 지운다. 문서 ID는 `{내 uid}_{주차}`.
- `name`은 명단 그대로, `email`은 로그인 정보 그대로여야 저장된다.
- 팀장(`admins`)은 남의 보고를 읽기만 한다.
- `members`·`admins`는 앱에서 쓸 수 없다. 편집과 팀장 지정은 Firebase 콘솔에서 프로젝트 운영자가 한다.
- 팀장도 자기 보고를 쓰려면 `members`에도 있어야 한다.

## 5. 도구
Firebase 웹 SDK(CDN), Google 로그인, Cloud Firestore, Firebase Hosting

## 열린 점
- `prd.md`와 차이: 보고 칸에 `issue` 추가, 팀장 지정은 `admins/{uid}` (PRD는 이메일 지정). PRD 갱신 여부 미정.
- 월요일 아침 기본 주차(월·화는 지난주, 수요일부터 이번 주 + 주차 선택기) 미확정.
- `admins/{uid}` 등록: 팀장이 한 번 로그인한 뒤 콘솔 Authentication 탭에서 uid를 복사해 등록.
