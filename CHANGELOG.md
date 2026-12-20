# 변경 이력 (Changelog)

버전별로 바뀐 것을 적습니다. 각 항목의 확인 범위는 README의 [검증](README.md#검증)과 같은 기준입니다.
릴리스 페이지: https://github.com/kimminbeom-net/FabricOps/releases

## 다음 릴리스 (아직 릴리스하지 않음)

### 변경
- 지도의 상태와 응답 지연 이력(장비당 1분에 한 줄)을 `data/metrics.db`에 저장. 서버를 다시 켜면 최근 24시간을 지도 그래프로 복원하고, 상태 이력은 48시간만 보관
- 토폴로지를 지우면 그 상태 이력도 같이 지움
- 저장에 실패해도 감시는 멈추지 않음
- Prometheus 형식 내보내기 `GET /metrics` 추가. 기본은 꺼져 있고, `METRICS_TOKEN`(24자 이상)을 정하면 켜짐. 읽기 전용 토큰으로만 접근, 숫자만 내보냄 ([docs/METRICS.md](docs/METRICS.md))
- Windows 시작 파일(`start-fabricops.bat`)이 `data\env.txt`의 `METRICS_TOKEN`을 무시하던 문제를 고침 (허용 옵션 목록에 빠져 있었음. PNETLab 실습 확인 중 발견)
- 서버를 실제로 띄워 보는 통합 시험(`tests/test_server.py`)과 시험용 SNMP 응답기를 추가하고 자동 시험(Actions)에 포함
- 의존성 취약점 점검(pip-audit)을 요구 사항이 바뀔 때와 매주 자동 실행, Dependabot 업데이트 알림, CodeQL 정적 분석(Python, JavaScript) 추가

### 확인한 범위
- 단위 시험 13개 추가 (저장, 복원 조회, 보존 기간, 삭제)
- 통합 시험 29개: 서버를 실제로 띄워 재시작 후 복원, 없는 장비는 복원하지 않음, 로그인 없이는 거절, `/metrics`의 토큰 검사와 값, 라벨 이스케이프, 비밀 값 미포함을 확인 (자동 시험에 포함)
- `prometheus_client`의 공식 파서로 `/metrics` 출력을 읽어 확인
- PNETLab의 Cisco IOS 노드 한 대(2026-12-20)로 확인: 인터페이스 수치 수집, 커뮤니티 암호문 저장, 재시작 후 SNMP 대상과 이력 복원, 지도 응답 지연 그래프 복원, `/metrics`의 401과 200 및 비밀 값 미포함 (자세한 범위는 README의 [검증](README.md#검증))
- pip-audit은 직접 실행해 "알려진 취약점 없음"을 확인. 확인하지 못한 것: 실제 Prometheus 서버와 Grafana, 실제 장비로 며칠 이상 오래 돌려 본 결과, 임계값 알람이 실제 장비에서 울리는지

### English
- The map's status and response-time history (one row per device per minute) is stored in `data/metrics.db`; after a restart the last 24 hours are restored into the map graphs. Status history is kept for 48 hours
- Deleting a topology also deletes its status history; a storage failure does not stop monitoring
- New Prometheus-format export `GET /metrics`: off by default, enabled by setting `METRICS_TOKEN` (24+ characters), read-only bearer-token access, numbers only (docs/METRICS.md, Korean)
- New integration test that boots the real server, run by GitHub Actions
- Added automatic dependency audit (pip-audit), Dependabot update alerts and CodeQL analysis
- Fixed: the Windows launcher ignored `METRICS_TOKEN` in `data\env.txt` (it was missing from the allowed-options list; found while checking with PNETLab)
- Verified: 13 new unit tests, 29 integration checks, output read by the official `prometheus_client` parser. Also checked on 2026-12-20 against one PNETLab Cisco IOS node: interface metrics, encrypted community storage, restore of the SNMP target, history and map graph after a restart, and `/metrics` (401/200, no secrets in the body). Not verified: a real Prometheus server or Grafana, runs of days against real equipment, threshold alarms on real equipment

## v17.0 (2026-12-17)

### 추가와 변경
- SNMP 수치를 SQLite(`data/metrics.db`)에 저장. 보존 기간을 1일에서 365일까지 정할 수 있고(기본 14일), 재시작하면 기록을 복원
- SNMP OID를 `backend/oids.json`과 제조사 프로필로 분리. 장비마다 프로필을 고를 수 있고 `data/oids.json`으로 덮어쓸 수 있음 ([docs/OIDS.md](docs/OIDS.md))
- 잘못된 OID 설정은 건너뛰고 경고만 표시
- GitHub Actions로 단위 시험을 푸시마다 자동 실행

### 보안
- SNMP 커뮤니티 문자열을 암호화해서 저장. 이전 버전의 평문 파일은 처음 읽을 때 자동으로 암호화
- 보안 설계와 한계를 [SECURITY.md](SECURITY.md)에 정리

### 문서
- README(한국어, 영어)를 구조를 바꿔 다시 쓰고, 문서의 모든 설명을 코드와 대조해 어긋난 부분을 고침
- [docs/ROADMAP.md](docs/ROADMAP.md) 추가

### 확인한 범위
- PNETLab의 Cisco IOS 노드에서 SNMP v2c 수집
- 단위 시험 3종: 수치 저장, OID 설정, 커뮤니티 암호화
- 확인하지 못한 것: 물리 장비, EVE-NG 서버, PNETLab에서의 시나리오 자동 장애 주입

### English
- SNMP metrics stored in SQLite (retention 1 to 365 days, default 14; restored after restart)
- SNMP OIDs moved to a config file with per-vendor profiles
- SNMP community strings stored encrypted (plaintext files from earlier versions are migrated on first read)
- GitHub Actions runs the unit tests on every push
- README rewritten and checked against the code; added docs/ROADMAP.md and SECURITY.md
- Verified: SNMP v2c polling against a Cisco IOS node in PNETLab, 3 unit test suites. Not verified: physical devices, EVE-NG, scenario fault injection on PNETLab

## v16.9 (2026-12-17)

### 추가
- 장애 시나리오 56개와 합성 로그 생성기
- 내장 AI 재생 평가 (cold / warm / frozen)
- PNET/EVE 랩 노드 전용 장애 주입 (관리자만, `LAB` 확인 입력)
- SNMP v2c 수집기 (자체 BER 코덱, 읽기 전용)
- 관제 지도 편집기: 8방향 연결 핸들, 링크에 인터페이스 이름 표시, IP/MAC은 클릭했을 때만 표시

### 확인한 범위
- PNETLab 랩에서 직접 확인: 랩 가져오기, 장비 접속과 설정, 모니터링, 상태 확인
- 확인하지 못한 것: 물리 장비, PNET 노드에서의 자동 장애 주입과 SNMP(이후 v17.0에서 SNMP 수집을 확인), 실제 로그에서의 AI 정확도

### English
- 56 fault scenarios with a synthetic log generator
- Replay evaluation of the built-in AI (cold / warm / frozen)
- Lab-only fault injection for PNET/EVE nodes (admin, `LAB` confirmation)
- SNMP v2c collector (own BER codec, read-only)
- Monitoring map editor: 8-direction connection handles, interface names on links, IP/MAC only on click

## v16.8
- 토폴로지 편집: 장비 인터페이스 목록, 링크 포트 선택, 명령을 변경 요청으로 보내기

## v16.7
- 제조사별 명령 문법 보완, 영어 화면

## v16.6
- 외부 AI 없이 동작하는 자체 통계 AI 엔진 (v16.6b: 보안 보강)

## v16.5
- AI 운영 (AgenticOps), PNET 서버 여러 대 동시 지원 (v16.5b)

v16.8 이전 항목의 자세한 내용은 [docs/REPORT_v16.md](docs/REPORT_v16.md)에 있습니다.
