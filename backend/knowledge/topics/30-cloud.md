## cl-cost | 클라우드 비용이 많이 나올 때 | 클라우드 비용 절감 요금 aws 비용 많이 예약 인스턴스 데이터 전송료 nat 게이트웨이 미사용 자원 |
비용 화면(AWS Cost Explorer 등)을 서비스별, 날짜별로 봐서 갑자기 커진 것부터 찾습니다.
자주 새는 곳: 꺼 두었지만 디스크는 남은 서버, 주인 없는 디스크와 스냅샷, 쓰지 않는 공인 IP, 밖으로 나가는 데이터 전송료, 가용 영역 사이 통신, NAT 게이트웨이를 지나는 대용량(S3 는 게이트웨이 엔드포인트로 돌리면 무료), 로그를 무기한 쌓아 둔 것, 밤과 주말에도 켜진 개발 서버.
줄이는 순서: 1) 안 쓰는 것 지우기 2) 사용률이 10% 인 서버 크기 줄이기 3) 개발 서버를 밤에 끄기 4) 계속 쓸 것은 1년이나 3년 약정 5) 오래된 자료는 싼 보관 등급으로
미리 막기: 예산 알림을 걸고, 자원마다 담당 부서 꼬리표(태그)를 붙입니다. 액세스 키가 유출되면 하룻밤에 수천만 원이 나올 수 있어 갑자기 늘면 채굴도 의심합니다.

## cl-region | 리전과 가용 영역 | 리전 가용영역 az 차이 서울 리전 이중화 멀티 az 센터 |
리전은 도시 단위의 지역(서울, 도쿄)이고, 가용 영역(AZ)은 한 리전 안에서 전기와 건물이 나뉜 데이터센터 묶음입니다.
서버와 DB 를 가용 영역 두 곳에 나눠 두면 센터 하나가 멈춰도 버팁니다. 같은 리전의 영역 사이는 지연이 보통 2ms 안쪽이라 한 서비스처럼 쓸 수 있습니다. 리전 전체가 멈추는 일에 대비하려면 다른 리전에 백업이나 DR 을 둡니다.
서브넷은 가용 영역 하나에만 속하므로 영역마다 서브넷을 만듭니다. 영역 사이 통신에도 요금이 붙습니다. 영역 이름(ap-northeast-2a)은 계정마다 실제 센터가 다를 수 있어 다른 회사와 맞출 때는 영역 ID 로 비교합니다.

## aws-iam | AWS 권한 오류(AccessDenied) | iam 권한 에러 accessdenied not authorized 정책 역할 액세스 키 최소 권한 root 계정 |
오류 문장에 '누가, 무엇을, 어디에'가 적혀 있습니다. 그 세 가지를 허용한 정책이 있는지 봅니다.
허용이 있어도 막히는 경우: 어딘가에 명시적 거부(Deny)가 있음, 조직 정책(SCP), 권한 경계, 자원 쪽 정책(S3 버킷 정책, KMS 키 정책), 조건(IP, 다단계 인증)이 안 맞음. 거부가 하나라도 있으면 항상 거부가 이깁니다.
aws sts get-caller-identity :: 지금 내가 누구로 접속했는지. 다른 계정인 경우가 많음
aws iam simulate-principal-policy --policy-source-arn ARN --action-names s3:GetObject :: 허용되는지 시험
지킬 것: 서버에는 액세스 키 대신 역할(Role)을 붙입니다. root 계정은 다단계 인증을 걸고 쓰지 않습니다. 키를 코드나 깃에 넣지 않습니다. 권한은 필요한 것만 주고 석 달에 한 번 안 쓰는 키를 지웁니다.

## aws-s3 | S3 접근 거부(403)와 공개 설정 | s3 403 access denied 버킷 정책 퍼블릭 액세스 차단 미리 서명된 url 업로드 안됨 |
순서대로 봅니다. 1) 접속한 계정이 맞는지 2) IAM 정책에 s3:GetObject 가 있고 자원 끝이 버킷이름/* 인지 3) 버킷 정책에 거부가 없는지 4) 퍼블릭 액세스 차단이 켜져 있는지 5) 암호화 키(KMS) 권한이 있는지 6) 다른 계정이 올린 파일이라 소유자가 다른지
파일이 없어도 목록 보기 권한이 없으면 404 가 아니라 403 이 나옵니다.
사내에서만 안 되면 회사 방화벽이나 VPC 엔드포인트 정책을 봅니다.
버킷을 통째로 공개하지 마세요. 개인정보 유출 사고의 단골 원인입니다. 외부에 잠깐 줄 때는 만료 시간이 있는 '미리 서명된 URL'을, 웹 공개는 CloudFront 를 앞에 둡니다. 삭제와 덮어쓰기에 대비해 버전 관리를 켭니다.

## aws-tgw | VPC 여러 개 잇기(피어링, Transit Gateway) | 트랜짓 게이트웨이 tgw vpc 피어링 차이 여러 vpc 연결 허브 라우팅 |
피어링은 VPC 두 개를 1:1 로 잇습니다. A-B, B-C 를 이어도 A 에서 C 로는 못 갑니다. Transit Gateway 는 가운데 라우터처럼 여러 VPC 와 온프레미스 VPN, 전용선을 한곳에 모읍니다.
두세 개면 피어링이 싸고 간단합니다. 네다섯 개를 넘거나 사내와도 이어야 하면 Transit Gateway 를 씁니다. 붙인 개수와 지나간 양에 요금이 붙습니다.
이었는데 통신이 안 되면: 양쪽 서브넷 라우팅 표에 상대 대역이 있는지, 보안 그룹과 네트워크 ACL, Transit Gateway 의 라우팅 표에 연결(association)과 전파(propagation)가 됐는지.
VPC 대역이 겹치면 이을 수 없습니다. 만들기 전에 회사 전체 IP 계획표에 넣어 두세요.

## cl-backup | 클라우드에 있는 서버와 DB 백업 | 클라우드 백업 스냅샷 ebs rds 자동 백업 다른 계정 리전 복사 공동 책임 |
해야 합니다. 클라우드 회사는 기계와 건물을 책임지고, 지운 자료와 잘못 고친 설정은 쓰는 쪽 책임입니다(공동 책임).
- 서버 디스크: 스냅샷을 매일 자동으로. 여러 디스크를 쓰면 같은 시점에
- DB: 관리형 DB 는 자동 백업 보관 일수를 늘리고(기본이 짧음) 특정 시점으로 되돌리기가 켜졌는지 확인. DB 를 지우면 자동 백업도 함께 지워지는 설정에 주의
- 다른 계정이나 다른 리전에 한 벌 더. 관리자 계정이 털리면 같은 계정의 스냅샷도 지워짐
- 네트워크와 보안 그룹 설정은 Terraform 같은 코드로 남김
- 분기에 한 번 실제로 되살려 시간을 잼
Microsoft 365 나 구글 워크스페이스의 메일과 파일도 휴지통 보관 기간이 지나면 되살릴 수 없으므로 따로 백업하는 회사가 많습니다.

## cl-autoscale | 오토스케일링 | 오토스케일링 자동 확장 asg 트래픽 늘면 서버 추가 쿨다운 헬스 체크 |
사용량에 따라 서버 수를 자동으로 늘리고 줄이는 기능입니다. 죽은 서버를 새것으로 바꿔 주는 역할도 합니다.
쓰려면 서버를 언제 지워도 되게 만들어야 합니다. 로그인 세션, 올린 파일, 로그를 서버 안에 두지 않고 Redis, S3, 로그 서비스로 뺍니다.
안 늘어날 때: 최대 개수에 걸림, 가용 영역에 자원 부족, 서브넷의 남은 IP 부족, 이미지가 부팅에 실패해 계속 지워짐.
늘었다 줄었다 하면: 기준이 너무 가까움(예: 60% 에 늘리고 55% 에 줄임), 헬스 체크 유예 시간이 부팅 시간보다 짧음.
새 서버가 뜨는 데 몇 분이 걸리므로 갑자기 몰리는 행사는 시작 전에 미리 늘려 둡니다. DB 연결 수가 서버 수만큼 늘어 DB 가 먼저 막히는 일도 흔합니다.

## cl-serverless | 서버리스(Lambda 등) | 서버리스 뜻 lambda 함수 콜드 스타트 서버 없이 장단점 |
서버가 없는 것이 아니라 서버 관리를 클라우드가 맡는 방식입니다. 코드만 올리면 요청이 있을 때 실행되고 쓴 만큼만 냅니다.
어울리는 일: 가끔 도는 작업, 파일이 올라오면 처리하기, 알람 보내기, 사용량이 들쭉날쭉한 API. 어울리지 않는 일: 늘 바쁜 서비스(오히려 비쌈), 오래 걸리는 작업(Lambda 는 한 번에 15분까지), 연결을 오래 붙잡는 프로그램.
한동안 안 쓰다 부르면 준비하느라 첫 응답이 늦습니다(콜드 스타트).
네트워크에서 챙길 것: 사내나 VPC 안의 DB 에 닿으려면 함수를 VPC 에 붙여야 하고, 붙이면 인터넷으로 나갈 때 NAT 가 필요합니다. 나가는 IP 가 고정이 아니라 거래처 방화벽에 등록하려면 NAT 의 고정 IP 를 씁니다.

## cl-public | 공공기관이 클라우드를 쓸 때(CSAP) | csap 공공 클라우드 보안 인증 등급 상 중 하 국가망 n2sf 공공기관 디지털서비스 이용지원 |
공공기관은 클라우드 보안 인증(CSAP)을 받은 서비스를 쓰는 것이 원칙이었습니다. 시스템의 중요도에 따라 상, 중, 하로 나누고, 하 등급은 논리적으로 나눈 민간 영역도 쓸 수 있게 했습니다. 국내 업체의 공공 전용 구역(네이버, KT, NHN 등)은 민간용과 화면과 주소가 다릅니다.
국가 망 보안체계(N2SF)가 들어오면서 등급 기준과 심사 방식이 바뀌는 중입니다. 제안이나 설계 전에 KISA 의 클라우드 보안 인증 누리집과 국가정보원의 최신 지침을 꼭 확인하세요.
네트워크에서 챙길 것: 기관과 클라우드를 잇는 전용선이나 VPN, 공공 전용 구역에서만 되는 상품인지, 인터넷 접점의 보안 장비, 접속 기록 보관.
계약은 디지털서비스 이용지원시스템을 통하면 수의 계약이 가능한 경우가 있습니다.

## cl-migrate | 서버를 클라우드로 옮기는 순서 | 클라우드 마이그레이션 이전 순서 리프트 앤 시프트 온프레미스 평가 이관 전환 6r |
1. 목록: 서버, OS 버전, 사용량, 서로 통신하는 관계. 통신 관계는 방화벽 로그나 NetFlow 로 확인해야 정확합니다.
2. 나누기: 그대로 옮길 것, DB 만 관리형으로 바꿀 것, 새로 살 것(SaaS), 그냥 끌 것, 남겨 둘 것
3. 바탕: 계정 구조, IP 대역(사내와 겹치지 않게), 전용선이나 VPN, DNS, 로그, 권한
4. 시험 이전: 덜 중요한 것으로 한 번. 걸린 시간과 요금을 잼
5. 자료 복제 → 전환 날 서비스를 멈추고 마지막 복제 → DNS 변경 → 확인. 옛 서버는 한두 주 꺼 둔 채 보관
DNS 의 TTL 은 전날까지 300초로 줄입니다.
흔한 문제: 코드에 박힌 IP, MAC 이나 하드웨어 키에 묶인 라이선스, 지원하지 않는 옛 OS, 사내에 남은 서버와의 왕복 지연으로 느려짐(DB 와 응용 서버는 함께 옮김), 나가는 전송료.

## cl-gwlb | 클라우드 방화벽과 기본 보안 설정 | 클라우드 보안 설정 처음 계정 mfa 로그 cloudtrail 보안 그룹 0.0.0.0/0 관리 포트 공개 |
처음 할 일: root 다단계 인증, 관리자 계정 따로, 모든 리전의 작업 기록(CloudTrail) 켜서 다른 계정에 저장, 예산 알림, 위협 탐지(GuardDuty 등) 켜기, S3 전체 공개 차단.
보안 그룹에서 22, 3389, DB 포트를 0.0.0.0/0 으로 열지 않습니다. 몇 분 안에 자동 공격이 들어옵니다. 관리 접속은 Session Manager 나 VPN 으로 합니다.
공인 IP 는 로드밸런서와 NAT 에만 주고 서버는 사설 서브넷에 둡니다. 서버가 메타데이터(169.254.169.254)로 권한을 얻는 방식은 IMDSv2 만 허용합니다.
한 달에 한 번: 열린 보안 그룹, 90일 넘은 액세스 키, 쓰지 않는 계정을 봅니다.

## k8s-crash | 파드가 CrashLoopBackOff | crashloopbackoff 파드 재시작 반복 컨테이너 바로 종료 exit code 137 1 liveness |
컨테이너가 켜지자마자 죽고, 쿠버네티스가 간격을 늘려 가며 다시 켜는 상태입니다. 클러스터 문제보다 프로그램 문제가 많습니다.
kubectl logs 파드 --previous :: 죽기 직전 로그. 가장 먼저
kubectl describe pod 파드 :: Last State 의 Exit Code 와 Events
| 종료 코드 | 뜻 |
| 1, 2 | 프로그램 오류. 설정, 환경 변수, DB 접속 실패 |
| 127 | 실행 파일이 없음 |
| 126 | 실행 권한 없음 |
| 137 | 메모리 한도를 넘거나(OOMKilled) 강제 종료 |
| 143 | 정상 종료 신호를 받음. liveness 실패일 때도 |
켜지는 데 오래 걸리는 프로그램은 startupProbe 를 넣습니다. ConfigMap 이나 Secret 이름이 틀리면 CreateContainerConfigError 로 나옵니다.
로그가 비어 있으면 command 를 sleep 3600 으로 바꿔 띄운 뒤 안으로 들어가 직접 실행해 봅니다.

## k8s-image | 파드가 ImagePullBackOff | imagepullbackoff errimagepull 이미지 못 받음 레지스트리 인증 사설 저장소 x509 rate limit 폐쇄망 |
kubectl describe pod 파드 의 Events 문장으로 가릅니다.
- not found, manifest unknown: 이미지 이름이나 태그 오타
- unauthorized, denied: 로그인이 필요. imagePullSecrets 를 만들어 파드나 서비스 계정에 붙임
- x509 unknown authority: 사설 인증서. 노드의 containerd 가 사내 CA 를 믿게 등록
- i/o timeout, no such host: 노드에서 저장소로 가는 길, DNS, 프록시
- toomanyrequests: 도커 허브의 횟수 제한. 로그인하거나 사내 저장소에 받아 둠
kubectl create secret docker-registry regcred --docker-server=reg.corp.local --docker-username=사용자 --docker-password=<비밀번호> :: 인증 정보 만들기
crictl pull 이미지 :: 노드에서 직접 받아 보기
폐쇄망은 필요한 이미지를 사내 저장소(Harbor)에 미리 넣고 이름을 그 주소로 바꿉니다. 태그를 latest 로 쓰면 노드마다 다른 것이 돌 수 있습니다.

## k8s-ingress | 인그레스로 접속이 안 되거나 404, 502, 503 | 쿠버네티스 인그레스 ingress 안됨 404 502 503 컨트롤러 gateway api ingress-nginx 종료 | url~Kubernetes: Ingress NGINX Retirement~https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/
밖 → 로드밸런서 → 인그레스 컨트롤러 → 서비스 → 파드 순서로 하나씩 봅니다.
- 접속 자체가 안 됨: 컨트롤러 서비스의 EXTERNAL-IP 가 pending. 사내라면 MetalLB 같은 것이 필요
- 404: 도메인(Host)이나 경로가 규칙과 안 맞음. ingressClassName 이 비었는지
- 503: 서비스에 연결된 파드가 없음. kubectl get endpointslices -l kubernetes.io/service-name=서비스
- 502: 파드가 응답을 끊음. targetPort 가 프로그램 포트와 같은지
curl -H "Host: app.corp.local" http://컨트롤러IP/ :: DNS 없이 시험
많이 쓰던 커뮤니티판 ingress-nginx 는 2026년 3월로 관리가 끝나 새 취약점이 나와도 고쳐지지 않습니다. Gateway API 를 지원하는 다른 컨트롤러로 옮길 계획을 세우세요. 이름이 비슷한 F5 의 NGINX Ingress Controller 는 다른 제품입니다.

## k8s-cni | 쿠버네티스 네트워크가 도는 방식(CNI) | cni calico cilium flannel 파드 네트워크 서비스 clusterip nodeport 네트워크 폴리시 파드 통신 |
파드마다 IP 가 하나씩 있고 NAT 없이 서로 통신하는 것이 원칙입니다. 그 길을 만들어 주는 것이 CNI 플러그인(Calico, Cilium, Flannel)입니다.
| 서비스 종류 | 쓰임 |
| ClusterIP | 클러스터 안에서만 |
| NodePort | 모든 노드의 30000~32767 포트로 |
| LoadBalancer | 외부 로드밸런서와 IP 하나 |
노드가 다른 파드끼리만 안 되면 노드 사이가 막힌 것입니다. VXLAN 은 UDP 4789(Flannel 은 8472), Calico BGP 는 TCP 179, IP-in-IP 는 프로토콜 4 를 노드 사이에 엽니다. 겉포장만큼 MTU 를 줄여야 큰 응답이 멈추지 않습니다.
파드 대역(예: 10.244.0.0/16)과 서비스 대역(10.96.0.0/12)이 사내 IP 와 겹치면 그쪽 서버로 못 갑니다. 만든 뒤에는 바꾸기 어려우니 IP 계획에 먼저 넣습니다.
NetworkPolicy 는 기본이 모두 허용이고, 하나라도 걸면 그 파드는 적은 것만 허용됩니다. Flannel 만으로는 듣지 않습니다.

## k8s-cert | 쿠버네티스 인증서 만료와 etcd 백업 | 쿠버네티스 인증서 만료 kubeadm certs renew x509 expired etcd 백업 snapshot 컨트롤 플레인 |
kubeadm 으로 만든 클러스터의 내부 인증서는 1년짜리입니다. 버전을 올리면 저절로 갱신되지만 1년 넘게 손대지 않으면 어느 날 kubectl 이 안 됩니다. 돌던 파드는 계속 돕니다.
kubeadm certs check-expiration :: 남은 날
kubeadm certs renew all :: 갱신. 그다음 컨트롤 플레인 파드를 다시 띄우고 ~/.kube/config 를 새 admin.conf 로 바꿈
노드의 kubelet 인증서는 자동으로 바뀌지만 오래 꺼 둔 노드는 다시 가입시켜야 할 수 있습니다.
클러스터의 모든 설정은 etcd 에 있습니다. 매일 백업하고 다른 곳으로 복사합니다.
etcdctl snapshot save /backup/etcd-$(date +%F).db --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key
/etc/kubernetes/pki 폴더도 함께 백업합니다. 앱이 쓰는 볼륨 자료는 etcd 에 없으므로 Velero 같은 도구로 따로 받습니다.

## k8s-helm | 헬름(Helm)으로 프로그램 설치하기 | 헬름 helm 차트 values install upgrade rollback 폐쇄망 |
쿠버네티스용 설치 꾸러미 도구입니다. 여러 YAML 을 틀(차트)로 묶고, 환경마다 다른 값만 values.yaml 에 적습니다.
helm repo add 이름 주소 :: 차트 저장소 등록
helm show values 이름/차트 > values.yaml :: 바꿀 수 있는 값 뽑기
helm upgrade --install 앱 이름/차트 -f values.yaml -n 네임스페이스 :: 설치하거나 올리기
helm template ... :: 실제로 만들어질 YAML 만 보기
helm history 앱, helm rollback 앱 2 :: 이력과 되돌리기
차트 버전을 꼭 고정합니다(--version). kubectl 로 직접 고친 것은 다음 upgrade 때 덮어써집니다. 폐쇄망은 helm pull 로 받은 .tgz 와 그 안의 이미지 목록을 함께 옮깁니다.

## docker-exit | 도커 컨테이너가 바로 꺼짐 | 도커 컨테이너 바로 종료 exited 0 1 137 로그 보기 docker logs 재시작 정책 |
컨테이너는 안의 첫 프로그램이 끝나면 함께 꺼집니다. 뒤에서 도는(데몬) 방식으로 켜면 바로 꺼집니다.
docker ps -a :: 꺼진 것까지. STATUS 의 종료 코드
docker logs --tail 100 -f 이름 :: 로그
docker inspect 이름 --format '{{.State.ExitCode}} {{.State.OOMKilled}}' :: 메모리 때문에 죽었는지
docker run -it --entrypoint sh 이미지 :: 안으로 들어가 직접 실행해 보기
docker exec -it 이름 sh :: 켜져 있는 것에 들어가기
종료 코드 0 은 할 일을 마치고 끝난 것, 1 은 프로그램 오류, 125 는 docker 명령 잘못, 137 은 메모리 초과나 강제 종료입니다.
서버를 재부팅해도 켜지게 하려면 --restart unless-stopped 를 줍니다. 포트가 이미 쓰이고 있으면 port is already allocated 로 시작하지 못합니다.

## docker-volume | 컨테이너를 지웠더니 자료가 사라짐(볼륨) | 도커 볼륨 데이터 사라짐 bind mount 저장 위치 컨테이너 자료 보존 백업 |
컨테이너 안에 쓴 파일은 컨테이너를 지우면 함께 사라집니다. 남겨야 할 것은 볼륨이나 서버 폴더에 붙입니다.
docker run -v dbdata:/var/lib/mysql ... :: 볼륨. 도커가 관리
docker run -v /srv/app/conf:/etc/app:ro ... :: 서버 폴더를 그대로 붙임(바인드). ro 는 읽기 전용
docker volume ls :: 볼륨 목록
docker run --rm -v dbdata:/d -v $(pwd):/b alpine tar czf /b/dbdata.tgz -C /d . :: 볼륨 백업
컨테이너만 지웠고 볼륨이 남아 있으면 같은 이름으로 다시 붙이면 살아납니다. docker compose down -v 와 docker system prune --volumes 는 볼륨까지 지우므로 조심하세요. DB 는 파일 복사보다 덤프로 백업해야 온전합니다.

## docker-compose | 도커 컴포즈로 여러 컨테이너 묶기 | docker compose 사용법 compose.yaml 예시 up down 여러 컨테이너 |
compose.yaml 한 파일에 적어 함께 켜고 끕니다. 서비스 이름이 곧 서로를 부르는 주소가 됩니다.
services:
  web:
    image: nginx:1.27
    ports: ["8080:80"]
    depends_on: [app]
    restart: unless-stopped
  app:
    image: reg.corp.local/app:1.4
    environment:
      DB_HOST: db
    env_file: .env
  db:
    image: postgres:17
    volumes: ["dbdata:/var/lib/postgresql/data"]
volumes:
  dbdata:
docker compose up -d :: 켜기. 고친 것만 다시 만듦
docker compose logs -f app :: 로그
docker compose pull && docker compose up -d :: 새 이미지로 바꾸기
docker compose down :: 끄고 컨테이너 지우기. 볼륨은 남음
depends_on 은 켜는 순서만 맞추고 준비될 때까지 기다리지는 않습니다. DB 가 뜨기 전에 앱이 죽으면 healthcheck 와 condition: service_healthy 를 씁니다. 비밀번호는 .env 에 두고 깃에 올리지 않습니다.

## docker-registry | 사내 이미지 저장소(Harbor) | 사설 레지스트리 harbor 도커 이미지 저장소 폐쇄망 이미지 옮기기 docker save load insecure |
폐쇄망이나 여러 서버에서 같은 이미지를 쓰려면 사내 저장소가 필요합니다. Harbor 는 웹 화면, 권한, 취약점 검사, 다른 저장소에서 복제하기를 갖춘 무료 제품입니다.
docker save nginx:1.27 | gzip > nginx.tgz :: 인터넷 되는 곳에서 파일로
docker load < nginx.tgz :: 폐쇄망에서 풀기
docker tag nginx:1.27 reg.corp.local/lib/nginx:1.27 && docker push reg.corp.local/lib/nginx:1.27 :: 사내 저장소에 올리기
인증서는 사내 CA 로 만들고, 쓰는 서버의 /etc/docker/certs.d/reg.corp.local/ca.crt 에 넣습니다. insecure-registries 로 검사를 끄는 것은 시험용으로만 합니다.
오래된 이미지가 쌓여 디스크가 차므로 최근 10개만 남기는 규칙과 정리 작업을 함께 겁니다.

## b-mesh | 서비스 메시(Istio 등) | 서비스 메시 istio linkerd 사이드카 mtls 마이크로서비스 통신 |
작은 서비스 수십 개가 서로 부를 때, 재시도와 암호화, 통신 기록, 조금씩 새 버전으로 보내기를 프로그램 대신 맡아 주는 층입니다. 파드 옆에 대리 프로그램(사이드카)을 붙이거나 노드마다 하나씩 두는 방식이 있습니다. Istio, Linkerd, Cilium 이 대표입니다.
서비스가 열 개 안쪽이면 득보다 복잡함이 큽니다. 서비스 사이를 모두 암호화해야 하거나, 어느 구간이 느린지 추적해야 할 때 검토합니다.
네트워크 담당자가 알아 둘 것: 파드 사이 통신이 mTLS 로 암호화돼 중간에서 캡처해도 내용이 안 보입니다. 접속이 거부되면 방화벽이 아니라 메시의 권한 정책일 수 있습니다. 사이드카가 503 을 돌려주면 응답 헤더와 기록의 표시(UF, UH, NR 등)로 이유를 봅니다.
