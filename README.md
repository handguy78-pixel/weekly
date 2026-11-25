# 실습 2 · 업무 자동화 도구 + 대시보드 · 주간보고 취합기 (바이브코딩 7단계 시연본)

시연 주소: 팀원 https://practice2-weekly-report.web.app · 팀장 https://practice2-weekly-report.web.app/leader.html
예시 팀원 4명(@example.com)과 9/28~11/16 보고는 시연용 데이터예요.

## 폴더 구조

practice2-main/
├─ README.md                ← 이 파일
├─ guide/                   ← 실습 교안 (index.html), 세팅(setup.html), 사진(img/)
├─ design/samples.html      ← 디자인 시안 A 클린 오피스 / B 플래너 다이어리 / C 다크 대시보드
├─ site/                    ← 실제로 배포하는 폴더 (수강생 weekly 폴더와 같은 구조)
│  ├─ public/               ← 인터넷에 올라가는 폴더
│  │  ├─ index.html         ← 팀원 작성 화면 (명단 확인·저장·지난주 계획 불러오기 + 가입 신청)
│  │  ├─ leader.html        ← 팀장 화면 (주간 취합·복사·CSV·미제출자 + 대시보드 탭 + 가입 승인)
│  │  └─ download/practice2-final.zip ← 비상용 완성본
│  ├─ versions/v1/          ← 5-1 뼈대 결과 (참고용)
│  ├─ firestore.rules       ← 보안 규칙 (배포할 때 같이 올라가요)
│  ├─ firebase.json         ← 배포 설정 (public, 규칙 파일, no-cache)
│  └─ .firebaserc           ← 배포할 프로젝트: practice2-weekly-report
└─ .gitignore               ← GitHub에 올리지 않을 것 (.firebase/)

## 다시 배포
site 폴더에서: firebase deploy --only "firestore:rules,hosting"