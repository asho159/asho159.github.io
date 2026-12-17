# SCUD GCS-30 Simulator V27 — 개발 인수인계

- 현재 공개 버전: V27
- 소스 커밋: 71aac0035da22d1b626762185df7eb0361278b67
- 배포된 사이트: https://scud-gcs-30-simulator.mskim20061006.chatgpt.site
- 로컬 검증 환경: Node.js 24.24.0 / npm 11.21.3

## 구성

- src/: 편집 가능한 브라우저 게임 소스, UI, 물리, 조작, 차량/드라이버 모델(GLB), 텍스처, 오디오, 전체 트랙 소스, Three.js 및 라이선스
- model/: Blender 원본, 차량 모델 제작 스크립트, 텍스처, 모델 비교 사진 및 모델 백업
- worker/: 회원 가입·로그인, 랭킹, 서버 랩 검증, DB 스키마
- drizzle/: DB 생성·업그레이드 SQL과 메타데이터
- scripts/: 빌드, 로컬 미리보기, 로컬 DB 등 개발 스크립트
- tests/: 자동 검증 테스트
- out/: 패키징된 클라이언트
- dist/: 패키징된 클라이언트와 서버 Worker
- deployment/: V27 실제 배포용 tar.gz
- package.json, package-lock.json: 개발 환경 및 의존성
- .openai/hosting.json: 기존 Sites의 연결 구성 (인수 후 별도 호스팅에는 대상 환경에 맞춰 수정)
- AGENTS.md: 기존 프로젝트 개발·릴리스 지침

V27에서는 영광 타임 어택만 배포 대상으로 구성되어 있다. 그랑프리·기타 트랙 개발 소스도 src에 보존되어 있다.
Pacejka 물리는 비활성화 상태다. src/pacejka.js, src/hoosier-r20.js, src/tires-pacejka.js, src/steering-pacejka.js에 추후 재적용용 코드와 추정 계수가 남아 있다.

## 실행

Node.js 24 이상 권장 (node:sqlite 사용). 압축을 풀고 SCUD_GCS30_V27 디렉터리에서 실행:

```sh
npm ci
npm run build
npm run dev
```

브라우저에서 http://localhost:5173 접속. GUEST로 플레이할 수 있다. 로컬 미리보기 DB는 메모리 SQLite이므로 서버를 재시작하면 회원과 기록이 초기화된다. 회원 가입 테스트를 할 경우 CLUB_PASSWORD 환경변수에 테스트용 공용 비밀번호를 지정한 상태에서 서버를 시작한다. 배포 시 실제 공용 비밀번호와 서비스 DB 연결은 호스팅 환경의 비밀 설정으로 별도 등록한다.

```sh
npm test
```

현재 게임은 클라이언트 자산과 서버 Worker 및 DB를 함께 배포하는 형태다. 온라인 인증·랭킹을 운영하려면 D1 호환 데이터베이스에 drizzle SQL 마이그레이션을 적용하고 Worker에 DB, 정적 ASSETS, CLUB_PASSWORD 환경 설정을 연결해야 한다. HTML 파일을 직접 열거나 클라이언트만 게시하는 경우 온라인 랭킹이 동작하지 않는다.

## 참고 자료

별도 SCUD_GCS30_V27_References.zip에는 제공된 원본 자료 ZIP, 참고 이미지 및 추가 개발 사진이 들어 있다. 모델 제작 시 원본 이미지가 필요한 경우 model/README.md를 참고한다. model/team-kit.py의 SCUD_REFS 환경변수에는 참고 사진 디렉터리 경로를 설정한다.

## 범위

현재 프로젝트 소스와 모든 추적 자산 및 모델 원본, 빌드 산출물을 포함한다. 의존성 설치 폴더(node_modules), Git 인증 정보·토큰·운영 비밀번호, 운영 DB의 회원 정보 및 실제 랭킹 행은 포함하지 않는다. DB 스키마와 등록 로직은 포함한다. 기존 배포의 실제 회원/랭킹을 새 서버에 연동하려면 별도 데이터 이전이 필요하다.
