## mo-grafana | Grafana와 Prometheus로 감시 화면 만들기 | 그라파나 grafana prometheus 대시보드 만들기 snmp exporter node exporter 시계열 zabbix 비교 |
Prometheus 는 정해진 간격으로 값을 가져와 쌓는 저장소, Grafana 는 여러 곳의 값을 그래프로 그리는 화면입니다. 서버에는 node_exporter 를, 네트워크 장비에는 snmp_exporter 를 가운데 둡니다.
| 도구 | 어울리는 곳 |
| Zabbix | 장비와 서버를 한 번에. 알림과 목록까지 갖춤 |
| PRTG, SolarWinds | 설정이 쉽고 유료 |
| Prometheus + Grafana | 컨테이너와 서버가 많고 직접 꾸미려는 곳 |
| LibreNMS | 네트워크 장비 위주, 무료 |
화면을 만들 때: 맨 위에는 지금 문제가 있는지 한눈에, 그다음 회선과 코어, 자세한 것은 아래. 한 화면에 열 개 안쪽. 벽에 띄울 것과 분석할 것을 나눕니다.
rate(ifHCInOctets{instance="10.10.99.1"}[5m])*8 :: 들어온 트래픽 bps. 64비트 카운터(HC)를 써야 1G 이상에서 안 틀림
회선 용량의 80% 에 선을 그어 두면 보는 사람이 바로 압니다. 자료 보관 기간과 디스크를 먼저 정합니다.

## mo-fatigue | 알림이 너무 많을 때 | 알림 피로 알람 너무 많음 임계값 조정 중복 제거 의존성 등급 새벽 호출 오탐 |
받아도 할 일이 없는 알림은 없앱니다. 다음을 묻고 정리하세요. '이 알림을 받으면 지금 무엇을 해야 하나?'
| 등급 | 뜻 | 보내는 곳 |
| 긴급 | 지금 사람이 움직여야 함 | 전화, 문자 |
| 주의 | 오늘 안에 볼 것 | 메신저 |
| 기록 | 나중에 찾아볼 것 | 화면에만 |
줄이는 방법:
- 한 번이 아니라 5분 이어질 때 울리기. CPU 95% 가 10초 나온 것은 문제가 아님
- 회복 기준을 다르게(80% 에 울리고 70% 에 풀기)
- 위쪽 장비가 죽으면 아래 장비 알림은 막기(의존 관계)
- 같은 원인은 하나로 묶기
- 작업 시간에는 미리 끄기
- 사용자 PC 가 붙은 포트의 켜짐과 꺼짐은 알림에서 빼기
기준은 평소 값을 2주 보고 정합니다. 한 달에 한 번 많이 울린 순서로 열 개를 뽑아 고치거나 지웁니다. 알림이 하루 수십 개를 넘으면 진짜 장애도 놓칩니다.

## mo-syslog | 로그 서버 만들기와 로그 모으기 | 로그 서버 구축 rsyslog syslog-ng graylog elk 수집 보관 용량 엘라스틱 elasticsearch kibana |
작게 시작하면 리눅스 rsyslog 한 대로 됩니다.
/etc/rsyslog.d/10-net.conf 에 넣습니다.
module(load="imudp") input(type="imudp" port="514")
module(load="imtcp") input(type="imtcp" port="514")
template(name="PerHost" type="string" string="/var/log/net/%FROMHOST-IP%/%$year%-%$month%-%$day%.log")
*.* action(type="omfile" dynaFile="PerHost")
systemctl restart rsyslog; ss -lun | grep 514 :: 켜고 듣고 있는지 확인. 방화벽 514 열기
ELK 는 모으고(Logstash, Beats), 찾고(Elasticsearch), 보여 주는(Kibana) 묶음입니다. 로그가 하루 수십 GB 이고 검색과 화면이 필요하면 씁니다. Graylog 는 네트워크 로그에 더 간단합니다.
용량 = 초당 건수 × 300바이트 × 86,400 × 보관 일수. 방화벽이 초당 500건이면 하루 13GB, 1년 4.7TB 이고 압축하면 10분의 1쯤입니다.
모든 장비의 시각을 NTP 로 맞추고, 오래된 파일을 압축하고 지우는 규칙과 디스크 알림을 겁니다. 로그 서버는 관리자도 함부로 지울 수 없게 권한을 나눕니다.

## mo-flow | NetFlow/sFlow로 누가 회선을 쓰는지 보기 | netflow sflow 활용 트래픽 분석 회선 사용량 상위 사용자 ntopng 수집기 ipfix |
SNMP 는 '회선이 90% 찼다'까지, NetFlow 는 '누가 어디로 무엇을 보내서'까지 알려 줍니다. 통화 내역서처럼 내용이 아니라 출발지, 목적지, 포트, 양을 남깁니다.
쓰는 곳: 회선을 많이 쓰는 PC 찾기, 서버 이전 전에 통신 관계 파악, 새벽에 밖으로 나가는 대량 통신(유출 의심), 증설 근거
| 방식 | 특징 |
| NetFlow v9, IPFIX | 흐름마다 기록. 자세함 |
| sFlow | 패킷 몇천 개 중 하나를 뽑음. 가볍고 어림값 |
수집기: 무료는 ntopng(일부 유료), nfdump, ElastiFlow. 상용은 SolarWinds, PRTG
인터넷 쪽과 서버 쪽 라우팅 인터페이스의 들어오는 방향에만 켭니다. 안팎 모두 켜면 두 번 세어집니다. 장비 CPU 를 보고, 부담되면 1000 분의 1 로 뽑습니다. 활성 시간(active timeout)을 60초로 줄여야 오래 이어지는 전송이 그래프에 뾰족하게 몰리지 않습니다.
HTTPS 안의 내용이나 주소의 경로는 보이지 않습니다. 직원 사용 기록이 되므로 보는 사람과 보관 기간을 정합니다.

## mo-apm | APM과 서버 감시에서 볼 숫자 | apm 응용 성능 모니터링 제니퍼 와탭 스카우터 트랜잭션 느린 구간 응답 시간 서버 지표 |
APM 은 요청 하나가 프로그램, DB, 외부 연동에서 각각 몇 초를 썼는지 보여 줍니다. '네트워크가 느린 것 같다'는 말을 끝낼 수 있는 자료입니다. 국내는 제니퍼, 와탭, 해외는 Datadog, Dynatrace, 무료는 Scouter, Pinpoint, OpenTelemetry 계열이 있습니다.
서버에서 볼 것:
| 항목 | 주의 |
| CPU | 5분 평균 80% 이상, 또는 부하 평균이 코어 수보다 큼 |
| 메모리 | 남은 양 10% 미만, 스왑이 계속 늘어남 |
| 디스크 | 용량 80%, 응답 시간 20ms 이상 |
| 네트워크 | 오류와 버림, 회선 70% |
| 서비스 | 포트가 열렸나, 웹 응답 번호와 시간, 인증서 남은 날 |
사용자 눈으로 재는 것(로그인 화면을 1분마다 열어 보기)이 가장 중요합니다. 서버 숫자가 모두 정상이어도 이것이 실패하면 장애입니다.
응답 시간은 평균보다 95퍼센타일을 봅니다. 평균은 느린 몇 사람을 감춥니다.

## py-start | 네트워크 엔지니어의 파이썬 시작하기 | 파이썬 시작 배우는 순서 네트워크 자동화 입문 설치 venv 첫 스크립트 netmiko |
문법을 다 배우고 시작하지 말고 매주 손으로 하는 일 하나를 고릅니다. 설정 백업이 가장 좋습니다. 장비를 바꾸지 않아 안전합니다.
순서: 변수와 목록 → 파일 읽고 쓰기 → 반복 → 함수 → 예외 처리 → Netmiko 로 show 명령 → 엑셀(openpyxl)로 정리 → 설정 배포
python -m venv venv :: 이 일만을 위한 방 만들기. 윈도우는 venv\Scripts\activate
pip install netmiko
from netmiko import ConnectHandler
import getpass
pw = getpass.getpass()
for ip in open("ips.txt").read().split():
    try:
        with ConnectHandler(device_type="cisco_ios", host=ip, username="netadm", password=pw) as c:
            open(f"{ip}.txt", "w", encoding="utf-8").write(c.send_command("show running-config"))
        print(ip, "완료")
    except Exception as e:
        print(ip, "실패", e)
지킬 것: 비밀번호를 코드에 적지 않기, 처음에는 보기 명령만, 바꾸는 스크립트는 한 대에서 시험하고 되돌리는 방법까지 만들기, 실패한 장비를 꼭 남기기. 그다음에는 Git 으로 버전을 남기고 Ansible 로 넘어가면 됩니다.

## py-bulk | 장비 여러 대에 명령 한꺼번에 내리기 | 여러 장비 명령 일괄 실행 동시 스위치 50대 설정 배포 스크립트 ansible netmiko 병렬 |
| 방법 | 어울리는 때 |
| SecureCRT, Xshell 여러 창에 입력 | 10대 안쪽, 급할 때 |
| Python(Netmiko) | 장비마다 값이 조금씩 다를 때 |
| Ansible | 되풀이하고 여러 명이 함께 쓸 때 |
| 제조사 관리 도구 | 이미 갖춘 곳(Catalyst Center, FortiManager) |
from concurrent.futures import ThreadPoolExecutor
def job(ip): ...  # 접속해서 보내고 결과를 돌려줌
with ThreadPoolExecutor(10) as ex: results = list(ex.map(job, ips))
동시에 10대쯤이 적당합니다. 인증 서버(TACACS+)가 한꺼번에 몰려 거절하는 일이 있습니다.
안전하게: 1) 바꾸기 전 설정을 모두 백업 2) 한 대 → 다섯 대 → 나머지 3) 접속이 끊길 수 있는 변경(관리 VLAN, 기본 경로, 접속 허용 목록)은 일괄로 하지 않기 4) 보낸 뒤 결과를 읽어 오류 문장(% Invalid)이 있는지 검사 5) 맞게 됐는지 확인한 다음 저장
리눅스 서버는 ansible all -m shell -a "uptime" 이면 됩니다.

## py-regex | 정규식 기초 | 정규식 regex 정규표현식 ip 주소 찾기 패턴 grep 로그에서 뽑기 예시 |
글자의 모양을 적어 찾는 방법입니다.
| 기호 | 뜻 |
| . | 아무 글자 하나 |
| \d, \w, \s | 숫자, 글자, 빈칸 |
| * + ? | 0번 이상, 1번 이상, 있거나 없거나 |
| {1,3} | 1~3번 |
| ^ $ | 줄의 처음과 끝 |
| [abc], [^abc] | 이 중 하나, 이것이 아닌 것 |
| (…) | 묶어서 뽑기. 안에 세로줄을 넣으면 '또는' |
grep -oE "([0-9]{1,3}\.){3}[0-9]{1,3}" log.txt | sort | uniq -c | sort -rn :: IP 를 뽑아 많은 순으로
grep -E "down|err-disabled" sw.log :: 둘 중 하나가 있는 줄
re.findall(r"^(\S+)\s+up\s+up", text, re.M) :: 파이썬. 줄마다 첫 칸
시스코에서도 씁니다. show ip bgp regexp ^65001$ 는 경로가 65001 하나뿐인 것, show run | include ^interface|description 은 그 두 가지로 시작하는 줄입니다.
점(.)은 아무 글자라서 IP 의 점은 \. 로 씁니다. .* 는 가장 길게 잡으므로 짧게 잡으려면 .*? 로 합니다. 복잡해지면 정규식 대신 TextFSM 같은 도구를 씁니다.

## py-api | REST API와 토큰, curl 쓰는 법 | rest api 뜻 호출 방법 토큰 인증 curl 예시 json get post 상태 코드 postman |
프로그램끼리 웹 주소로 주고받는 방법입니다. 주소는 대상, 방식은 할 일입니다.
| 방식 | 할 일 |
| GET | 읽기 |
| POST | 새로 만들기 |
| PUT, PATCH | 통째로 바꾸기, 일부만 바꾸기 |
| DELETE | 지우기 |
curl -s -H "Authorization: Bearer $TOKEN" https://nms.corp.local/api/devices | jq . :: 읽어서 보기 좋게
curl -X POST -H "Content-Type: application/json" -d '{"name":"SW1"}' https://... :: 만들기
curl -o /dev/null -s -w "%{http_code} dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} 첫응답=%{time_starttransfer} 전체=%{time_total}\n" https://사이트 :: 어디서 느린지
응답 번호: 200 성공, 201 만들어짐, 400 내용이 틀림, 401 인증 안 됨, 403 권한 없음, 404 없음, 429 너무 자주, 500 서버 오류
토큰은 비밀번호와 같습니다. 코드와 깃에 넣지 말고 환경 변수나 비밀 저장소에 두고, 필요한 권한과 기간만 줍니다. 새어 나갔으면 지우고 새로 만듭니다. 깃에 한 번 올라간 것은 지워도 기록에 남습니다. 인증서 오류를 -k 로 넘기는 것은 시험할 때만 합니다.

## py-cicd | CI/CD와 네트워크 설정 배포 | ci cd 뜻 파이프라인 github actions jenkins 자동 배포 네트워크 설정 검증 gitops |
CI 는 코드를 올릴 때마다 자동으로 검사하는 것, CD 는 통과한 것을 자동으로 배포하는 것입니다. Jenkins, GitHub Actions, GitLab CI 가 대표입니다.
네트워크에도 씁니다: 설정을 깃에 올림 → 문법과 회사 규칙 검사(비밀번호 평문, 빠진 NTP) → 가상 환경에서 시험 → 사람 승인 → 배포 → 확인 → 실패하면 되돌리기
네트워크 담당자가 개발팀에게 자주 받는 요청: 빌드 서버가 외부 저장소(GitHub, npm, Docker Hub)에 나가게, 저장소가 사내 서버를 부르게(웹훅), 배포 서버가 운영 서버의 22 나 6443 에 닿게. 도메인 기준으로 열어야 하는데 IP 가 자주 바뀌므로 방화벽의 FQDN 객체나 프록시를 씁니다.
배포 도구는 운영 서버 전체에 명령을 내릴 수 있어 공격자가 노립니다. 관리 화면을 인터넷에 열지 않고, 비밀값은 도구의 비밀 저장 기능에 두고, 운영 배포에는 사람 승인을 넣습니다. 처음에는 검사까지만 자동으로 하고 배포는 손으로 합니다.

## py-chat | 장애를 메신저로 보내기 | 슬랙 팀즈 웹훅 알림 보내기 카카오워크 잔디 텔레그램 봇 스크립트 자동 알림 |
웹훅은 정해진 주소로 글을 보내면 채팅방에 올라가는 기능입니다.
curl -X POST -H "Content-Type: application/json" -d '{"text":"[장애] SW3F-02 응답 없음 14:03"}' https://hooks.slack.com/services/... :: 슬랙
팀즈는 예전 커넥터 방식이 없어지는 중이라 '워크플로(Power Automate)'에서 웹훅 주소를 만들어 씁니다.
알림에 넣을 것: 무엇이, 언제부터, 얼마나 심한지, 어디를 보면 되는지(감시 화면 링크), 처음 할 일. '장비 이상'만 오면 다시 찾아봐야 합니다. 회복됐을 때도 보냅니다.
주의: 주소를 아는 사람은 누구나 글을 올릴 수 있으니 깃에 넣지 않습니다. 장비 비밀번호나 설정을 보내지 않습니다. 사내 서버에서 밖으로 나가는 443 을 열어야 합니다. 인터넷이 끊기는 장애는 메신저로 알릴 수 없으므로 문자나 LTE 로 가는 길을 하나 더 둡니다. 채팅방을 '긴급'과 '기록'으로 나눕니다.

## py-ping | 여러 IP에 한꺼번에 핑 보내기 | 여러 ip 핑 일괄 ping 스크립트 파워셸 배치 fping nmap 살아있는 ip 확인 대역 스캔 |
fping -a -g 10.10.10.0/24 2>/dev/null :: 리눅스. 응답한 것만
nmap -sn 10.10.10.0/24 :: 핑과 ARP 로 찾기. 우리 네트워크에만
1..254 | ForEach-Object -Parallel { if (Test-Connection "10.10.10.$_" -Count 1 -Quiet -TimeoutSeconds 1) {"10.10.10.$_"} } -ThrottleLimit 50 :: 파워셸 7
for /L %i in (1,1,254) do @ping -n 1 -w 200 10.10.10.%i | find "TTL=" :: 명령 프롬프트. 배치 파일에서는 %%i
시각과 함께 계속 남기기(파워셸):
while($true){ $r=Test-Connection 8.8.8.8 -Count 1 -EA SilentlyContinue; "$(Get-Date -f 'HH:mm:ss') $(if($r){'OK'}else{'실패'})" | Tee-Object -Append ping.txt; sleep 1 }
작업 전에 목록의 응답을 저장해 두고 작업 뒤 결과와 비교하면 빠진 것이 바로 보입니다. 윈도우 PC 는 방화벽 때문에 핑에 답하지 않을 수 있으니 같은 대역이면 arp -a 나 스위치의 ARP 표로 확인합니다. 회사 전체를 한꺼번에 빠르게 훑으면 보안 장비가 스캔으로 잡으니 미리 알립니다.

## py-yaml | YAML 오류와 들여쓰기 | yaml 문법 오류 들여쓰기 탭 콜론 ansible kubernetes json 차이 검사 |
규칙: 들여쓰기는 빈칸(보통 2칸), 탭은 안 됨, 콜론 뒤에 한 칸, 목록은 - 뒤에 한 칸. 같은 수준은 정확히 같은 칸에서 시작
| 오류 문장 | 흔한 이유 |
| found character '\t' | 탭이 들어감 |
| mapping values are not allowed here | 값 안에 콜론이 있거나 들여쓰기가 어긋남 |
| did not find expected key | 따옴표나 괄호를 안 닫음, 칸이 안 맞음 |
따옴표가 필요한 것: 콜론이나 # 이 든 글, *, @, % 로 시작하는 값, yes, no, on, off(참/거짓으로 바뀜), 010 같은 숫자, 1.20 같은 버전(1.2 로 줄어듦), 22:22 같은 포트 묶음
python -c "import yaml,sys; yaml.safe_load(open(sys.argv[1]))" a.yml :: 문법 검사
yamllint a.yml, ansible-playbook --syntax-check a.yml, kubectl apply --dry-run=server -f a.yml :: 용도별 검사
편집기에서 빈칸 표시를 켜고 탭을 빈칸 2개로 바꾸게 설정합니다. 웹이나 메신저에서 복사하면 안 보이는 글자가 섞이니 오류 줄을 지우고 직접 다시 쳐 봅니다.

## py-cronfail | 예약 작업이 실패한 것을 알아채기 | 크론 실패 알림 예약 작업 감시 안 돌았음 하트비트 dead man switch 중복 실행 flock 백업 실패 |
가장 무서운 것은 실패 알림이 아니라 '아예 안 돈' 것입니다. 그래서 성공했을 때 신호를 보내고, 정한 시각까지 신호가 없으면 알리게 합니다.
0 2 * * * /opt/backup.sh >> /var/log/backup.log 2>&1 && curl -fsS https://감시서버/ping/ID :: 성공하면 신호
0 2 * * * flock -n /tmp/backup.lock /opt/backup.sh :: 앞의 것이 안 끝났으면 건너뛰기
스크립트 첫 줄에 set -euo pipefail 을 넣으면 중간에 실패한 것을 넘어가지 않습니다.
성공 여부는 종료 코드만 보지 말고 결과물로 봅니다. 백업이면 파일이 오늘 날짜인지, 크기가 어제의 절반보다 작지 않은지.
find /backup -name "*.gz" -mtime -1 -size +10M | grep -q . || echo "백업 없음" :: 하루 안의 10MB 넘는 파일이 없으면 알리기
윈도우 작업 스케줄러는 '마지막 실행 결과'가 0x0 이어야 정상입니다. 계정 비밀번호가 바뀌면 조용히 멈춥니다. 한 달에 한 번 모든 예약 작업의 목록과 마지막 성공 날짜를 눈으로 훑습니다.
