# 보안 정책 (Security Policy)

[English summary](#english-summary)

FabricOps는 네트워크 장비에 접속하고 설정을 바꿀 수 있는 도구입니다. 그래서 보안 설계와 알려진 한계를 한곳에 적어 둡니다.
아래 내용은 코드에서 확인한 것만 적었고, 확인하지 못한 것은 5번에 따로 나눴습니다.

## 1. 취약점을 발견했다면

공개 이슈에 올리지 말고 메일로 알려 주세요.

- 연락처: 2722kim@naver.com
- 제목에 `[FabricOps 보안]`을 붙여 주시면 찾기 쉽습니다.
- 알려 주실 내용: 영향받는 버전, 재현 방법, 예상되는 영향
- 개인이 만든 프로젝트라 정해진 답변 기한은 약속하지 못합니다. 확인하는 대로 답하고, 고친 뒤에는 릴리스 노트에 남기겠습니다.

## 2. 지원하는 버전

가장 최근 릴리스만 고칩니다. 현재는 v17.0입니다.

## 3. 보안 설계 (코드에서 확인한 것)

### 로그인과 세션

| 항목 | 내용 |
|---|---|
| 비밀번호 저장 | scrypt(n=2^14, r=8, p=1) + 계정별 salt. 원문은 저장하지 않음 |
| 관리자 비밀번호 | 시작할 때 환경변수로 정하고, 이후에는 해시만 `data/admin.json`에 보관 |
| 로그인 잠금 | 계정별 연속 5회 실패 시 15분 잠금(기본값). 여러 IP의 실패를 합쳐 30회를 넘으면 계정 전체 잠금 |
| 2단계 인증 | TOTP, 복구 코드는 해시로 저장 |
| 세션 | 30분 동안 요청이 없으면 로그아웃, 활동이 있어도 최대 12시간(기본값). 비밀번호를 바꾸면 다른 브라우저의 세션이 끊김 |
| 쿠키 | `SameSite=Strict`. HTTPS일 때는 `__Host-` 접두사와 `Secure` 사용 |
| 역할 | 관리자, 운영자, 조회 3종. 정식 변경은 관리자 승인 후에만 적용 |
| 시작 조건 | `SECRET_KEY`가 없거나 32자 미만이거나 `changeme` 같은 추측하기 쉬운 값이면 서버가 시작되지 않음 |

### 요청 처리

| 항목 | 내용 |
|---|---|
| 접속 범위 | 기본 `127.0.0.1`에만 연결. `ALLOW_NETS`, `ALLOWED_HOSTS`로 허용 대역과 호스트를 제한할 수 있음 |
| 다른 사이트의 요청 | 브라우저가 보낸 `Origin`이 서버와 다르면 거부 |
| 요청 크기 | 본문 최대 12MB(기본값) |
| 요청 횟수 | 백업, 일괄 명령, 장비 탐색, 핑 등 무거운 기능은 사용자별 분당 횟수 제한 |
| 응답 헤더 | CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP, `Permissions-Policy`. API 응답은 `no-store`. HTTPS일 때 HSTS |
| 수치 내보내기 | `/metrics`는 기본 꺼짐. `METRICS_TOKEN`(24자 이상)을 정했을 때만 열리고, `Authorization: Bearer` 토큰으로만 접근. 토큰 비교는 상수 시간, 틀린 요청은 IP마다 분당 30번까지만 응답. 숫자만 내보내고 접속 정보와 커뮤니티 문자열은 없음 |
| 밖으로 나가는 요청 | 웹훅, Zabbix 같은 서버 발신 요청은 주소를 검사. 이 서버 자신(루프백)은 기본 거부. 사설 주소는 사내 연동 때문에 기본 허용이며 `OUTBOUND_ALLOW_PRIVATE=false`로 막을 수 있음 |

### 비밀 값과 기록

| 항목 | 내용 |
|---|---|
| 장비 접속 정보 | `master.key`로 암호화(Fernet)해 `data/`에 저장 |
| SNMP 커뮤니티 문자열 | 같은 방식으로 암호화. 이전 버전의 평문 파일은 처음 읽을 때 자동으로 암호화 |
| 파일 권한 | `data/`는 700, 키와 비밀 파일은 600 (Linux, macOS) |
| 화면과 응답 | `password`, `token`, `secret`, `api_key`, `url` 같은 키의 값은 가려서 내보냄 |
| 감사 기록 | 이전 기록의 해시를 이어 붙인 체인. 중간 기록을 고치거나 지우면 검사에서 드러남 |
| 저장소 | `data/`는 `.gitignore`로 제외하고 예시 파일(`credentials.example.json`)만 올림 |

### 장비와 AI에 대한 제한

- AI는 읽기 전용 명령만 쓰고, 설정 변경은 제안까지만 합니다.
- 사내 AI 채팅은 도구가 없어 장비에 접속하거나 설정을 바꿀 수 없습니다. 모델 서버는 이 PC와 사설망 주소만 허용하고, 외부에서 도는 cloud 모델은 거절합니다. 비밀번호, 키, 커뮤니티는 모델에 보내기 전에 가립니다. 알려진 형식 기준이므로 비밀번호가 적힌 문서는 올리지 마세요.
- 올린 PDF는 별도 프로세스에서 시간 제한을 두고 읽습니다. 올린 HTML은 글자로만 보여 주고 실행하지 않습니다. 보관함 폴더 밖의 파일과 심볼릭 링크는 읽지 않습니다.
- Ollama에는 로그인 기능이 없습니다. 11434 포트를 외부나 직원 PC에 열지 마세요.
- 외부 AI는 화면에서 켤 수 없고 서버 환경변수로만 켭니다. API 키도 환경변수로만 받습니다.
- 장애 주입은 관리자만, 랩 토폴로지의 랩 노드에만, 확인 문구 `LAB`을 입력해야 하고 한 번에 하나씩 실행합니다. `write memory`는 하지 않습니다.
- 정식 변경은 승인된 내용(해시)과 달라지면 실행을 거부합니다. 적용 전과 후에 백업을 남깁니다.
- PNET 연동은 랩 노드로만 보냅니다. 캡차는 우회하거나 자동화하지 않습니다.

## 4. 알려진 한계

설계상 어쩔 수 없거나 아직 해결하지 않은 것입니다.

| 한계 | 설명과 권장 사항 |
|---|---|
| SNMP v2c | 커뮤니티 문자열이 평문으로 네트워크를 지나갑니다. 읽기 전용 커뮤니티를 쓰고 관리망 안에서만 쓰세요. v3는 [로드맵](docs/ROADMAP.md)에 있음 |
| 텔넷 | PNET/EVE 콘솔 연결은 텔넷이라 평문입니다. 랩 환경에서만 쓰세요 |
| 감사 기록 | 해시 체인은 일부만 고친 경우를 찾아냅니다. 파일을 통째로 다시 쓰면 막지 못합니다. 중요한 환경에서는 기록을 외부로 보내 보관하세요 |
| 파일 권한 | 600/700 권한은 Linux와 macOS 기준입니다. Windows에서는 폴더 접근 권한을 직접 관리하세요 |
| `/metrics` 토큰 | HTTP로 읽으면 토큰이 평문으로 갑니다. HTTPS로 읽고, 토큰은 Prometheus 설정 파일에서 파일 권한으로 보호하세요 |
| 단일 서버 | 서버 이중화와 SSO(SAML, OIDC), LDAP 연동은 없습니다 |
| 사설 주소 발신 | 웹훅과 Zabbix 주소로 사설 주소를 기본 허용합니다. 사내 연동이 필요 없으면 막으세요 |

## 5. 확인하지 못한 것

- 외부 업체나 제3자의 모의 해킹, 보안 감사는 받지 않았습니다.
- 의존성 점검(pip-audit, 2026-12-20)에서는 알려진 취약점이 없었습니다. 이후에는 GitHub Actions가 요구 사항이 바뀔 때와 매주 월요일에 다시 점검하고, Dependabot이 업데이트를 PR로 알려 줍니다. 정적 분석(CodeQL)도 같은 주기로 돌지만, 첫 실행 결과는 아직 보지 못했습니다.
- 위 보안 항목 가운데 자동 시험이 있는 것은 SNMP 커뮤니티 암호화(12개 확인)와 수치 저장입니다. 나머지는 코드 읽기와 직접 실행으로 확인했고, 별도의 자동 시험은 아직 없습니다.
- 물리 장비와 운영망에서는 확인하지 못했습니다.

## 6. 운영할 때 권장 사항

1. 기본 설정(`127.0.0.1`)을 유지하고, 다른 PC에서 접속해야 하면 `ALLOW_NETS`로 대역을 제한하세요.
2. HTTPS를 켜세요(`HTTPS=1`).
3. 관리자 계정은 2단계 인증을 켜세요.
4. `data/` 폴더는 `master.key`와 함께 통째로 보관하고, 메일이나 메신저로 보내지 마세요.
5. SNMP는 읽기 전용 커뮤니티만 쓰고, 장비 쪽에서도 접근 가능한 주소를 제한하세요.

---

## English summary

**Reporting.** Please do not open a public issue. Email 2722kim@naver.com with `[FabricOps security]` in the subject: affected version, how to reproduce, expected impact. This is a personal project, so I cannot promise a response deadline. I will reply as soon as I read it and note fixes in the release notes.

**Supported versions.** Only the latest release (currently v17.0).

**What the code does** (details in the Korean sections above): scrypt password hashing, per-account and global login lockout, optional TOTP 2FA, idle and absolute session timeouts, `SameSite=Strict` cookies, `Origin` checks, request size and rate limits, security response headers, outbound-address checks, Fernet-encrypted device credentials and SNMP community strings, secret masking, a hash-chained audit log, and binding to `127.0.0.1` by default.

**Known limits.** SNMP v2c and telnet console links are plaintext; the audit hash chain detects partial edits but not a full rewrite; 600/700 file modes apply on Linux and macOS only; no SSO or LDAP; private addresses are allowed for outbound webhooks by default.

**Not verified.** No third-party penetration test or audit; only some of the controls have automated tests; not tested on physical devices or production networks.

## 랙 설계 데이터

- 랙 · 장비 · 케이블은 서버(`backend/rack.py`)와 화면(`rackcore.js`의 `sanitizeRack`)이 같은 허용 목록으로 정리한 값만 저장하고 그립니다. 화면에 넣는 글자는 모두 이스케이프합니다.
- 자재 목록 CSV는 수식으로 실행되지 않도록 `= + - @`로 시작하는 칸 앞에 `'`를 붙입니다.
- 점검 방법: 시험 서버를 띄우고 `tests/security_probe.py`, `tests/rack_api_security.py`, `tests/rack_xss_e2e.py`를 실행하세요. 시험용 사용자(vtest, otest)를 만들고 데이터를 바꾸므로 운영 서버에서는 돌리지 마세요.
- 도메인 이름으로 접속한다면 `ALLOWED_HOSTS`에 그 이름을 넣으세요 (DNS rebinding 방지). Windows 시작 파일은 이 PC 전용(127.0.0.1)일 때 자동으로 정합니다.

