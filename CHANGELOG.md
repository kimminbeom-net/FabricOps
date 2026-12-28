# 변경 이력 (Changelog)

버전별로 바뀐 것을 적습니다. 각 항목의 확인 범위는 [검증 기록](docs/VERIFICATION.md)과 같은 기준입니다.
릴리스 페이지: https://github.com/kimminbeom-net/FabricOps/releases

## v18.0 (아직 릴리스하지 않음)

노트북에 넣어 고객사를 다니며 쓰거나 고객사에 설치해 두고 쓰는 경우를 기준으로, 위험한 곳을 고치고 현장에서 필요한 기능을 넣었습니다.

### 보안: 장비 비밀번호가 다른 고객사로 나갈 수 있던 문제
- SSH 호스트 키가 다른 장비에도 비밀번호를 먼저 보낸 뒤 알아챘음. 호스트 키를 비밀번호보다 먼저 확인하고 다르면 바로 끊음
- 고객사 두 곳의 관리 IP가 같으면 지문과 계정이 섞였음. 지문과 계정을 토폴로지마다 따로 저장
- 지문을 지우는 화면이 없는데 지우라고 안내하던 것 수정 (현장 도구 → 접속 계정)
- 처음 보는 장비는 지문을 보여 주고 확인받는 설정

### 보안: 라이브러리 업데이트와 코드 스캔 경고 정리 (2026-12-28)
- asyncssh 2.25.0, fastapi 0.168.4, regex 2026.12.23, starlette 1.11.2 이상
- asyncssh 2.25 는 ssh-rsa(SHA-1) 서명을 기본으로 끔. 그대로 올리면 그 방식만 되는 옛 스위치에 접속하지 못하고, 옛 스위치가 이 앱의 SCP 서버에서 파일을 받지 못함. 새 방식을 먼저 쓰고 안 될 때만 ssh-rsa 를 쓰도록 해서 전처럼 동작
- 질문과 포트 이름을 읽는 정규식: 빈칸이나 하이픈을 길게 넣어도 시간이 늘지 않게 고침. 질문 13,178개로 전과 결과가 같은지 확인
- 사내 AI 오류 문구는 화면용으로 쓴 말만 내보냄

### 추가: 노트북 방식과 서버 방식
- 노트북: 고른 현장 하나만 점검. 게이트웨이 IP와 MAC이 달라지면 점검과 접속을 멈추고 알림
- 내 PC의 연결이 끊긴 것을 장비 장애로 세지 않음. 전에는 랜선을 뽑으면 등록한 장비가 모두 장애로 떴음
- 노트북이 꺼져 있어 놓친 자동 백업을 다시 켜졌을 때 실행
- 서버: `install-server.bat`으로 로그인하지 않아도 부팅할 때 켜짐 (LOCAL SERVICE 계정)

### 추가: 현장 도구
- 포트 찾기, 작업 전후 비교, 콘솔 케이블(USB 시리얼), 연결 진단과 서브넷 계산, SCP · TFTP 서버, 접속 계정과 접속 시험

### 추가: 정기점검
- 조회 명령만으로 전체 장비의 20개 항목(가동 시간, CPU, 메모리, 전원, 팬, 온도, 알람, 이중화, 포트 채널, OSPF, BGP, 차단된 포트, 포트 에러, 끊긴 포트, 광 신호, 시간 동기화, 설정 저장, 저장 공간, 로그)을 판정
- 지난 점검과 비교: 늘어난 포트 에러, 사라진 이웃, 바뀐 이중화 역할, 약해진 빛, 재시작
- 읽지 못한 출력은 정상으로 세지 않고 원문을 보여 줌
- 알고 있음 · 조치함 · 조치 예정 표시와 메모를 다음 점검에 이어 감. 판정 기준은 고객사마다 따로
- 엑셀에 붙여 넣기, CSV, 다음 달 일정 넣기

### 추가: 장비 정보 수집, 초기 설정, 방문 기록
- 시리얼, 모델, 전원, 모듈, 광모듈을 장비에서 읽어 자산 목록을 채움. 시리얼로 모든 고객사에서 찾기
- 초기 설정: 고객사 표준값과 장비별 값으로 7종(IOS 스위치 · 라우터, NX-OS, EOS, AOS-CX, Junos, VRP) 설정을 만들고, 콘솔로 한 줄씩 넣다가 오류가 나면 멈춤. 비밀번호는 저장하지 않음
- 방문 기록: 접속한 장비, 입력한 명령(비밀 값은 가림), 바뀐 설정, 알람, 메모, 남은 일을 한 건으로 묶음

### 추가: 고객사 자료 완전히 지우기
- 계약이 끝난 고객사의 접속 계정, 설정 백업, 점검 · 방문 · 콘솔 기록, 일정 · 메모 · 변경 작업을 한 번에 지움. 이름을 그대로 입력해야 지워짐

### 올리기 전 전체 점검에서 고친 것
- 로그인 칸에 한글 이름을 넣으면 서버 오류가 나던 것
- 2단계 인증을 아직 등록하지 않은 세션으로 웹 콘솔을 열 수 있던 것
- 자리를 비워도 콘솔이 최대 12시간 열려 있던 것. 30분 동안 입력과 출력이 없으면 끊음
- 비밀번호 저장 방식을 더 느린 계산으로 바꿈 (다음 로그인 때 자동으로 바뀜). 열린 화면에서 지금 비밀번호를 계속 넣어 보는 것도 제한
- 정기점검에서 시간이 다 된 장비를 정상으로 세던 것, 출력이 중간에 끊긴 항목을 정상으로 두던 것
- 점검하다가 프로그램이 꺼지면 결과가 하나도 남지 않던 것. 끝난 장비까지 남김
- 초기 설정에서 VLAN이 255를 넘으면 VRRP 그룹 번호가 틀리던 것, 허용 VLAN이 많으면 한 줄이 너무 길어지던 것
- 고객사가 하나도 없을 때 일괄 명령, 자동 탐색 화면이 비어 있던 것
- 조회 계정에 쓸 수 없는 버튼이 보이던 것, 규칙 삭제를 취소해도 화면에서 사라지던 것

### 추가: 변경 관리 안전 장치
- 접속이 끊기면 자동으로 되돌리기: IOS `reload in`, Junos `commit confirmed`. 저장하지 않은 설정이 있으면 시작하지 않음
- 실행할 때 작업 전후 상태를 저장하고 달라진 점을 보여 줌
- 되돌리기 어려운 명령(`write erase`, `no vlan`, 트렁크 VLAN 통째로 바꾸기 등)은 승인할 때와 일괄 명령에서 한 번 더 확인

### 추가: 그 밖에
- SNMP v3 (SHA-1, SHA-2, MD5 / AES-128 · 192 · 256, DES)
- 구형 SSH(SHA-1, CBC)와 일반 텔넷 장비 접속. 장비마다 직접 켜야 함
- 사용자마다 볼 수 있는 토폴로지 지정, 비밀번호를 바꾸지 않고 권한만 바꾸기
- 보안 · 백업 화면: 보안 점검, 암호를 건 전체 백업과 복원, 관제 멈춤 감시
- 버튼 길 안내 20개 추가 (모두 75개)

### 보안: 시험 서버를 공격해 보고 고친 것
- 로그인을 5번 틀렸을 때 있는 계정만 잠겨서 계정이 있는지 알 수 있었음. 없는 계정도 똑같이 답함
- 같은 PC에서 `X-Forwarded-For`를 꾸미면 로그인 횟수 제한을 피할 수 있었음. 시작 파일에서 이 값을 믿지 않게 함 (프록시 뒤라면 `BEHIND_PROXY=1`)
- 크기를 숨긴 큰 본문, 수만 번 겹친 JSON, 형식이 틀린 값에 서버 오류(500)가 나던 API 20여 곳
- `NaN`이 저장되면 그 화면이 열리지 않던 것
- 권한 확인을 빠뜨린 API가 생겨도 로그인 없이는 열리지 않게 바깥에서 한 번 더 확인

### 수정
- 시작 파일이 Python 3.10을 받아들였지만 패키지는 3.11부터 설치됨. 3.11 이상으로 확인
- 대화상자가 열리자마자 입력하면 첫 칸으로 커서가 돌아가던 것
- 권한 오류의 이유가 화면에 나오지 않던 것
- 출력을 내다가 잠깐 쉬는 장비에서 명령 결과가 중간에 잘리던 것. 프롬프트가 다시 나올 때까지 기다림
- 접속 실패 이유가 영어 오류 문장 그대로 나오던 것
- 토폴로지가 하나도 없을 때 없는 주소를 요청하던 것

### 수정: 정상 장비 수가 화면마다 다르던 오류
- 벤더 카드, 구역별 상태, 벤더별 막대, 지도의 구역 상태가 '전체에서 장애를 뺀 수'를 정상으로 표시해, 한 번도 응답하지 않은 '연결 안 됨' 장비까지 정상으로 셌음. 실제로 응답한 장비만 정상으로 세고 연결 안 됨을 따로 표시
- 연결 안 된 장비가 있는데 대시보드 제목이 '모두 정상'으로 나오던 것도 수정
- 같은 계산을 한 곳(`stTally`)으로 모으고 `tests/status_count_e2e.py`로 확인

### 바뀜: 사내 AI가 맞는 카드를 그대로 보여 줌
- "BGP 명령어 알려줘"에 VLAN, OSPF 자료로 엉뚱한 답을 하던 문제. '명령어' 같은 흔한 말이 주제(BGP)보다 크게 쳐졌고, 명령어를 모아 둔 자료도 없었음
- 맞는 카드가 확실하면 모델을 부르지 않고 카드를 그대로 표시. 확실하지 않으면 모델은 번호만 고름. 회사 기록과 장비 상태는 전처럼 모델이 읽고 답함
- 모델 없이도 켤 수 있음. 모델 서버가 죽으면 카드로 대신 답함
- 지식 카드 586장 → 1,362장: 제조사별 명령어 모음 90장(Cisco, Nexus, ASA, FTD, Juniper, Arista, Huawei, H3C, Aruba, FortiGate, Palo Alto, Check Point, Extreme, Brocade, F5, 윈도우, 리눅스 등), 설정 예시 37장, 기본 개념 45장, 서버, 전산실과 폐쇄망 운영, 추가 증상
- 검색: 주제를 먼저 맞춤, 같은 뜻의 말 사전, 질문 예시 3,500여 개와 견주기, 물어본 제조사가 아닌 카드는 바로 답하지 않음, "asa에서"처럼 조사가 붙으면 제조사를 못 알아보던 것 수정
- "OSPF 알려줘"처럼 기술 하나를 물으면 짧은 메모가 나오던 것을 항목별 설명서로 바꿈. 라우팅, 스위칭, 기본 프로토콜, 회선과 VPN, 데이터센터, 보안, 운영, 무선, 서버, 클라우드, 전산실 143편과 용어 189개. 한 부분만 물으면 그 항목이 맨 위로, 항목 단추로 바로 이동
- "A와 B 차이"를 물으면 여러 개를 한 줄씩 늘어놓던 것을 비교표로 바꿈. 비교 카드 194장 추가(라우팅, 스위칭, 보안, VPN, 회선, 스토리지, 케이블, 서버, 무선, 클라우드, 제조사별 명령). 한쪽만 다룬 카드를 답으로 내지 않고, 비교 카드가 없으면 둘을 하나씩 보여 줌
- 명령어 사전 추가: 장비와 시스템 46종, 주제 272개, 명령 6,586개. Cisco(IOS-XE, NX-OS, IOS-XR, ASA, FTD, ACI, SD-WAN, 무선, ISE, UCS, MDS, CUCM), Juniper, Arista, Aruba, Huawei, H3C, Extreme, Dell, Ruckus, MikroTik, 국산, FortiGate, Palo Alto, Check Point, F5, Alteon, Brocade, 리눅스, 윈도우, ESXi, NSX, Proxmox, 도커, 쿠버네티스, 서버 원격 관리, NetApp, 웹, DB, 도구, 자동화, 클라우드 CLI
- 명령을 그대로 물으면 뜻, 치는 곳, 영향, 다른 장비의 같은 명령을 답함. 자주 하는 일 384가지에는 언제 쓰고 결과에서 무엇을 보는지도 붙임. 줄여 쓴 명령(`sh ip int br`), 다른 장비로 바꾸기, 두 장비 비교표, 주제별 목록, "그럼 화웨이는?" 이어 묻기
- 명령을 물었는데 어느 것인지 확실하지 않으면 하나로 단정하지 않고 가까운 것을 나란히 보여 줌. 모델이 있으면 그중에서 고르게 함
- 우리 회사 기록을 일반 지식과 따로 찾아 밀려나지 않게 함
- 뜻으로 찾기(선택): Ollama 임베딩 모델을 쓰면 전혀 다른 말로 물어도 찾음
- 명령은 한 줄씩 눌러 복사, 설정은 한 묶음으로 표시. 긴 답은 첫 줄부터 보임

### 추가: 사내 AI (사내 모델 서버로만 답하는 채팅)
- 어느 화면에서나 `AI` 버튼이나 `Alt+A`로 여는 채팅. 근거를 번호로 보여 주고, 근거 없는 답과 근거에 없는 IP를 표시
- 장애 보고서, 과거 장애, 변경 작업, 인수인계, 설정 백업, 올린 문서, 지식 카드 1,362장을 검색 (BM25, CPU만)
- 기본 지식: Cisco, VMware, Fortinet, Palo Alto, Juniper, Aruba, Windows, Linux, AWS, Azure, 도커, 쿠버네티스, 백업, 스토리지. 국산 장비, 국내 규정(접속기록, 침해사고 신고, N2SF), 기본 원리, 설정 예시, 로그 문구 해석, 상황별 점검 순서, 설계, 자동화, 운영 포함. 공식 문서를 읽고 직접 쓴 요약이며 360장에 근거 문서와 쪽(또는 주소)을 붙임
- 공식 문서 색인: 54개 문서 50,892쪽 가운데 47,117쪽의 주제어를 담아, PDF 없이도 어느 문서 몇 쪽을 볼지 알려 줌. 원문 문장은 담지 않음
- 받으면 좋은 공식 문서 목록 54개 (이미 넣은 문서 표시, 제조사 페이지 링크)
- 묻는 뜻에 맞춰 고름: 증상이면 장애 항목, 예시를 물으면 설정, 뜻을 물으면 원리
- 질문에 나온 제조사의 항목과 문서를 우선하고 다른 제조사 문서는 근거에서 뺌
- 장비 상태, 이웃, 알람, 장애 영향 범위는 서버가 계산해 근거로 전달
- 현장 용어 사전, 비밀 값 가리기, 한 명씩 차례로 답하기, 창을 닫으면 모델도 멈춤
- 올린 문서와 회사 용어를 파일 하나로 내보내고 다른 서버에서 가져오기
- 제조사 공식 문서(PDF) 보관함: 한국어 질문으로 영어 원문을 찾아 문서 이름과 쪽 번호를 붙임. 첫 장을 읽어 제조사, 제품, 버전을 자동으로 나눔. 사이트 자동 수집은 약관 때문에 넣지 않음
- 답변 속도: 평소에는 짧게 답하고 `더 자세히`로 길게, 원문에서 질문과 가까운 부분만 모델에 전달, 창을 열면 모델 미리 불러오기, 모델별 `속도 재기`
- 증상을 물으면 설정 안내보다 장애 해결 문서를 먼저 찾고, 질문한 제품의 문서를 우선
- AI 창 너비 조절 (끌기, 방향키, 두 번 클릭하면 기본값)
- 대화 탭: 여러 대화를 오가며 묻기. 답하는 도중 새 대화를 열어도 이어지고, 새로고침해도 남음. 닫은 대화는 지난 대화에서 다시 열기
- 대시보드 AI 요약, 장비 상세의 AI 에게 묻기, 지금 화면 읽기: 원인 장애와 함께 끊긴 장비를 구분하고 직전 설정 변경, 작업, 로그를 근거로 제시
- 버튼 길 안내 55개: 화면으로 이동해 눌러야 할 버튼을 표시. 대신 누르지는 않음
- 정답률 시험: 68문제를 "모델만"과 "사내 지식과 함께"로 풀어 비교
- AI 운영의 로컬 모델에도 외부에서 도는 cloud 모델을 쓸 수 없게 함
- CI에 사내 AI 시험과 랙 계산 시험 추가
- 설정과 옮기는 방법: `docs/ASSIST.md`

### 보안: CodeQL 코드 스캔 경고 정리
- 데이터 폴더 경로: ID 규칙이 `..` 를 받던 것을 고쳐 `.`/`..` 로 시작하는 이름을 거절하고, 모든 경로를 `inside()` 로 폴더 안에 있는지 확인
- 정규식: `/legacy` 제거와 EOS 텔넷 점검은 문자열 처리로, 중첩 반복 검사는 한 번 훑는 방식으로 바꿔 긴 입력에도 선형 시간
- 오류 문구: AI 작업 · 장애 주입 · Zabbix 확인 실패 시 내부 오류 내용을 화면에 보내지 않고 서버 로그에만 남김
- 화면 이동: 주소 해시가 `constructor` 같은 상속 이름이어도 함수를 호출하지 않음
- 시뮬레이션 랩: 효과 없는 치환 제거, BGP 이웃 주소를 정규식에 넣을 때 특수문자를 모두 이스케이프
- 화면 이동은 허용 목록(Map)으로만 호출, AI 분석 시작 응답에는 작업 번호만 따로 만들어 보냄

### 추가: 랙 설계 (전산실 · 랙 · 전력 · 배선 · 3D)
- 새 화면 `랙 설계`: 전산실 평면도(랙 끌어 옮기기, 냉기/열기 통로, 히트맵), 랙 편집(카탈로그에서 끌어 놓기, 앞/뒤 면, 포트·LED), 3D(실측 mm 기준, 문 열기, 투명, 케이블), 전력·발열, 배선, 내보내기
- 5단계 검증(RK101–RK509): 범위, U 겹침과 깊이, 전력(A/B 한쪽 고장 시 부하), 케이블 규격·길이·중복, 냉각·무게. 고칠 수 있는 항목은 버튼 하나로 수정
- 내보내기: 앞/뒤면 SVG, 배선도 SVG, 자재 목록(CSV), 라벨 인쇄, 점검 보고서(인쇄), 랙 JSON
- 장비 카탈로그 약 60종(참고값이며 직접 고치거나 추가 가능). 토폴로지 장비를 랙으로 가져오기, 장비 상태가 랙 LED에 반영
- 서버: `GET/PUT/DELETE /api/racks`, `/api/rack/catalog` (운영자 이상, 동시 수정은 409로 거절, `rev`). 데모 모드는 브라우저에 저장
- 3D 라이브러리 three.js(MIT)를 `frontend/vendor/`에 포함
- 랙 편집에서 포트를 끌어 다른 포트에 놓으면 케이블 연결 (이미 쓴 포트는 거절, 구리 ↔ 광은 경고)
- 3D를 EIA-310 치수에 맞춤: 앞 · 뒤 장착 레일(구멍 간격 465.1mm, 레일 사이 450mm), 본체 폭 444.5mm + 귀(브래킷), 깊은 장비는 슬라이드 레일. 앞 · 뒤 레일 간격은 랙 깊이 - 200mm로 가정
- 포트가 뒤를 향하는 네트워크 장비(데이터센터 스위치 등)는 기본으로 뒤 레일에 장착. '깊이 사용' 항목 이름을 '장착 레일'로 바꿈
- 3D에서 '뒤 절반' 장비를 실제 깊이의 절반으로 그리던 문제, 포트가 뒤에 있는 얕은 장비의 케이블이 랙 뒤쪽 끝까지 나가던 문제를 고침
- 카탈로그: Catalyst 9200-24T 깊이 300 → 350mm (판매처 사양 13.8″)
- 케이블을 실제 배선 방식으로 그림 (2D · 3D 같은 규칙): 바로 붙은 두 장비는 짧은 점퍼, 그 밖에는 포트 → 가까운 수평 정리대(3U 이내, 없으면 장비 위·아래 틈) → 가까운 쪽 세로 통로 → 상대 장비. 같은 정리대를 쓰는 두 장비는 정리대 안으로만 지나감
- 2D 정면도 · 3D 앞판 · 케이블 끝점이 같은 포트 배치(`RK.portLayout`)를 씀. 전에는 3D 케이블이 그림 속 포트와 다른 곳에 꽂혀 보였음
- 케이블이 4개 이상인데 수평 정리대가 없으면 안내(RK406, 정보)
- 빠르게 연달아 고칠 때(삭제 직후 되돌리기 등) 저장이 '먼저 고쳤습니다'(409)로 실패하던 문제: 랙마다 저장을 한 번에 하나씩 보내고, 되돌리기가 서버 rev 까지 되돌리지 않게 고침
- 3D 확대 후 위아래 이동: 휠은 마우스가 가리키는 곳으로 확대, 오른쪽 높이 막대(▲▼ · 끌기 · 휠), ↑↓ · PageUp/PageDown · Home/End, Shift+휠, 트랙패드 두 손가락 스크롤, 장비 두 번 클릭으로 다가가기. 시점 버튼을 누르면 가운데로 돌아옴
- 왼쪽 메뉴를 6개 묶음(관제 · 장비 운영 · 분석·점검 · 업무 · 설계·실습 · 시스템)으로 정리하고 접기 · 펴기 추가. 접힌 상태는 브라우저에 저장, 다른 화면으로 가면 그 묶음을 펼침. 아이콘만 보이는 좁은 메뉴와 휴대폰에서는 접지 않음

- 랙 편집에서 포트 연결 끊기: 연결된 포트를 누르거나 오른쪽 클릭 → '연결 끊기'. 장비 검사기에 '포트 · 연결' 칸 추가 (연결마다 끊기, 포트 묶음 늘리기 · 줄이기 · 삭제 · 추가. 케이블이 꽂힌 포트를 없애면 확인 후 케이블도 지움)

### 보안 점검 · 수정 (직접 공격해 보고 막은 것)
- 랙 화면 HTML 주입: 전원 피드 이름이 '전력 · 발열' 탭에 이스케이프 없이 들어가던 문제. CSP 가 스크립트 실행은 막았지만 표시는 깨졌음
- 내보낸 SVG 속성 주입: 장비 종류(kind) 같은 값이 따옴표를 닫고 속성을 추가할 수 있었음. 서버(rack.py)와 화면(rackcore.js `sanitizeRack`)이 같은 허용 목록으로 종류 · 바람 · 전원 · 장착 · 포트 · 케이블 종류를 정리하고, 색은 #RRGGBB 형식만, id 는 영문 · 숫자 · _ - 만 저장
- 데모 모드 · JSON 가져오기도 같은 정리를 거침 (전에는 서버를 거치지 않아 정리 없이 화면에 그렸음)
- 자재 목록 CSV 수식 주입: = + - @ 로 시작하는 칸 앞에 ' 를 붙임
- 인쇄 창(라벨 · 점검 보고서): 인라인 onclick 이 CSP 에 막혀 '인쇄' 버튼이 동작하지 않던 문제, 인쇄 창에서 본 창(opener)에 닿던 문제
- 깨진 JSON 본문을 보내면 500 이 나던 문제 → 모든 API 에서 400
- 노션 토큰 · 데이터베이스가 비어 있을 때 '필요한 속성 추가'가 500 → 설정을 먼저 저장하라는 400
- 랙 rev 에 문자열을 보내면 500 → 409, 이름 없는 카탈로그 장비 거절, 카탈로그 삭제 키 형식 검사 · 없는 키 404, 장애 보고서 이벤트 id 형식 검사
- 확인했지만 이미 막혀 있던 것: 로그인 없는 접근(모든 경로 401), 뷰어의 쓰기, 다른 사이트 요청(Origin · Sec-Fetch-Site · text/plain), 25MB 본문(413), 경로 조작 id, Host 이름 제한(ALLOWED_HOSTS 를 정했을 때)

### 버그 수정
- 랙 편집 화면에서 연결된 포트가 색으로 표시되지 않던 문제
- '케이블 선'을 켜면 케이블 끝점이 포트를 덮어 포트를 끌거나 누를 수 없던 문제
- 보고 있던 랙이 지워지면(다른 사용자 등) 편집 화면이 오류로 멈추던 문제
- 방화벽 키 오타로 뒤 포트 방화벽이 뒤 레일 기본값을 받지 못하던 문제

### 확인한 범위 (랙 설계)
- 계산 엔진 단위 시험 31개 (`node tests/rackcore_test.js`)
- 브라우저 자동 조작 28개 항목(실시간·데모 둘 다): 끌어 놓기, 겹침 거절, 되돌리기, 배선, 3D, 내보내기, 새로고침 후 유지, 모바일 폭
- API: 로그인 없이 401, 오래된 `rev`는 409, 범위 밖 값은 잘라냄, 중복 id는 400
- 계산 엔진 단위 시험 43개 (정리 · CSV · 포트 배치 · 점퍼 판정 추가)
- 보안 시험: `tests/security_probe.py`(모든 API 경로 × 로그인 없이 · 뷰어 · 운영자, 다른 사이트 요청, Host, 큰 본문), `tests/rack_api_security.py`(19개), `tests/rack_xss_e2e.py`(모든 칸에 주입 → 6개 탭 · 내보내기 검사, 실시간 · 데모)
- 경계 사례 `tests/rack_edge_e2e.py`, 포트 편집 `tests/rack_ports_e2e.py`
- 확인하지 못한 것: 실제 장비의 치수·전력과 카탈로그 값의 일치, GPU가 있는 PC에서의 3D 성능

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
- PNETLab의 Cisco IOS 노드 한 대(2026-12-20)로 확인: 인터페이스 수치 수집, 커뮤니티 암호문 저장, 재시작 후 SNMP 대상과 이력 복원, 지도 응답 지연 그래프 복원, `/metrics`의 401과 200 및 비밀 값 미포함 (자세한 범위는 [검증 기록](docs/VERIFICATION.md))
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
