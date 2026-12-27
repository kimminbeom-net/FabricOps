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

가장 최근 릴리스만 고칩니다. 현재는 v18.0입니다.

## 3. 보안 설계 (코드에서 확인한 것)

### 로그인과 세션

| 항목 | 내용 |
|---|---|
| 비밀번호 저장 | scrypt(n=2^15, r=8, p=3) + 계정별 salt. 원문은 저장하지 않음. 예전 방식(n=2^14, p=1)으로 저장된 것은 다음 로그인 때 자동으로 바뀜 |
| 관리자 비밀번호 | 시작할 때 환경변수로 정하고, 이후에는 해시만 `data/admin.json`에 보관 |
| 로그인 잠금 | 계정별 연속 5회 실패 시 15분 잠금(기본값). 없는 계정도 똑같이 잠긴 것처럼 답함. 여러 IP의 실패를 합쳐 30회를 넘으면 계정 전체 잠금 |
| 2단계 인증 | TOTP, 복구 코드는 해시로 저장 |
| 세션 | 30분 동안 요청이 없으면 로그아웃, 활동이 있어도 최대 12시간(기본값). 비밀번호를 바꾸면 다른 브라우저의 세션이 끊김 |
| 자리를 비운 콘솔 | 30분 동안 입력이 없고 장비 출력도 멈춰 있으면 장비 접속을 끊음 (`CONSOLE_IDLE_MIN`) |
| 쿠키 | `SameSite=Strict`. HTTPS일 때는 `__Host-` 접두사와 `Secure` 사용 |
| 볼 수 있는 고객사 | 사용자마다 토폴로지를 골라 줄 수 있음. 목록, 알람, 기록, 실시간 푸시, 검색까지 고른 것만 나옴 |
| 역할 | 관리자, 운영자, 조회 3종. 정식 변경은 관리자 승인 후에만 적용 |
| 시작 조건 | `SECRET_KEY`가 없거나 32자 미만이거나 `changeme` 같은 추측하기 쉬운 값이면 서버가 시작되지 않음 |

### 요청 처리

| 항목 | 내용 |
|---|---|
| 접속 범위 | 기본 `127.0.0.1`에만 연결. `ALLOW_NETS`, `ALLOWED_HOSTS`로 허용 대역과 호스트를 제한할 수 있음 |
| 다른 사이트의 요청 | 브라우저가 보낸 `Origin`이 서버와 다르면 거부 |
| 로그인 확인 | `/api`는 상태 확인과 로그인 말고는 모두 로그인해야 열림. 새 API를 만들며 확인을 빠뜨려도 바깥에서 한 번 더 막음 |
| 요청 크기 | 본문 최대 12MB(기본값). 파일 올리기 두 곳만 예외이고 관리자만 |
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
| 전체 백업 파일 | 정한 암호로 암호화(scrypt, AES-256-GCM). 받을 때 로그인 비밀번호를 다시 확인하고, 받았다는 사실을 알람으로 남김 |
| 감사 기록 | 이전 기록의 해시를 이어 붙인 체인. 중간 기록을 고치거나 지우면 검사에서 드러남 |
| 저장소 | `data/`는 `.gitignore`로 제외하고 예시 파일(`credentials.example.json`)만 올림 |

### 장비 접속

- SSH 호스트 키를 비밀번호보다 먼저 확인합니다. 키는 고객사(토폴로지)마다 따로 기억하고, 달라지면 비밀번호를 보내지 않고 끊습니다.
- "처음 보는 장비는 물어보기"를 켜면 지문을 확인하기 전에는 접속하지 않습니다.
- 계정은 고객사마다 따로 저장합니다. 모든 고객사가 같은 계정을 쓰는 예전 방식은 관리자가 켜야만 됩니다.
- 노트북 방식에서는 고른 현장이 아니거나 망이 바뀌면 장비에 접속하지 않습니다.
- SHA-1, CBC 같은 오래된 SSH 방식은 장비마다 직접 켠 경우에만 씁니다.
- TFTP, SCP 서버는 평소에 꺼져 있고, 허용한 장비 주소에서만 접속되며, 시간이 지나면 꺼집니다. 받기(장비 → PC)는 따로 켜야 합니다.
- 정기점검과 장비 정보 수집은 코드에 정해 둔 조회 명령만 실행합니다. 화면에서 명령을 바꿀 수 없습니다. 토폴로지에 적는 것은 관리자가 고를 때만 합니다.
- 점검 원문과 방문 기록은 암호화해 저장합니다. 점검 원문은 화면에 보여 줄 때, 방문 기록의 명령과 바뀐 설정은 저장할 때 비밀번호와 커뮤니티를 가립니다. 알려진 형식을 기준으로 가립니다.
- 초기 설정을 만들 때 넣은 비밀번호는 저장하지 않습니다. 파일로 받은 설정에는 그대로 들어 있으니 장비에 넣은 뒤 지우세요.
- 콘솔로 설정을 넣을 때 장비가 거절하거나 되물으면 멈추고, 저장 명령은 자동으로 보내지 않습니다. 콘솔에 연결된 장비가 이미 이름이 있는 장비면 넣기 전에 물어봅니다.
- 계약이 끝난 고객사는 토폴로지를 지울 때 "저장한 자료까지 완전히 지우기"를 골라 계정, 설정 백업, 점검과 방문 기록, 콘솔 기록을 없앨 수 있습니다. 작업 기록, 학습 엔진이 모은 로그, 이미 받아 둔 전체 백업 파일은 남습니다.
- 콘솔 케이블은 FabricOps가 켜진 그 PC의 브라우저에서만 쓸 수 있습니다.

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
| SNMP v2c | 커뮤니티 문자열이 평문으로 네트워크를 지나갑니다. 장비가 지원하면 v3를 쓰세요. v3도 MD5와 DES는 약하므로 SHA와 AES를 쓰세요 |
| 텔넷, TFTP | 평문입니다. 텔넷은 랩이나 SSH가 안 되는 장비에서만, TFTP는 SCP를 쓸 수 없을 때만 잠깐 쓰세요 |
| 망이 바뀐 것 감지 | 게이트웨이의 IP와 MAC으로 판단합니다. 누가 둘을 똑같이 흉내 내면 속을 수 있습니다. 그때는 SSH 지문이 마지막 방어선입니다 |
| 서버 방식(install-server.bat) | 로그인 없이 켜지려면 `master.key`가 사용자 계정에 묶일 수 없습니다. 대신 `data` 폴더 권한으로 보호하므로, 그 PC의 관리자는 열 수 있습니다 |
| 감사 기록 | 해시 체인은 일부만 고친 경우를 찾아냅니다. 파일을 통째로 다시 쓰면 막지 못합니다. 중요한 환경에서는 기록을 외부로 보내 보관하세요 |
| 파일 권한 | 600/700 권한은 Linux와 macOS 기준입니다. Windows에서는 `install-server.bat`이 `data` 폴더 권한을 정하고, 그 밖에는 폴더 접근 권한을 직접 관리하세요 |
| `/metrics` 토큰 | HTTP로 읽으면 토큰이 평문으로 갑니다. HTTPS로 읽고, 토큰은 Prometheus 설정 파일에서 파일 권한으로 보호하세요 |
| 단일 서버 | 서버 이중화와 SSO(SAML, OIDC), LDAP 연동은 없습니다 |
| 사설 주소 발신 | 웹훅과 Zabbix 주소로 사설 주소를 기본 허용합니다. 사내 연동이 필요 없으면 막으세요 |

## 5. 확인하지 못한 것

- 외부 업체나 제3자의 모의 해킹, 보안 감사는 받지 않았습니다.
- 의존성 점검(pip-audit, 2026-12-27)에서는 알려진 취약점이 없었습니다. 이후에는 GitHub Actions가 요구 사항이 바뀔 때와 매주 월요일에 다시 점검하고, Dependabot이 업데이트를 PR로 알려 줍니다. 정적 분석(CodeQL)도 같은 주기로 돌지만, 첫 실행 결과는 아직 보지 못했습니다.
- 자동 시험(`tests/test_attack.py`, `test_authz.py`, `test_field.py`)은 제가 만든 공격만 해 본 것입니다. 시험에 없는 방법은 막는다고 말할 수 없습니다.
- 물리 장비와 운영망에서는 확인하지 못했습니다.

## 6. 운영할 때 권장 사항

1. 기본 설정(`127.0.0.1`)을 유지하고, 다른 PC에서 접속해야 하면 `ALLOW_NETS`로 대역을 제한하세요.
2. HTTPS를 켜세요(`HTTPS=1`).
3. 관리자 계정은 2단계 인증을 켜세요.
4. 백업은 보안 · 백업 메뉴의 전체 백업으로 받으세요. Windows에서는 `data/` 폴더를 통째로 복사해도 다른 PC에서 비밀번호가 풀리지 않습니다. 백업 파일과 암호는 따로 보관하고 메신저로 보내지 마세요.
5. 노트북으로 들고 다닌다면 BitLocker를 켜세요. 비밀번호는 암호화하지만 토폴로지와 IP는 그대로 저장됩니다.
6. SNMP는 v3나 읽기 전용 커뮤니티만 쓰고, 장비 쪽에서도 접근 가능한 주소를 제한하세요.

---

## English summary

**Reporting.** Please do not open a public issue. Email 2722kim@naver.com with `[FabricOps security]` in the subject: affected version, how to reproduce, expected impact. This is a personal project, so I cannot promise a response deadline. I will reply as soon as I read it and note fixes in the release notes.

**Supported versions.** Only the latest release (currently v18.0).

**What the code does** (details in the Korean sections above): scrypt password hashing, per-account and global login lockout, optional TOTP 2FA, idle and absolute session timeouts, `SameSite=Strict` cookies, `Origin` checks, request size and rate limits, security response headers, outbound-address checks, Fernet-encrypted device credentials and SNMP community strings, secret masking, a hash-chained audit log, and binding to `127.0.0.1` by default.

**Device access.** The SSH host key is checked before the password is sent and is pinned per customer; credentials are stored per customer; in laptop mode devices are contacted only at the chosen site, and monitoring pauses when the gateway IP or MAC changes. File servers (SCP, TFTP) are off by default, allow only listed devices and stop by themselves. Full backups are encrypted with a password you choose (scrypt, AES-256-GCM).

**Known limits.** SNMP v2c, telnet and TFTP are plaintext; the audit hash chain detects partial edits but not a full rewrite; 600/700 file modes apply on Linux and macOS only; no SSO or LDAP; private addresses are allowed for outbound webhooks by default.

**Not verified.** No third-party penetration test or audit; the automated attack tests cover only the attacks I thought of; not tested on physical devices or production networks.

## 랙 설계 데이터

- 랙 · 장비 · 케이블은 서버(`backend/rack.py`)와 화면(`rackcore.js`의 `sanitizeRack`)이 같은 허용 목록으로 정리한 값만 저장하고 그립니다. 화면에 넣는 글자는 모두 이스케이프합니다.
- 자재 목록 CSV는 수식으로 실행되지 않도록 `= + - @`로 시작하는 칸 앞에 `'`를 붙입니다.
- 점검 방법: 시험 서버를 띄우고 `tests/security_probe.py`, `tests/rack_api_security.py`, `tests/rack_xss_e2e.py`를 실행하세요. 시험용 사용자(vtest, otest)를 만들고 데이터를 바꾸므로 운영 서버에서는 돌리지 마세요.
- 도메인 이름으로 접속한다면 `ALLOWED_HOSTS`에 그 이름을 넣으세요 (DNS rebinding 방지). Windows 시작 파일은 이 PC 전용(127.0.0.1)일 때 자동으로 정합니다.

