# 구조와 동작 방식

파일 구성, 변경이 적용되는 순서, SNMP 수집, 안전 규칙, 데이터 저장 방식을 정리한 문서입니다.

## 구조

```mermaid
flowchart LR
    U["브라우저"] -- "HTTPS, WebSocket" --> S["FabricOps 서버"]
    D["네트워크 장비"] -- "ICMP, SNMP, Syslog, Flow" --> S
    Z["Zabbix (선택)"] -. "API" .-> S
    S -- "SSH, 텔넷 (승인 후)" --> D
    S -- "콘솔 (랩 전용 장애 주입)" --> L["PNETLab, EVE-NG 노드"]
    S -- "가린 근거와 질문" --> M["사내 모델 서버 (Ollama, 선택)"]
    S --- F[("data 폴더")]
```

| 파일 | 역할 |
|---|---|
| `backend/app.py` | 인증, 감시, 알람, 토폴로지, 콘솔 |
| `backend/ext.py` | 변경 관리, 설정 점검, 백업 |
| `backend/agent.py` | 위험 점검, 장애 가정, AI 에이전트(선택) |
| `backend/brain.py` | 자체 통계 엔진 |
| `backend/snmp.py`, `snmpv3.py` | SNMP v2c · v3 수집 |
| `backend/sites.py` | 노트북/서버 방식, 지금 현장, 망이 바뀐 것 감지, 고객사별 계정과 SSH 지문, 사용자별 토폴로지 권한 |
| `backend/field.py` | 작업 전후 비교, 포트 찾기, 연결 진단 |
| `backend/checkup.py`, `health.py` | 정기점검: 실행과 저장(`checkup.py`), 장비 출력을 읽고 판정하는 계산(`health.py`, 접속하지 않는 함수만) |
| `backend/parts.py` | 시리얼, 모델, 부품을 읽어 자산 목록 채우기 |
| `backend/provision.py` | 신규 장비 초기 설정 만들기 (제조사별 문법) |
| `backend/visits.py` | 방문 기록: 콘솔 기록, 감사 기록, 설정 백업을 방문 시간으로 묶음 |
| `backend/purge.py` | 계약이 끝난 고객사의 자료를 완전히 지우기 |
| `backend/jobs.py` | 오래 걸리는 작업을 뒤에서 실행하고 진행 상황 알려 주기 |
| `backend/serialcon.py`, `fileserv.py` | 콘솔 케이블(pyserial), 필요할 때만 켜는 TFTP · SCP 서버 |
| `backend/vault.py`, `guard.py` | 암호를 건 전체 백업과 복원, 보안 점검, 관제 멈춤 감시 |
| `backend/prom.py` | Prometheus 형식 내보내기 ([설명](METRICS.md)) |
| `backend/metrics_db.py` | SNMP 수치와 지도의 상태 이력 저장 (SQLite) |
| `backend/oids.json`, `oidcfg.py` | SNMP OID 설정과 제조사 프로필 ([설명](OIDS.md)) |
| `backend/rack.py` | 랙 · 장비 · 케이블 저장, 권한, 동시 수정 충돌 검사 |
| `backend/assist.py` | 사내 AI: 모델 서버 연결, 장애 진단 근거, 차례, 답 검사, 정답률 시험 |
| `backend/kb.py` | 기본 지식과 사내 기록 검색(BM25), 비밀 값 가리기 |
| `backend/cmds.py` | 명령어 사전: 줄여 쓴 명령 알아듣기, 하고 싶은 일로 찾기, 다른 장비로 바꾸기, 비교표 |
| `backend/cmdref.py` | 참고서 명령 색인: 사전에 없는 드문 Cisco 명령을 이름, 앞부분, 낱말로 찾기 |
| `backend/specs.py` | 장비 사양: 모델 번호로 찾기, 둘 비교하기, 조건에 맞는 모델 찾기. 자료는 `knowledge/specs/` |
| `backend/recipes.py` | 설정서와 장애 대응서: 질문에서 기술, 장비, 묻는 뜻을 읽고 앞 대화를 이어 받음. 이름이 안 맞으면 풀어 쓴 말과 닮은 정도로 고름 |
| `backend/fillin.py` | 질문에 적은 값(AS 번호, IP, VLAN)을 설정서의 알맞은 자리에 넣기 |
| `backend/quick.py` | 모델 없이 규칙으로 답할 질문인지 고름. 아래 다섯을 부름 |
| `backend/readout.py`, `calc.py`, `draft.py` | 붙여 넣은 출력 읽기, 서브넷과 전송 시간 계산, 설정 초안 |
| `backend/readmore.py` | BGP 경로 상세, HSRP, EIGRP, LDP, BFD, NTP, VXLAN 등 출력 읽기. `readout.py`가 부름 |
| `backend/serverout.py` | 서버와 PC에서 친 명령의 출력(nslookup, curl, systemctl, df, kubectl 등) 읽기. `readout.py`가 부름 |
| `backend/askbox.py` | 모르는 질문 가리기, 담당자에게 보낼 글, 질문함(`data/assist/asks.json`) |
| `backend/learn.py` | 더 쉽게, 먼저 알 것, 용어 뜻(`knowledge/easy.txt`) |
| `backend/triage.py`, `typo.py` | 되물으며 장애 좁히기(`knowledge/triage.txt`), 오타 고쳐 읽기 |
| `backend/library.py`, `docparse.py` | 공식 문서와 쪽 색인 검색(SQLite FTS5), PDF 읽기(별도 프로세스) |
| `backend/chats.py`, `howto.py` | 사용자별 대화 저장, 버튼 길 안내 |
| `backend/knowledge/` | 지식 카드 2,923장(기술 설명서 `guides/` 포함), 명령어 사전(`commands/`, 46종 11,018개), 참고서 명령 색인(`cmdindex/`, 40,712개), 설정서(`recipes/`)와 명령 줄 설명(`lines/`), 장애 대응서(`scenarios/`), 질문 예시(`asks.txt`), 공식 문서 54개의 목록과 쪽 색인, 현장 용어, 시험 문제 68개 |
| `frontend/js/rackcore.js` | 랙 계산 엔진 (검증, 자동 배치, 자재 목록, 데이터 정리). 브라우저와 Node에서 같이 돌아감 |
| `frontend/js/assist.js` | 사내 AI 채팅과 관리 화면 |
| `frontend/js/rounds.js`, `visit.js`, `prov.js` | 정기점검과 장비 정보, 방문 기록, 초기 설정 화면 |
| `frontend/js/rack.js`, `rack3d.js` | 랙 설계 화면, 3D 보기 |
| `backend/trainer.py` 외 2개 | 장애 시나리오, 재생 평가, 장애 주입 |
| `frontend/` | 화면 |
| `tests/` | 수치와 상태 이력 저장, OID 설정, 커뮤니티 암호화 저장 시험, 서버를 실제로 띄우는 통합 시험, 사내 AI 시험, 랙 계산 엔진 · 화면 · 보안 시험 |

## 변경이 적용되는 순서

```mermaid
flowchart LR
    A["작업계획서"] --> B["관리자 승인"] --> C["사전 백업"] --> D["적용"] --> E["검증"] --> F["완료 또는 실패 기록"]
    F -. "필요하면" .-> G["롤백 실행"]
```

- 작업계획서에는 대상 장비, 적용 명령, 검증 방법, 롤백 명령을 함께 적습니다.
- 승인된 뒤에 대상이나 명령이 바뀌면 실행이 거부되고 다시 승인을 받아야 합니다.
- 자동으로 되돌리기를 켜면 사전 백업 뒤에 장비에 재시작을 예약하고(IOS `reload in`, Junos `commit confirmed`), 적용한 다음 새로 접속해 확인되면 예약을 취소하고 저장합니다. 접속이 안 되면 장비가 저장된 설정으로 돌아갑니다. 저장하지 않은 설정이 있는 장비에서는 시작하지 않습니다.
- 롤백 명령은 검증 결과에 따라 자동으로 돌지 않고, 실행이 끝난 변경(완료 또는 실패)에 대해 운영자가 따로 실행합니다.
- 관리자가 직접 하는 일괄 설정과 콘솔 입력에는 승인 단계가 없습니다. 대신 권한 제한, 입력 검사, 감사 기록이 남습니다.

## SNMP 수집

| 항목 | 내용 |
|---|---|
| 버전 | v2c와 v3(MD5, SHA-1, SHA-2 인증 / DES, AES-128 · 192 · 256 암호화), 읽기 전용 |
| 읽는 값 | 시스템 설명, 가동 시간, CPU, 메모리, 인터페이스별 상태, 트래픽, 입력 오류 |
| 주기 | 기본 60초 |
| 알람 | 임계값을 넘으면 알람. 아직 알람 전인 서서히 오르는 수치는 자체 AI의 징후 학습에 넣음 |
| 저장 | `data/metrics.db` (SQLite). 기본 14일 보존, 설정으로 1에서 365일 |
| 내보내기 | Prometheus 형식 `/metrics` (기본 꺼짐, 읽기 전용 토큰). 설정은 [docs/METRICS.md](METRICS.md) |
| 장비별 OID | 프로필로 고름. 기본 제공은 `cisco`와 `generic`이고, 직접 추가 가능 ([docs/OIDS.md](OIDS.md)) |
| 커뮤니티 문자열 | 암호화해서 서버에만 저장하고, 화면, API, 감사 기록에 다시 보여 주지 않음 |

CPU와 메모리는 제조사마다 OID가 달라서 프로필 파일로 나누었습니다. 가동 시간과 인터페이스 값처럼 표준 MIB로 읽는 항목은 모든 프로필이 같습니다.

## 안전 규칙

운영 도구가 사고의 원인이 되지 않도록, 아래 규칙은 설정이 아니라 코드로 막아 두었습니다.

| 상황 | 규칙 |
|---|---|
| 설정 변경 | 정식 변경은 관리자 승인 후 적용. 적용 전 백업, 적용 후 검증 |
| AI 분석 | 읽기 전용 명령만 사용. 설정 변경은 제안까지만 |
| 사내 AI | 장비 접속이나 설정 변경 기능과 이어져 있지 않음. 공인 IP의 모델 서버와 외부에서 도는 모델은 거절. 비밀 값은 가린 뒤 전달하고, 대화는 본인만 열 수 있음 |
| 외부 AI | 기본 차단. 화면에서는 켤 수 없고 서버 환경변수로만 켬 |
| 장애 주입 | 관리자만, 랩 노드에만, 확인 문구 `LAB` 입력 필요, 한 번에 하나씩. 원복은 항상 실행하고 `write memory`는 하지 않음 |
| 접근 | 기본 `127.0.0.1`에만 연결. 역할 3종(관리자, 운영자, 조회), 로그인 잠금, 2단계 인증(TOTP) |
| 기록 | 이전 기록의 해시를 이어 붙여 변조를 검사하는 감사 기록 |

보안 설계와 알려진 한계, 취약점을 알리는 방법은 [SECURITY.md](../SECURITY.md)에 있습니다.

## 데이터 저장

설정과 기록은 `data/` 폴더의 JSON 파일에, SNMP 수치와 문서 검색 색인은 같은 폴더의 SQLite 파일에 저장합니다. 서버 한 대, 소규모 운영을 전제로 했습니다.

| 위치 | 내용 | 보존 |
|---|---|---|
| `topologies/`, `labs/` | 토폴로지, 시뮬레이션 랩 | 영구 |
| `users.json`, `admin.json` | 계정, 비밀번호 해시 | 영구 |
| `credentials.json` | 장비 계정 (암호화) | 영구 |
| `audit.jsonl` | 감사 기록 | 계속 추가 |
| `events.jsonl` | 알람 이벤트 | 최근 2,000건 |
| `backups/` | 설정 백업 | 영구 |
| `checkups/` | 정기점검 결과와 장비 출력 원문 (암호화, 비밀 값은 보여 줄 때 가림) | 영구 |
| `visits/` | 방문 기록 (암호화) | 영구 |
| `parts.json`, `provision.json` | 읽어 온 장비 정보, 초기 설정 표준값과 만든 기록 (비밀번호는 넣지 않음) | 영구 |
| `brain/` | 학습 결과, 실제 syslog 기록 | 영구 (syslog는 최근 약 20만 줄) |
| `snmp.json`, `snmp_secrets.json` | SNMP 수집 대상, 커뮤니티 문자열 (암호화) | 영구 |
| `oids.json` | 직접 추가한 SNMP OID 프로필 (선택) | 영구 |
| `x_racks.json`, `x_rackcat.json` | 랙 설계, 직접 추가한 랙 장비 | 영구 |
| `assist/` | 사내 AI 설정, 올린 문서와 공식 문서 PDF, 검색 색인, 회사 용어, 사용자별 대화, 평가, 정답률 시험 결과 | 영구 (대화는 한 사람 100개, 시험 결과는 최근 20회) |
| `metrics.db` | SNMP 수치, 지도의 상태와 응답 지연 이력 | SNMP 수치는 기본 14일, 상태 이력은 48시간 (재시작하면 최근 24시간을 지도 그래프로 복원) |

`data/` 폴더는 저장소에 올리지 않습니다. 수치는 Prometheus 형식으로 내보낼 수 있습니다([docs/METRICS.md](METRICS.md)).

## 지원 범위

| 지원하는 것 | 지원하지 않는 것 |
|---|---|
| Zabbix 없이 자체 점검으로 감시 (Zabbix를 설정하면 그쪽 상태를 먼저 쓰고, 실패하면 자체 점검으로 돌아감) | Ansible, NETCONF, RESTCONF (팀 프로젝트에서는 Ansible을 썼지만 FabricOps는 쓰지 않음) |
| SNMP v2c · v3, UDP Syslog, NetFlow v5/v9, IPFIX, sFlow 수집, 수치를 Prometheus 형식으로 내보내기 | SNMP 트랩 |
| SSH, 텔넷으로 직접 접속해 백업과 변경 | SAML, OIDC 같은 SSO, LDAP, AD 연동 |
| 사내 모델 서버(Ollama)로 근거를 붙여 답하기, PDF 문서 검색 | 언어 모델 학습(파인튜닝), 스캔한 PDF의 글자 인식 |
| 자체 계정, 역할 3종, 2단계 인증 | 서버 이중화, 수천 대 규모 운영 |

## 알려진 한계

- 물리 장비에서는 아직 검증하지 않았습니다.
- 서버가 꺼져 있던 시간은 지도의 상태 그래프에 빈 구간으로 남습니다. 꺼진 동안의 상태는 알 수 없기 때문입니다.
- SNMP 수치는 SQLite 한 파일에 쌓이므로 대규모 수집에는 맞지 않습니다.
- 제조사별 OID는 설정 파일로 추가할 수 있지만([docs/OIDS.md](OIDS.md)), 실제 장비로 확인한 프로필은 Cisco IOS뿐입니다.
- 사내 AI는 작은 모델을 쓰면 근거가 맞아도 답을 틀릴 수 있습니다. 장비에 넣기 전에 자료를 펼쳐 확인하세요.
- 지식 카드 2,923장 중 2,053장은 공식 문서의 쪽까지 대조하지 않았고, 국산 장비 일부는 현장 엔지니어의 글을 근거로 했습니다. 국내 규정은 2026년 12월 기준입니다.
- 문서 검색은 글자를 비교하는 방식이라 뜻은 같고 표현이 다른 말은 용어 사전이 있어야 찾습니다.
- 장애 주입은 Cisco IOS, NX-OS 노드를 대상으로 하고 시나리오는 8개입니다. 8개 모두 IOS 명령 기준입니다.
- 서버가 만드는 일부 문장은 영어 화면에서도 한국어로 나옵니다. 랙 설계 화면은 메뉴 이름만 영어로 바뀝니다.
- 랙 3D는 다른 랙으로 가는 케이블을 그리지 않고, 앞 · 뒤 레일 간격은 랙 깊이에서 200mm를 뺀 값으로 가정합니다.
