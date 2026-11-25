실습 ② 업무 자동화 · 주간보고 취합기 · 바이브코딩 7단계 시연 결과

guide\index.html  : 실습 교안 (고르기 + 7단계 + 부록, 프롬프트 복사 버튼). 이미지는 guide\img
guide\setup.html  : 실습 전 프로그램 세팅 (실습 1·3과 같은 파일)
design\samples.html : 디자인 시안 A 클린 오피스 / B 플래너 다이어리 / C 다크 대시보드
site\public\index.html  : 팀원 작성 화면 (Google 로그인 + 명단 확인, 지난주 계획 불러오기)
site\public\leader.html : 팀장 화면 (admins 등록 필요) · 주간 취합 탭(합치기·복사·CSV·미제출자) + 대시보드 탭(최근 8주)
site\versions\v1 : 5-1 뼈대 결과
site\firestore.rules : 보안 규칙 (배포된 것과 같은 내용)

시연 주소
  팀원: https://practice2-weekly-report.web.app
  팀장: https://practice2-weekly-report.web.app/leader.html  (kopdk.lee@gmail.com 팀장·팀원 등록됨)
  예시 팀원 4명(김민준·이서연·박지훈·최유진, @example.com)과 9/28~11/16 보고는 시연용 데이터예요.

다시 배포: site 폴더에서  firebase deploy --only "firestore:rules,hosting"