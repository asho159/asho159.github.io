# SCUD GCS-30 Simulator · V27

SCUD GCS-30 전기 포뮬러 차량을 살펴보고 영광 서킷에서 타임 어택을 즐기는 브라우저 기반 3D 시뮬레이터입니다.

> **개발 상태 (2026-12-19):** 아래의 최근 변경 사항은 로컬 개발 소스 기준입니다. `main`은 문서 브랜치이고, 실행 가능한 소스는 `SKILL` 브랜치에 있습니다. 로컬 변경 사항이 모두 원격 `SKILL` 브랜치에 반영된 것은 아닙니다.

## 최근 개발 기능

- **차량 뷰어:** GCS-30 3D 모델, 회전·확대/축소, 카메라 전환, 차량 정보 및 외관 확인.
- **타임 어택:** 영광 및 SCUD 오리지널 코스 선택, 출발 그리드, 체크포인트·랩 타임·기록, 트랙 경계와 충돌 처리. 코스 선택 미리보기는 밝은 격자 지도와 출발선으로 표시됩니다.
- **주행·조작:** 키보드 및 터치 조작, 모바일 UI, 카메라·오디오 옵션, 타이어·노면·날씨에 따른 주행 모델.
- **피트/차고 연출:** 차량 정비, 정비사 대기 및 이동, 타이어 커버, TV와 로컬 MP4 재생, 차고 소품 및 서킷 주변 건물·조경.
- **계정·기록:** 게스트 주행, 로컬 기록, 서버 인증·랭킹 및 검증 로직. 멀티플레이 로비는 현재 로컬 연출/미리보기이며 실제 온라인 동시 주행 서버는 아직 지원하지 않습니다.

## 핵심 구조와 기술 스택

| 경로 | 역할 |
| --- | --- |
| `src/app.js`, `src/index.html`, `src/style.css` | 앱 초기화, UI, 렌더 루프 및 화면 스타일 |
| `src/tracks/`, `src/*scenery.js`, `src/pit-*.js` | 트랙 데이터, 주변 환경, 피트 연출 |
| `src/race.js`, `src/vehicle.js`, `src/tires.js` | 주행·차량·타이어 시뮬레이션 |
| `src/car-assets/`, `src/track-assets/`, `src/audio/`, `model/` | 모델·텍스처·미디어·Blender 원본 |
| `worker/`, `drizzle/` | 인증·랭킹 API, DB 스키마와 마이그레이션 |
| `scripts/`, `tests/` | 빌드·로컬 서버, Node.js 자동 테스트 |

프런트엔드는 **JavaScript ES Modules, HTML/CSS, Three.js/WebGL**이며 빌드에는 **Node.js/npm, esbuild, fflate**를 사용합니다. 서버는 **Fetch API 기반 Worker**, 로컬 미리보기는 **Node.js HTTP + SQLite**, DB 계층은 **Drizzle ORM/Kit**입니다. 테스트는 **Node.js 내장 `node:test`**를 사용합니다. React 또는 Vite 프로젝트는 아닙니다.

## 실행과 테스트 요약

Node.js 24 이상 권장. 개발 소스가 있는 브랜치를 체크아웃한 뒤 프로젝트 루트에서 실행합니다.

```sh
git clone --branch SKILL https://github.com/asho159/asho159.github.io.git scud-gcs30
cd scud-gcs30
npm ci
npm run build
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다. `npm run dev`는 HMR 서버가 아니므로 소스를 수정한 뒤에는 다시 빌드하고 서버를 재시작해야 합니다. Windows PowerShell에서 실행 정책으로 `npm`이 막히면 `npm.cmd`를 사용하세요. TV 영상은 로컬 미리보기에서 기본적으로 `~/Downloads/SCUD.mp4`를 읽으며 `SCUD_VIDEO` 환경 변수로 경로를 지정할 수 있습니다. 이 로컬 파일은 저장소에 포함되지 않습니다.

```sh
npm test                       # 빌드 후 전체 Node.js 테스트
node --test tests/touch.test.mjs # 개별 테스트 예시
```

`out/`은 정적 클라이언트 산출물, `dist/`는 빌드된 클라이언트/서버 코드입니다. 온라인 인증·랭킹 운영에는 별도의 DB와 Worker 환경 설정이 필요합니다.

- [기존 V27 게임 플레이](https://scud-gcs-30-simulator.mskim20061006.chatgpt.site)
- [개발 코드 · SKILL 브랜치](https://github.com/asho159/asho159.github.io/tree/SKILL)
- [프로젝트 안내 · main 브랜치](https://github.com/asho159/asho159.github.io/tree/main)

## 브랜치 구성

| 브랜치 | 역할 |
| --- | --- |
| main | 기능, 구조, 기술 스택, 실행·테스트 방법을 설명하는 README |
| SKILL | 게임 소스, 서버, 테스트, 모델 제작 도구와 필요한 자산 |

**SKILL은 개발 코드 브랜치 이름**이며 AI용 Skill 플러그인이 아닙니다. 브랜치는 같은 저장소의 서로 다른 작업 상태입니다. main만 내려받으면 게임 소스가 없으므로 아래 방법으로 SKILL을 선택하세요. 문서/코드 분리를 유지하려면 SKILL 전체를 main에 병합하지 않고 필요한 문서만 갱신합니다.

## 개발된 기능

### 현재 V27 배포 기능

| 분야 | 구현 내용 |
| --- | --- |
| 3D 차량 뷰어 | GCS-30 GLB, 사선·앞·뒤·좌·우·위·운전석 시점, 회전·확대, 드라이버 표시 전환 |
| 타임 어택 | 영광 2026 서킷, 출발·완주 및 3개 섹터 판정, 랩/섹터 기록과 재시작 |
| 주행 | 가속·제동·후진, 속도에 따른 조향 보정, 저항·노면 영향, 콘·가드레일 충돌 |
| 드라이버 | 54 kg / 65 kg 선택, 질량별 주행 차이, 조향·페달과 연동되는 관절 모델 |
| 타이어 | SOFT / MEDIUM / HARD / INTERMEDIATE / WET, 온도·그립 변화 |
| 환경 | 맑음·흐림·약한 비·강한 비·혼합·비 온 뒤 날씨와 노면 변화 |
| 피트 | 피트 구역 및 정차 판정, 타이어 선택, 드라이버 교대와 서비스 시간 반영 |
| 조작 | WASD/방향키, 모바일 버튼·드래그·가상 핸들, 민감도·페달 방식 설정 |
| 카메라·오디오 | ORBIT / T-CAM / ONBOARD 전환, 주행 사운드와 음량 설정 |
| 개인 기록 | localStorage 기반 랩·섹터 기록 저장 및 초기화 |
| 회원 | GUEST, 동아리 비밀번호를 통한 가입, 개인 계정 로그인, 기존 기록 연동 |
| 랭킹 | 체중별 TOP 100 및 본인 순위, 개인 최고 기록 갱신 |
| 서버 검증 | 출발·경로·섹터·완주·시간·속도·가속 검사, 콘 접촉당 5초 페널티 재계산 |
| 렌더링 | Three.js, 소프트웨어 폴백, 화면 크기·프레임 상태별 렌더링 예산 조정 |

물리는 게임용 근사 모델입니다. 기준 드라이버 65 kg의 평지 목표 최고 속도는 76 km/h입니다.

### 개발 소스에 보존된 기능

그랑프리, AI 주행, 예선·레이스 컨트롤·세이프티카·피트·파워 유닛 모듈과 모나코·몬자·스파·레드불링 등 추가 트랙 코드가 보존되어 있습니다. **기본 배포 빌드는 영광 타임 어택 전용**이며 이 모드들은 공개 메뉴에 제공되지 않습니다.

Pacejka 및 Hoosier R20 실험 물리 코드·테스트도 포함되어 있으나 현재 클라이언트 배포에서는 제외됩니다. 테스트 존재 여부와 공개 기능 활성화 여부는 다릅니다.

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| 클라이언트 | JavaScript ES Modules, HTML, CSS, Three.js, GLTFLoader |
| 브라우저 기능 | Pointer/Keyboard API, localStorage, Web Audio |
| 빌드 | Node.js, npm, esbuild 0.25.12, fflate 0.8.2 |
| 서버 | Fetch API 기반 Worker, Web Crypto, 쿠키 세션 |
| 데이터베이스 | SQLite / D1 호환 바인딩, Drizzle ORM 스키마, Drizzle Kit 마이그레이션 |
| 로컬 서버 | Node.js HTTP, node:sqlite 메모리 DB |
| 자동 테스트 | Node.js 내장 node:test, assert |
| 모델 제작 | Blender, Blender Python API(bpy), glTF/GLB |
| 폰트 | Archivo Variable |

React/Vite 프로젝트가 아니며, 일반 게임 실행에는 Python이나 Blender가 필요하지 않습니다.

## 프로젝트 구조

아래는 **SKILL 브랜치 루트** 기준입니다.

```text
.
├── src/                       # 브라우저 클라이언트
│   ├── app.js                 # 초기화, UI, 입력, 렌더링 루프
│   ├── index.html / style.css
│   ├── race.js / vehicle.js   # 주행·랩 판정 및 차량 물리
│   ├── tires.js               # 현재 타이어 모델
│   ├── ranking.js / records.js
│   ├── touch-controls.js / driving-camera.js
│   ├── scud-driver.js         # 드라이버 로딩·관절 애니메이션
│   ├── tracks/                # 코스 데이터와 레지스트리
│   ├── car-assets/            # 차량·드라이버 GLB, 이미지
│   ├── track-assets/ / audio/
│   ├── vendor/                # 보조 코드·라이선스
│   ├── gp-*.js                # 보존된 그랑프리 개발 코드
│   └── release.js             # 현재 릴리스 번호 27
├── worker/
│   ├── index.js               # 인증·랭킹 API
│   ├── verify.js              # 서버 랩 검증
│   └── schema.js              # DB 스키마
├── drizzle/                   # SQL 마이그레이션
├── scripts/
│   ├── package.mjs            # 클라이언트·Worker 빌드
│   ├── preview.mjs            # 미리보기 서버
│   └── local-db.mjs           # 메모리 DB 초기화
├── tests/                     # 자동 테스트
├── model/                     # Blender 원본·도구·텍스처·검토 자료
│   └── build-scud-driver.py   # 드라이버 GLB 생성
├── package.json / package-lock.json
├── drizzle.config.js
├── README_TRANSFER_KO.md      # 원본 V27 인수인계 기록
└── AGENTS.md                  # 개발·릴리스 지침
```

빌드 시 `out/`, `dist/client/`, `dist/server/index.js`가 생성됩니다. `node_modules/`와 빌드 산출물, 기존 배포 연결 설정, 운영 비밀번호·DB, 별도 원본 참고자료 묶음은 Git에 올리지 않습니다. 인수인계 문서의 배포 압축파일·환경 설명은 원본 전달 패키지 기준입니다.

## 설치 및 실행

### 준비 및 다운로드

Git, **Node.js 24 이상 권장**(node:sqlite 사용), npm과 최신 브라우저를 준비합니다.

```sh
git clone --branch SKILL https://github.com/asho159/asho159.github.io.git scud-gcs30
cd scud-gcs30
npm ci
npm run build
npm run dev
```

**http://localhost:5173** 에서 GUEST를 선택하면 주행할 수 있습니다. 모든 명령은 package.json이 있는 프로젝트 루트에서 실행합니다.

이미 clone했다면 변경 파일을 먼저 커밋한 뒤 `git fetch origin`, `git switch SKILL`, `git pull --ff-only`로 개발 브랜치를 가져옵니다.

Windows PowerShell에서 npm.ps1 실행 정책 오류가 발생하면 정책 변경 없이 **npm 대신 npm.cmd**를 사용하세요: `npm.cmd ci`, `npm.cmd run build`, `npm.cmd run dev`.

미리보기는 자동 빌드/HMR 서버가 아닙니다. 소스 수정 후 다시 빌드하고 서버를 재시작한 뒤 새로고침하세요. 다른 포트는 `npm run dev -- --port 5174`로 지정합니다.

### 회원 가입 테스트

서버 실행 전에 테스트용 공용 비밀번호를 설정합니다.

```powershell
# Windows PowerShell
$env:CLUB_PASSWORD = 'local-demo-only'
npm.cmd run dev
```

```sh
# macOS / Linux
CLUB_PASSWORD='local-demo-only' npm run dev
```

가입 화면에서 이 공용 비밀번호와 개인 아이디·비밀번호·닉네임을 입력합니다. 환경 변수를 생략하면 서버가 임의의 공용 비밀번호를 생성합니다.

**로컬 회원·온라인 기록은 서버 종료 시 초기화됩니다.** 메모리 SQLite를 사용하기 때문이며, 브라우저 개인 기록(localStorage)은 별도입니다. 운영 비밀번호는 호스팅의 비밀 설정으로 관리합니다.

### 조작

| 동작 | 조작 |
| --- | --- |
| 가속 | W / ↑ 또는 화면 가속 페달 |
| 제동·후진 | S / ↓ 또는 브레이크(정차 후 유지) |
| 조향 | A·D / ←·→ 또는 터치 |
| 터치 변경 | 설정 → BUTTON / DRAG / STEERING WHEEL |
| 시점 | 주행 화면의 시점 버튼 |
| 차량 뷰어 | 드래그 회전, 마우스 휠·두 손가락 확대 |

## 테스트 방법

저장소 구성 시 Windows / Node.js 22.19.0에서 빌드와 **42개 테스트 전체 통과**를 확인했습니다. 새 개발 환경에는 위의 Node.js 24 이상을 권장합니다. Blender 재생성과 실제 브라우저 수동 주행은 이 검증에 포함되지 않습니다.

```sh
npm test
```

먼저 빌드하고 `node --test tests/*.test.mjs`를 실행합니다. Windows에서는 `npm.cmd test`도 가능합니다. 실패 시 출력된 테스트 이름·오류와 종료 코드를 확인하세요.

| 테스트 | 검증 범위 |
| --- | --- |
| gcs30-model | 차량 치수, 조향, 손·페달·등화, 카메라 가시성 |
| online | DB 마이그레이션, 인증, 계정 연동, 랭킹 |
| verified-lap | 서버 주행 검증, 연속 랩, 프레임 간격 독립성 |
| touch | 동시 터치, 설정 저장, 입력 해제 |
| scud-speed | 체중별 속도와 피트 제한 |
| yeonggwang-rails | 가드레일·콘, 출발 위치, 코스 형상 |
| track-environment | 노면·날씨·타이어 반응 |
| render-budget | 프레임·기기별 렌더링 예산 |
| packed-assets | 패키징, 모델 마커, 원본·소스맵 배포 제외 |
| pacejka / r20 / steering | 실험 물리와 조향 회귀 검증 |

개별 테스트 예시:

```sh
npm run build
node --test tests/gcs30-model.test.mjs
node --test tests/online.test.mjs tests/verified-lap.test.mjs
```

수동으로는 GUEST → 주행 시작 → 조향·제동·시점 전환 → 완주·개인 기록 → 가입·로그인 → 체중별 랭킹을 확인합니다. 자동 테스트가 실제 브라우저 화면·모바일 기기·오디오 점검을 모두 대신하지는 않습니다.

## 드라이버 생성 코드 적용 방법

`model/build-scud-driver.py`는 Blender API **bpy**로 헬멧·슈트·장갑·부츠·하네스와 관절 노드를 생성하는 도구입니다. 일반 `python` 명령 대신 Blender 내부에서 실행합니다.

Blender 4.3.2를 PATH에 등록하고 프로젝트 루트에서 실행하세요. 기존 드라이버 자산을 갱신하므로 수동 수정분은 먼저 커밋하거나 백업합니다.

```sh
blender -b --factory-startup --python-exit-code 1 -P model/build-scud-driver.py
node --test tests/gcs30-model.test.mjs
npm run build
```

적용 흐름은 **생성 스크립트 → src/car-assets/scud-driver.glb → src/scud-driver.js → 조향·페달·카메라 연동 → 배포 빌드**입니다. 차량 본체 내보내기는 `node model/export-gcs30.mjs`를 사용합니다. 자세한 내용은 [모델 작업 안내](https://github.com/asho159/asho159.github.io/blob/SKILL/model/README.md)를 참고하세요.

## 배포 방식

```text
브라우저 ── 정적 자산 ── out/ 또는 dist/client/
        └─ /api/* ───── Worker ── DB(D1 호환)
```

- 빌드는 영광 전용 클라이언트와 서버 검증용 트랙 데이터를 포함한 Worker를 생성합니다.
- 온라인 운영에는 Worker에 `DB`, `ASSETS`, `CLUB_PASSWORD`를 연결해야 합니다.
- 운영 DB에는 drizzle의 SQL을 번호 순서대로 적용합니다. `npm run db:generate`는 SQL 생성 명령이지 운영 DB 적용 명령이 아닙니다.
- **GitHub push와 게임 배포는 별개입니다.** GitHub Pages만으로 Worker·DB를 실행할 수 없으므로 회원·랭킹을 운영하려면 별도 서버 구성이 필요합니다.
- HTML 직접 실행이나 개발 폴더 전체 공개 대신 생성된 웹 자산만 호스팅합니다.
- 새로운 Sites 릴리스는 release.js 버전을 맞추고 `npm ci`, `npm test` 후 패키징합니다. 이번 저장소 정리는 기존 V27을 옮기는 작업이며 게임 재배포가 아닙니다.

## GitHub 작업 순서

1. 코드 수정: `git switch SKILL` → `git pull --ff-only`.
2. 수정 후 `npm test`로 확인합니다.
3. `git status`, `git diff`로 변경 파일을 검토합니다.
4. `git add 파일경로` → `git commit -m "변경 설명"`으로 저장합니다.
5. `git push origin SKILL`로 코드를 올립니다.
6. 설명이 달라졌다면 main의 README를 별도로 수정하고 `git push origin main`합니다.

비밀번호·운영 DB·의존성 폴더·임시 파일은 커밋하지 않습니다. 제3자 라이선스와 트랙 출처 고지를 유지하세요. 프로젝트 자산은 기존 SCUD 저작권 고지를 따르며 공개 저장소라는 이유로 자유 재배포 라이선스가 부여되는 것은 아닙니다.
