# FabricOps

한국어 | [English](README.en.md)

[![tests](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml/badge.svg)](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml)

네트워크 장비를 지도에서 관제하고, 설정 변경을 승인부터 롤백까지 관리하는 웹 도구입니다.
사내 모델로 돌아가는 AI 채팅, 랙 설계, 장애 연습용 시뮬레이션 랩도 들어 있습니다.

![관제 지도](docs/images/map.png)

위 화면은 데모 모드입니다. 토폴로지는 팀 프로젝트 구성도로 만든 예시이고 실제 장비 정보가 아닙니다.

## 만든 이유

팀 프로젝트 PacketON에서 PM을 맡아 유통회사 망을 구축했습니다. 본사 OA망, 인터넷과 VPN 경계, WEB/WAS/DB 서버가 제 담당이었습니다.

구축을 끝내고 보니 운영이 문제였습니다. 상위 장비 하나가 죽으면 알림이 쏟아지고, 설정 백업과 변경 승인은 따로 놀고, 장애 대응을 연습할 곳도 없습니다. 이걸 하나씩 풀어 보려고 만들었습니다.

구현에는 AI 도구(Claude)를 활용했습니다. 요구사항과 설계를 정하고 동작을 확인하는 일은 직접 했습니다.

## 주요 기능

### 관제

10초마다 장비를 점검하고, 연속 두 번 응답이 없으면 장애로 봅니다. 상위 장비 때문에 함께 끊긴 장비는 원인 하나로 묶어서 알립니다. 알림은 Slack, Teams, Discord, Telegram, 메일로 보낼 수 있습니다.

SNMP, Syslog, NetFlow, sFlow를 받고, 브라우저에서 바로 SSH나 텔넷 콘솔을 열 수 있습니다.

### 변경 관리

작업계획서를 쓰고 관리자가 승인하면 백업, 적용, 검증 순서로 진행합니다. 승인받은 뒤에 명령이나 대상 장비가 바뀌면 실행되지 않습니다. 롤백은 자동으로 돌지 않고 운영자가 직접 실행합니다.

설정은 매일 백업하고, 바뀐 줄이 있으면 알려 줍니다.

### 사내 AI

장비 상태, 지난 장애 기록, 문서에서 근거를 찾아 답하는 채팅입니다. 모델은 사내 서버의 Ollama만 쓰고, 외부에서 도는 모델은 연결되지 않습니다. 모델을 직접 학습시킨 것은 아니고, 찾은 자료를 질문에 붙여 주는 방식(RAG)입니다.

네트워크 지식 586항목이 들어 있어서 매뉴얼을 따로 넣지 않아도 쓸 수 있습니다. 제조사 PDF를 넣으면 한국어로 물어도 영어 원문을 찾아 쪽 번호와 함께 답합니다. 저작권 때문에 PDF는 저장소에 없습니다.

![자료 찾기](docs/images/ai-search.png)

AI가 어떤 자료를 보고 답하는지 미리 볼 수 있는 화면입니다. "네이버"처럼 현장에서 쓰는 말도 neighbor로 알아듣습니다.

"설정 백업은 어디서 해?"처럼 사용법을 물으면 눌러야 할 버튼을 화면에 표시해 줍니다.

![버튼 안내](docs/images/ai-guide.png)

AI는 장비에 접속하거나 설정을 바꿀 수 없습니다. 자세한 내용은 [docs/ASSIST.md](docs/ASSIST.md)에 있습니다.

### 랙 설계

전산실 평면도에 랙을 놓고 장비를 끌어다 장착합니다. 포트끼리 이으면 케이블이 연결되고, U 겹침이나 전력, 케이블 길이에 문제가 있으면 알려 줍니다. 3D로 볼 수 있고 배선도와 자재 목록을 내보낼 수 있습니다.

![랙 설계](docs/images/rack.png)

### 시뮬레이션 랩

관제와 분리된 공간에서 STP, OSPF, BGP, HSRP, NAT, ACL을 계산해 봅니다. 장비별 CLI와 패킷 추적이 있고, 장애 시나리오 56개로 연습할 수 있습니다. PNETLab이나 EVE-NG 랩을 가져와 실제 콘솔에 붙일 수도 있습니다.

그 밖에 설정 점검, 취약점(CVE) 조회, IP 관리, 캘린더, 인수인계, 노션 동기화가 있습니다. 전체 목록은 [docs/FEATURES.md](docs/FEATURES.md)에 있습니다.

## 실행

Windows에서는 `start-fabricops.bat`을 더블클릭하고 `https://127.0.0.1:8080`으로 접속합니다. 처음 켤 때 관리자 비밀번호를 정합니다. Python은 3.12를 권장합니다.

Docker로 띄우려면 이렇게 합니다.

```bash
cp .env.example .env    # ADMIN_PASSWORD, SECRET_KEY 입력
docker compose up -d --build
```

장비에서는 로그와 SNMP를 이 서버로 열어 줍니다.

```
logging host <FabricOps IP>
snmp-server community <문자열> RO
```

사내 AI를 쓰려면 서버에 [Ollama](https://ollama.com/download)를 설치하고 모델을 받은 뒤, AI 운영 메뉴의 사내 AI 탭에서 켭니다. 기본은 꺼져 있습니다.

```bash
ollama pull qwen3.5:4b
```

## 구조

```mermaid
flowchart LR
    U["브라우저"] --> S["FabricOps 서버"]
    D["네트워크 장비"] -- "ICMP, SNMP, Syslog, Flow" --> S
    S -- "SSH, 텔넷" --> D
    S --> L["PNETLab, EVE-NG"]
    S --> M["Ollama (선택)"]
    S --- F[("data 폴더")]
```

백엔드는 Python과 FastAPI, 화면은 빌드 도구 없이 JavaScript로 만들었습니다. 데이터는 `data/` 폴더에 JSON과 SQLite로 저장합니다. 서버 한 대로 쓰는 소규모 환경을 생각하고 만들었습니다.

파일별 역할, 안전 규칙, 저장 방식은 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에, 보안 설계는 [SECURITY.md](SECURITY.md)에 있습니다.

## 검증

PNETLab에서는 랩 가져오기, 콘솔 접속, 설정 반영, 장애 감지, Cisco IOS 노드의 SNMP 수집을 확인했습니다.

그 밖의 기능은 응답을 흉내 낸 시험용 장비와 자동 시험으로 확인했습니다. 시험 항목과 결과는 [docs/VERIFICATION.md](docs/VERIFICATION.md)에 모두 적었습니다.

아직 확인하지 못한 것도 있습니다.

- 물리 장비에서는 돌려 보지 못했습니다.
- Cisco 외 장비의 명령은 문서를 보고 작성했고 실제 장비로 확인하지 못했습니다.
- 사내 AI의 정답률을 실제 모델로 재지 못했습니다. 작은 모델은 틀릴 수 있어서 답에 붙은 자료를 같이 봐야 합니다.
- 답변이 느립니다. 그래픽 메모리 4GB인 PC에서 두 번 재 보니 97초와 157초였습니다. 그 뒤에 속도를 고쳤지만 다시 재지는 않았습니다.
- 내장 지식 586항목 중 236항목은 공식 문서와 대조하지 못했습니다.

## 앞으로 할 것

PNETLab에서 자동 장애 주입을 돌려 보고, 사내 AI 정답률을 재고, SNMP v3를 붙일 계획입니다. 이유와 순서는 [docs/ROADMAP.md](docs/ROADMAP.md)에, 바뀐 내용은 [CHANGELOG.md](CHANGELOG.md)에 있습니다.

## 라이선스

[PolyForm Noncommercial 1.0.0](LICENSE). 개인 학습, 연구, 비영리 목적으로는 자유롭게 쓸 수 있고, 상업적으로 쓰려면 허가가 필요합니다.
포함된 외부 라이브러리는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 적었습니다.

김민범, 2722kim@naver.com
