## lin-grub | 리눅스 부팅이 GRUB에서 멈추거나 커널 패닉 | grub 멈춤 grub rescue 커널 패닉 kernel panic vfs unable to mount root 부팅 안됨 이전 커널 |
업데이트 뒤라면 부팅할 때 Shift 나 Esc 를 눌러 GRUB 메뉴에서 이전 커널을 고릅니다. 이것으로 켜지면 새 커널이나 initramfs 문제입니다.
dracut -f --regenerate-all :: RHEL, Rocky 에서 initramfs 다시 만들기
update-initramfs -u -k all :: 우분투
"Unable to mount root fs" 는 루트 디스크를 못 찾은 것입니다. 디스크 컨트롤러 드라이버나 /etc/fstab, UUID 가 바뀐 것을 봅니다.
grub rescue> 만 나오면 설치 이미지로 부팅해 복구 모드로 들어가 grub2-install 과 grub2-mkconfig -o /boot/grub2/grub.cfg 를 다시 합니다.
"not syncing: Fatal exception" 처럼 돌다가 패닉이 나면 메모리와 최근 드라이버를 의심합니다. /boot 가 100% 여도 새 커널이 반쯤 깔려 이런 일이 생깁니다.

## lin-oom | OOM killer: 메모리가 모자라 강제로 종료됨 | oom killer out of memory killed process oom_score 서비스 갑자기 죽음 |
메모리가 바닥나면 커널이 많이 쓰는 프로세스를 골라 죽입니다. DB 나 자바가 이유 없이 사라졌다면 먼저 봅니다.
dmesg -T | grep -i -E "killed process|out of memory" :: 언제 무엇을 죽였는지
free -h :: available 이 실제로 쓸 수 있는 양. free 가 적은 것은 정상
ps aux --sort=-rss | head :: 메모리를 많이 쓰는 순서
조치: 프로그램의 메모리 한도를 실제 메모리에 맞추고(자바 -Xmx, MySQL innodb_buffer_pool_size), 메모리를 늘립니다. 스왑을 2~4GB 라도 두면 순간적으로 넘칠 때 버팁니다.
컨테이너는 서버 메모리가 남아도 컨테이너 한도를 넘으면 죽고 OOMKilled 로 나옵니다. 꾸준히 늘기만 하면 프로그램의 메모리 누수입니다.

## lin-inode | 용량은 남았는데 No space left on device | inode 부족 no space left 디스크 남았는데 작은 파일 많음 df -i |
파일 개수 한도(inode)가 다 찬 것입니다. 세션 파일, 메일 큐, 캐시처럼 작은 파일이 수백만 개 쌓이면 생깁니다.
df -i :: IUse% 가 100%인지 확인
for d in /var/*; do echo "$(find $d -xdev | wc -l) $d"; done | sort -n | tail :: 파일이 많은 폴더 찾기
find /var/lib/php/sessions -type f -mtime +7 -delete :: 7일 지난 파일 지우기. 폴더를 꼭 확인
ext4 는 만들 때 inode 수가 정해져 늘릴 수 없고, xfs 는 자동으로 늘어납니다.
용량도 inode 도 남았는데 같은 오류면 사용자 할당량(quota), 도커의 로그 드라이버, inotify 감시 수 한도를 봅니다.

## lin-nofile | Too many open files | too many open files ulimit nofile 파일 디스크립터 limits.conf limitnofile |
프로세스 하나가 열 수 있는 파일과 소켓 수의 한도에 걸린 것입니다. 기본값 1024 는 웹 서버와 DB 에는 작습니다.
cat /proc/프로세스번호/limits | grep "open files" :: 실제로 적용된 한도
ls /proc/프로세스번호/fd | wc -l :: 지금 열어 둔 수
systemd 로 띄운 서비스는 /etc/security/limits.conf 를 보지 않습니다. systemctl edit 서비스 로 열어 아래를 넣고 재시작합니다.
[Service]
LimitNOFILE=65535
사람이 로그인해 띄우는 프로그램은 limits.conf 에 soft, hard nofile 을 적고 다시 로그인합니다.
수가 계속 늘기만 하면 닫지 않는 프로그램 버그입니다. 한도를 올려도 며칠 뒤 다시 납니다.

## lin-load | 로드 애버리지가 높은데 CPU는 놀 때 | load average 높음 cpu 여유 io wait d 상태 iostat 디스크 대기 리눅스 느림 |
로드 애버리지는 CPU 를 기다리는 것과 디스크를 기다리는 것을 합친 수입니다. 코어 수보다 크면 밀리는 중입니다. CPU 가 노는데 높으면 디스크나 NFS 를 기다리는 것입니다.
top :: 위쪽의 wa 가 크면 디스크 대기
ps -eo state,pid,cmd | grep "^D" :: 기다리며 멈춘 프로세스
iostat -x 1 :: 디스크마다. await 는 응답 시간(ms), %util 은 바쁜 정도, aqu-sz 는 줄 선 요청
iotop -o :: 어느 프로세스가 읽고 쓰는지
await 가 SSD 에서 5ms, 하드디스크에서 20ms 를 계속 넘으면 저장소를 의심합니다. SSD 와 RAID 는 %util 이 100%여도 여유가 있을 수 있어 await 를 함께 봅니다.
NFS 서버가 죽으면 D 상태가 쌓이면서 로드가 수백까지 오르기도 합니다. kill -9 로도 안 죽고 NFS 가 돌아오면 풀립니다.

## lin-zombie | 좀비 프로세스 | 좀비 프로세스 zombie defunct z 상태 kill 안됨 |
끝났는데 부모 프로세스가 뒷정리를 하지 않아 목록에만 남은 것입니다. CPU 와 메모리를 쓰지 않으므로 몇 개는 문제가 아닙니다.
ps -eo pid,ppid,state,cmd | awk '$3=="Z"' :: 좀비와 부모(PPID)
좀비 자체는 이미 죽어서 kill 이 듣지 않습니다. 부모 프로세스를 재시작하면 사라집니다. 수백 개씩 늘면 부모 프로그램의 버그이고, 프로세스 수 한도가 차서 새 프로세스를 못 만들 수 있습니다.
kill -9 로도 안 죽는데 Z 가 아니라 D 상태면 디스크나 NFS 응답을 기다리는 것이라 원인을 풀어야 합니다.

## lin-perm | 리눅스 파일 권한과 소유자 | 권한 755 644 chmod chown rwx permission denied setuid 리눅스 파일 권한 |
숫자 세 자리는 차례로 소유자, 그룹, 나머지입니다. 읽기 4, 쓰기 2, 실행 1 을 더합니다. 755 는 소유자가 전부, 나머지는 읽기와 실행입니다. 폴더의 실행은 '들어가기'입니다.
| 숫자 | 쓰는 곳 |
| 644 | 보통 파일 |
| 755 | 폴더, 실행 파일 |
| 600 | 개인 키, 비밀번호가 든 파일 |
| 700 | ~/.ssh 폴더 |
ls -l 파일 :: 권한과 소유자 보기
namei -l /var/www/html/index.html :: 경로 중간 폴더의 권한까지 한 번에
chown -R nginx:nginx /var/www/app :: 소유자 바꾸기
777 은 누구나 고칠 수 있어 웹 폴더에 주면 침입 통로가 됩니다. 소유자를 맞추는 것이 답입니다. 권한이 맞는데도 거부되면 SELinux 를 봅니다. 개인 키는 권한이 넓으면 ssh 가 쓰기를 거부합니다.

## lin-sudo | sudo 권한 주기 | sudo 권한 sudoers visudo wheel 그룹 비밀번호 없이 not in the sudoers file |
관리자 그룹에 넣으면 됩니다. RHEL, Rocky 는 wheel, 우분투는 sudo 그룹입니다. 다시 로그인해야 적용됩니다.
usermod -aG wheel hong :: 그룹에 추가. -a 를 빼면 다른 그룹에서 모두 빠짐
visudo -f /etc/sudoers.d/ops :: 따로 만들기. 문법을 검사해 줌
hong ALL=(root) NOPASSWD: /usr/bin/systemctl restart nginx :: 한 명령만 비밀번호 없이
sudo -l :: 내가 쓸 수 있는 것 보기
sudoers 파일을 vi 로 직접 고치다 문법이 틀리면 아무도 sudo 를 못 씁니다. 반드시 visudo 를 씁니다. vi, less, find 를 sudo 로 허용하면 그 안에서 셸을 열 수 있어 사실상 전체 권한입니다.

## lin-user | 리눅스 계정 만들기, 잠그기, 만료 | 리눅스 계정 생성 useradd 잠금 passwd -l 비밀번호 만료 chage 삭제 faillock |
useradd -m -s /bin/bash hong :: 만들기. -m 은 홈 폴더
passwd hong :: 비밀번호 정하기
usermod -L -e 1 hong :: 잠그고 만료시킴. 비밀번호와 SSH 키 로그인을 모두 막음
usermod -U -e "" hong :: 다시 풀기
chage -l hong :: 비밀번호 만료 정보
faillock --user hong --reset :: 여러 번 틀려 잠긴 것 풀기 (RHEL 8 이상)
userdel -r hong :: 홈 폴더까지 지우기
passwd -l 은 비밀번호만 막아 SSH 키로는 계속 들어올 수 있습니다. 바로 지우기보다 먼저 잠그고, 그 계정으로 도는 서비스와 cron 이 없는지 본 뒤 지웁니다.

## lin-sshkey | SSH 키로 로그인하기 | ssh 키 로그인 공개키 authorized_keys ssh-keygen 비밀번호 없이 publickey denied |
ssh-keygen -t ed25519 -C "hong@corp" :: 내 PC 에서 키 만들기. 암호를 꼭 겁니다
ssh-copy-id hong@10.10.30.10 :: 공개 키를 서버에 넣기
윈도우에는 ssh-copy-id 가 없으므로 .pub 파일의 한 줄을 서버의 ~/.ssh/authorized_keys 에 붙여 넣습니다.
안 되면 권한부터 봅니다. ~/.ssh 는 700, authorized_keys 는 600, 홈 폴더는 다른 사람이 쓸 수 없어야 합니다. 서버의 /var/log/secure 나 auth.log 에 이유가 나옵니다.
ssh -v hong@10.10.30.10 :: 어느 키를 내밀었는지 보기
키로 들어가는 것을 확인한 뒤 /etc/ssh/sshd_config 에서 PasswordAuthentication no 로 바꾸고, 접속 창을 하나 남겨 둔 채 sshd 를 다시 읽힙니다. 개인 키(.pub 이 아닌 쪽)는 남에게 보내지 않습니다.

## lin-rsync | rsync로 서버끼리 복사 | rsync 복사 동기화 파일 이전 옵션 -avz --delete dry-run 이어받기 |
바뀐 부분만 보내고, 끊겨도 다시 치면 이어서 합니다. 서버를 옮길 때 미리 여러 번 돌려 두고 마지막에 서비스를 멈춘 뒤 한 번 더 돌리면 멈추는 시간이 짧습니다.
rsync -avhn /data/ hong@10.10.30.20:/data/ :: n 은 연습. 무엇이 복사될지만 보여 줌
rsync -avhP /data/ hong@10.10.30.20:/data/ :: 실제 복사. P 는 진행률과 이어받기
rsync -avhP --bwlimit=20M ... :: 초당 20MB 로 제한
원본 끝에 / 를 붙이면 내용만, 안 붙이면 폴더째 복사합니다. --delete 는 원본에 없는 것을 대상에서 지웁니다. 방향을 거꾸로 치면 자료가 사라지므로 n 을 붙여 먼저 봅니다.
권한과 소유자까지 그대로 옮기려면 root 로 하고 -aAXH 를 씁니다.

## lin-unit | systemd 서비스 파일 만들기 | systemd 서비스 등록 unit 파일 자동 시작 systemctl enable execstart 재부팅 후 자동 실행 |
/etc/systemd/system/myapp.service 에 만듭니다.
[Unit]
Description=My App
After=network-online.target
Wants=network-online.target
[Service]
User=myapp
WorkingDirectory=/opt/myapp
ExecStart=/opt/myapp/bin/myapp --port 8080
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
systemctl daemon-reload :: 파일을 고친 뒤 꼭
systemctl enable --now myapp :: 지금 켜고 부팅 때도 켜기
journalctl -u myapp -e :: 기록 보기
ExecStart 는 전체 경로로 적습니다. 셸의 >, |, && 는 듣지 않으므로 필요하면 스크립트로 만들어 부릅니다. 제공된 서비스를 고칠 때는 원본 대신 systemctl edit 을 씁니다.

## lin-crontab | 크론탭 시간 쓰는 법 | crontab 시간 형식 분 시 일 월 요일 매일 새벽 */5 예약 |
순서는 분, 시, 일, 월, 요일(0과 7이 일요일)입니다.
| 적는 법 | 뜻 |
| 0 2 * * * | 매일 02:00 |
| */5 * * * * | 5분마다 |
| 30 8 * * 1-5 | 평일 08:30 |
| 0 3 1 * * | 매달 1일 03:00 |
crontab -e :: 내 예약 고치기
crontab -l :: 보기
0 2 * * * /opt/backup.sh >> /var/log/backup.log 2>&1 :: 결과와 오류를 파일로 남기기
cron 은 PATH 가 짧아 명령을 전체 경로로 적어야 합니다. % 는 특별한 글자라 \% 로 씁니다. 일과 요일을 함께 적으면 둘 중 하나만 맞아도 돕니다. 앞 작업이 안 끝났는데 또 도는 것은 flock -n /tmp/x.lock 을 앞에 붙여 막습니다.

## lin-swap | 리눅스 스왑 만들기와 늘리기 | 스왑 swap 추가 swapfile swappiness 스왑 사용량 높음 |
메모리가 모자랄 때 디스크를 쓰는 공간입니다. 정해진 답은 없고 서버는 2~8GB 를 두는 편이 많습니다. DB 서버는 DB 가 스왑으로 밀려나면 크게 느려지므로 메모리를 넉넉히 두고 swappiness 를 낮춥니다.
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile :: 4GB 만들어 켜기
/swapfile none swap sw 0 0 :: /etc/fstab 에 이 줄을 넣어 재부팅 뒤에도 유지
xfs 에서 오류가 나면 fallocate 대신 dd if=/dev/zero of=/swapfile bs=1M count=4096 을 씁니다.
스왑이 조금 차 있는 것은 정상입니다. vmstat 1 의 si, so 가 계속 0이 아니면 지금 밀려나는 중이라 메모리를 늘려야 합니다.

## lin-rofs | 파일 시스템이 읽기 전용으로 바뀜 | read-only file system 읽기 전용 fsck xfs_repair remount 디스크 오류 |
커널이 디스크 오류를 만나 자료를 지키려고 쓰기를 막은 것입니다. 스토리지 연결이 잠깐 끊긴 VM 에서도 흔합니다.
dmesg -T | tail -50 :: I/O error, EXT4-fs error 를 찾기
원인이 끊김이었고 저장소가 돌아왔다면 재부팅하면서 검사하는 것이 안전합니다. mount -o remount,rw / 로 풀 수도 있지만 손상된 채로 쓰면 더 망가질 수 있습니다.
fsck -y /dev/sdb1 :: ext4 검사. 마운트를 푼 상태에서만
xfs_repair /dev/sdb1 :: xfs 검사. 마운트를 푼 상태에서만
smartctl -a /dev/sda :: 물리 디스크 상태. Reallocated, Pending 이 늘면 교체
VM 이라면 다른 VM 도 같은 시각에 그랬는지 봅니다. 여러 대면 저장소나 경로 문제입니다. 검사하기 전에 가능하면 디스크 복사본을 뜹니다.

## lin-distro | 리눅스 배포판 고르기와 지원 종료 | centos 7 종료 rocky alma rhel ubuntu 차이 지원 종료 eol 배포판 선택 이전 | url~Red Hat: RHEL Life Cycle~https://access.redhat.com/support/policy/updates/errata
| 배포판 | 보안 업데이트 끝 |
| CentOS 7 | 2024-06-30 (끝남) |
| RHEL, Rocky, Alma 8 | 2029-05-31 |
| RHEL, Rocky, Alma 9 | 2032-05-31 |
| RHEL, Rocky, Alma 10 | 2035-05-31 |
| 우분투 22.04 | 2027년 봄 (유료 Pro 는 더 김) |
| 우분투 24.04 | 2029년 봄 (유료 Pro 는 더 김) |
Rocky 와 AlmaLinux 는 RHEL 과 거의 같게 만든 무료판입니다. 제조사 기술 지원이 필요하거나 DB, ERP 가 인증한 OS 가 정해져 있으면 RHEL 을 삽니다.
CentOS 7 에서 9 로는 바로 올릴 수 없어 새 서버를 만들어 옮기는 편이 빠르고 안전합니다. 10은 오래된 CPU 에서 설치되지 않습니다. 날짜는 바뀔 수 있으니 공식 페이지로 확인하세요.

## lin-patch | 운영 서버에 리눅스 업데이트해도 되나 | yum update dnf 업데이트 운영 서버 패치 보안만 재부팅 필요 되돌리기 history undo |
해야 하지만 전체를 한 번에 올리면 DB, 커널, PHP 까지 함께 바뀔 수 있습니다. 시험 서버 → 이중화의 한쪽 → 나머지 순서로 합니다.
dnf check-update :: 무엇이 바뀌는지 보기
dnf upgrade --security :: 보안 관련만
dnf versionlock add mysql-server :: 올리면 안 되는 것 고정 (versionlock 플러그인)
dnf history undo last :: 마지막 작업 되돌리기
needs-restarting -r :: 재부팅이 필요한지. 우분투는 /var/run/reboot-required 파일이 있는지
작업 전에 VM 스냅샷이나 백업을 받고, 설정 파일이 .rpmnew 로 따로 생겼는지 확인합니다. 커널과 glibc, openssl 은 재부팅하거나 서비스를 다시 켜야 실제로 적용됩니다.

## lin-sysctl | 커널 값(sysctl) 바꾸기 | sysctl 커널 파라미터 튜닝 somaxconn tcp ip_forward 적용 영구 |
인터넷의 튜닝 목록을 통째로 붙여 넣지 말고, 증상과 이어진 값만 하나씩 바꿉니다. 지금 커널의 기본값은 대부분 괜찮습니다.
| 값 | 언제 |
| net.core.somaxconn, net.ipv4.tcp_max_syn_backlog | 접속이 몰릴 때 연결이 버려짐. nstat 의 ListenOverflows 가 늘어남 |
| net.ipv4.ip_local_port_range | 밖으로 나가는 연결이 많아 포트가 모자람 |
| net.ipv4.ip_forward | 라우터, 컨테이너 호스트로 쓸 때 1 |
| vm.swappiness | DB 서버에서 1~10 |
| vm.max_map_count | 엘라스틱서치가 262144 이상을 요구 |
sysctl -w net.core.somaxconn=4096 :: 지금만 적용
echo "net.core.somaxconn=4096" > /etc/sysctl.d/90-app.conf && sysctl --system :: 재부팅 뒤에도 유지
바꾸기 전 값을 적어 두고 효과가 없으면 되돌립니다. tcp_tw_recycle 은 없어진 값이고 켜면 NAT 뒤 사용자가 끊깁니다.

## lin-ports | TIME_WAIT가 많거나 나가는 포트가 모자람 | time_wait 많음 포트 고갈 cannot assign requested address ephemeral port 소켓 ss |
한 서버가 같은 상대(IP와 포트)로 맺을 수 있는 연결은 2만 8천 개쯤입니다. 연결을 짧게 맺고 끊기를 되풀이하면 TIME_WAIT 가 60초씩 남아 포트가 모자랍니다.
ss -s :: 상태별 수
ss -tan state time-wait | awk '{print $4}' | sort | uniq -c | sort -rn | head :: 어느 상대로 많은지
해결 순서: 1) 연결을 재사용하게 함(HTTP keep-alive, DB 연결 풀) 2) net.ipv4.ip_local_port_range 를 10240 65000 으로 넓힘 3) net.ipv4.tcp_tw_reuse=1 4) 상대 IP 를 늘림
TIME_WAIT 는 정상적으로 끝난 흔적이라 많아도 문제가 없으면 둡니다. CLOSE_WAIT 가 쌓이는 것은 우리 프로그램이 소켓을 닫지 않은 버그입니다. 재시작하면 잠시 풀리지만 개발자가 고쳐야 합니다.

## lin-journal | journalctl로 로그 찾기 | journalctl 사용법 systemd 로그 시간 필터 재부팅 전 로그 저장 persistent |
journalctl -u nginx -e :: 한 서비스의 마지막 부분
journalctl -u nginx -f :: 실시간
journalctl --since "2026-12-28 09:00" --until "10:00" -p err :: 시간과 오류 수준으로 거르기
journalctl -b -1 -e :: 지난번 부팅 때의 마지막. 갑자기 꺼진 원인을 볼 때
journalctl -k :: 커널 메시지
journalctl --disk-usage :: 차지한 용량
-b -1 이 안 나오면 재부팅할 때 지워지게 돼 있는 것입니다. mkdir -p /var/log/journal 을 만들고 systemctl restart systemd-journald 를 하면 남습니다.
로그가 안 쌓이면 디스크가 찼는지, rsyslog 가 떠 있는지, 프로그램이 다른 파일에 쓰는지 차례로 봅니다. 너무 많이 쏟아지면 journald 가 일부를 버리고 Suppressed 라고 남깁니다.

## lin-samba | 리눅스로 공유 폴더 만들기(Samba) | 삼바 samba 서버 구축 smb.conf 공유 폴더 윈도우 접속 smbpasswd |
dnf install samba :: 설치. 우분투는 apt install samba
/etc/samba/smb.conf 끝에 넣습니다.
[share]
path = /srv/share
valid users = @staff
writable = yes
create mask = 0660
directory mask = 0770
smbpasswd -a hong :: 삼바 비밀번호. 리눅스 계정이 먼저 있어야 함
testparm :: 문법 검사
systemctl enable --now smb :: 켜기. 우분투는 smbd
윈도우에서 \\서버IP\share 로 엽니다. 안 되면 TCP 445 방화벽, 폴더의 리눅스 권한, SELinux(semanage fcontext -a -t samba_share_t "/srv/share(/.*)?" 다음 restorecon -Rv /srv/share)를 봅니다. SMB1 은 켜지 않습니다.

## lin-hacked | 리눅스 서버가 침입당했는지 확인 | 해킹 확인 침입 흔적 악성코드 채굴 cpu 100 이상한 프로세스 last crontab authorized_keys |
고치기 전에 증거부터 남깁니다. 네트워크를 끊되 전원은 끄지 않고, VM 이면 메모리를 포함한 스냅샷을 뜹니다.
last -Fi | head -30 :: 언제 어디서 로그인했는지
ss -tupn :: 밖으로 나가는 이상한 연결
ps auxf :: 이름이 이상하거나 /tmp, /dev/shm 에서 도는 프로세스
ls -la /proc/프로세스번호/exe :: 실제 실행 파일 위치. (deleted) 면 의심
for u in $(cut -d: -f1 /etc/passwd); do crontab -l -u $u 2>/dev/null; done :: 모든 사용자의 예약 작업
find / -name authorized_keys -exec ls -la {} \; :: 몰래 넣은 SSH 키
find /etc /usr/bin -mtime -7 -type f :: 최근 바뀐 파일
rpm -Va | grep "^..5" :: 설치 뒤 내용이 바뀐 파일
침입이 맞으면 지우고 계속 쓰지 말고 새로 설치해 백업 자료만 옮깁니다. 숨은 뒷문을 다 찾기는 어렵습니다. 그 서버에 있던 비밀번호와 키는 모두 바꿉니다.

## lin-harden | 리눅스 서버 처음 세울 때 보안 | 리눅스 보안 설정 기본 하드닝 root 로그인 막기 ssh 포트 방화벽 불필요 서비스 |
1. 최신으로 올리고 필요 없는 서비스를 끕니다. ss -tlnp 로 밖에 열린 포트를 확인
2. 사람마다 계정을 만들고 sudo 로만 관리. 공용 root 비밀번호를 돌려 쓰지 않음
3. /etc/ssh/sshd_config: PermitRootLogin no, PasswordAuthentication no(키를 넣은 뒤), AllowGroups 로 들어올 그룹 제한
4. 방화벽으로 관리 대역에서만 SSH 허용. 인터넷에 22번을 그대로 열지 않음
5. 로그인 여러 번 실패하면 잠그기(faillock, fail2ban)
6. 로그를 다른 서버로도 보내기. 침입자는 그 서버의 로그를 지움
7. 시각 동기화(chrony), SELinux 는 끄지 않고 유지
8. 백업과 되살리기 시험
sshd -t :: SSH 설정 문법 검사. 이것을 하고 다시 읽히며, 기존 접속 창을 닫지 않은 채 새 창으로 접속되는지 확인합니다.

## lin-vi | vi에서 고치고 저장하고 나가기 | vi vim 저장 종료 나가기 사용법 단축키 :wq insert |
i :: 쓰기 시작
Esc :: 쓰기를 멈추고 명령으로
:w :: 저장
:q! :: 저장하지 않고 나가기
:wq :: 저장하고 나가기
/글자 :: 찾기. n 은 다음, N 은 이전
dd :: 한 줄 지우기. 5dd 는 다섯 줄
yy 다음 p :: 한 줄 복사해 붙이기
u :: 되돌리기
G, gg :: 맨 끝, 맨 처음으로
:%s/옛말/새말/gc :: 전체에서 하나씩 물어보며 바꾸기
:set number :: 줄 번호
화면이 멈춘 것 같으면 Ctrl+S 를 누른 것이니 Ctrl+Q 로 풉니다. 설정 파일은 cp 파일 파일.bak 으로 먼저 복사해 둡니다. 읽기 전용이라고 나오면 sudo 로 다시 엽니다.

## lin-text | grep, find, awk, sed 자주 쓰는 것 | grep find awk sed 사용법 예시 로그 검색 문자열 찾기 파일 찾기 xargs |
grep -rn "10.10.30.5" /etc :: 폴더 안 모든 파일에서 찾기. n 은 줄 번호
grep -C3 -i error app.log :: 앞뒤 세 줄 함께, 대소문자 무시
find /var -size +500M -exec ls -lh {} \; :: 500MB 넘는 파일
find /backup -name "*.tar.gz" -mtime +30 :: 30일 지난 파일. 확인한 뒤 끝에 -delete
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head :: 접속이 많은 IP 순서
awk -F: '$3>=1000{print $1}' /etc/passwd :: 일반 사용자 목록
sed -i.bak 's/10.1.1.1/10.1.1.2/g' app.conf :: 바꾸고 원본은 .bak 으로
tail -f app.log | grep --line-buffered ERROR :: 실시간으로 오류만
-delete 와 sed -i 는 되돌릴 수 없으니 빼고 한 번 돌려 결과를 본 뒤 붙입니다.

## lin-deleted | 지웠는데 디스크 용량이 안 줄어듦 | 삭제했는데 용량 그대로 lsof deleted df du 차이 로그 삭제 |
프로그램이 지운 파일을 아직 열고 있으면 공간이 돌아오지 않습니다. du 로는 안 보이고 df 에는 남습니다.
lsof +L1 :: 지워졌지만 열려 있는 파일과 프로세스
systemctl restart 서비스 :: 그 서비스를 다시 켜면 돌아옴
: > /proc/프로세스번호/fd/번호 :: 재시작할 수 없을 때 파일 내용만 비우기. 번호는 lsof 의 FD 칸
다른 이유: 스냅샷이 잡고 있음(LVM, NetApp), 마운트된 폴더 아래에 옛 파일이 숨어 있음(다른 곳에 mount --bind / /mnt 로 확인), ext4 가 root 몫으로 5% 를 떼어 둔 것(tune2fs -m 1 로 줄임).
쓰는 중인 로그는 rm 대신 truncate -s 0 파일 로 비웁니다.
