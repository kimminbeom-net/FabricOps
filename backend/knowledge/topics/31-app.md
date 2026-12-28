## app-502 | 502, 503, 504, 499는 어디 문제인가 | 502 503 504 499 차이 bad gateway gateway timeout nginx 프록시 뒤 서버 로드밸런서 |
모두 앞단(로드밸런서, Nginx)이 뒤의 응용 서버 때문에 내는 번호입니다. 앞단까지는 잘 왔으니 사용자 PC 와 회선은 대개 정상입니다.
| 번호 | 뜻 | 먼저 볼 곳 |
| 502 | 뒤 서버가 연결을 거부하거나 이상한 답을 줌 | 응용 서버가 떠 있나, 포트가 맞나 |
| 503 | 보낼 서버가 없음, 점검 중 | 헬스 체크에서 모두 빠졌나 |
| 504 | 뒤 서버가 제시간에 답하지 않음 | 느린 쿼리, 외부 API, 스레드 가득 참 |
| 499 | 사용자가 기다리다 끊음(Nginx 만의 번호) | 느린 것이 원인 |
응용 서버에서 직접 curl -v http://127.0.0.1:8080/ 을 해 봅니다. 여기서도 안 되면 응용 프로그램, 여기서는 되는데 앞단에서 안 되면 두 서버 사이의 포트, 방화벽, 이름 풀이입니다.
504 를 없애려고 시간 제한만 늘리면 느린 요청이 쌓여 전체가 멈출 수 있습니다.

## app-nginx | Nginx 설정 검사와 적용 | nginx 설정 문법 확인 nginx -t reload 로그 위치 server_name location 순서 |
nginx -t :: 문법 검사. 고치면 반드시
nginx -T | less :: 읽어 들인 전체 설정. 다른 파일에 같은 이름이 있는지 찾기
systemctl reload nginx :: 끊지 않고 적용
tail -f /var/log/nginx/error.log :: 이유가 여기 나옴
적용이 안 되는 이유: conf.d 나 sites-enabled 에 없는 파일을 고침, server_name 이 안 맞아 첫 번째 서버 블록(default_server)으로 감, location 우선순위(= 정확히 일치 → ^~ → 정규식 → 가장 긴 앞부분), proxy_pass 끝의 / 유무로 경로가 달라짐.
큰 파일 올리기가 413 이면 client_max_body_size 를, 502 와 함께 upstream sent too big header 가 나오면 proxy_buffer_size 를 키웁니다.

## app-apache | Apache(httpd) 확인과 로그 읽기 | 아파치 httpd 로그 access_log error_log configtest maxrequestworkers 가상 호스트 |
apachectl configtest :: 문법 검사
apachectl -S :: 어느 도메인이 어느 설정으로 가는지
tail -f /var/log/httpd/error_log :: 우분투는 /var/log/apache2/error.log
access_log 한 줄: 접속한 IP, 시각, 요청, 응답 번호, 보낸 크기, 어디서 왔는지, 브라우저. 앞에 로드밸런서가 있으면 모두 그 IP 로 찍히므로 X-Forwarded-For 를 남기게 형식을 바꿉니다.
awk '{print $9}' access_log | sort | uniq -c | sort -rn :: 응답 번호별 수
awk '{print $1}' access_log | sort | uniq -c | sort -rn | head :: 많이 들어온 IP
"server reached MaxRequestWorkers setting" 은 동시에 받을 수 있는 수를 넘은 것입니다. 늘리기 전에 뒤 서버가 느려 요청이 쌓인 것인지 먼저 봅니다. 포트를 못 잡으면 (98)Address already in use 가 나옵니다.

## app-tomcat | 톰캣이 뜨지 않거나 응답이 없음 | 톰캣 tomcat 안떠 기동 실패 catalina.out 포트 8080 8005 스레드 maxthreads 자바 버전 |
logs/catalina.out 과 localhost.날짜.log 를 봅니다. 응용 프로그램이 못 뜬 이유는 뒤쪽 파일에 있는 경우가 많습니다.
- Address already in use: 앞의 프로세스가 덜 죽음. ps -ef | grep java 로 확인
- UnsupportedClassVersionError: 자바 버전이 낮음
- DB 접속 오류로 시작을 못 함: 주소, 계정, 방화벽
- 켜졌는데 몇 분씩 걸림: 난수 부족(haveged 나 rng-tools), 인터넷이 안 되는 곳에서 DTD 를 받으려 함
떠 있는데 응답이 없으면 스레드가 다 찼는지 봅니다.
jstack 프로세스번호 > /tmp/t1.txt :: 스레드가 무엇을 하는지. 10초 간격으로 세 번 떠서 비교
대부분이 같은 자리(DB 응답, 외부 연동)에서 기다리면 그쪽이 원인입니다. server.xml 의 maxThreads 기본은 200 입니다. DB 연결 풀보다 스레드만 늘리면 줄만 길어집니다.

## app-heap | 자바 OutOfMemoryError | 자바 힙 메모리 부족 outofmemory heap space metaspace gc 힙 덤프 xmx was 느림 |
| 문장 | 뜻 |
| Java heap space | 힙이 모자람. 누수거나 한 번에 너무 많이 읽음 |
| GC overhead limit exceeded | 치우기만 하다 일을 못 함. 힙 부족과 같음 |
| Metaspace | 클래스가 너무 많음. 재배포를 되풀이하면 생김 |
| unable to create native thread | 스레드가 너무 많거나 OS 한도 |
jstat -gcutil 프로세스번호 1000 :: O 칸(오래된 영역)이 95% 근처에 붙어 있고 FGC 가 계속 늘면 부족
jcmd 프로세스번호 GC.heap_dump /tmp/heap.hprof :: 힙 덤프. 잠깐 멈추고 힙 크기만큼 디스크를 씀
시작 옵션에 -XX:+HeapDumpOnOutOfMemoryError 를 넣어 두면 다음에 터질 때 자동으로 남습니다. 덤프에는 개인정보가 들어 있을 수 있어 외부로 보낼 때 주의합니다.
-Xmx 는 서버 메모리의 50~70% 안에서 -Xms 와 같게 잡습니다. 재시작하면 며칠 괜찮다가 다시 느려지는 것은 누수이므로 개발팀에 덤프를 넘깁니다.

## app-pool | DB 연결 풀이 꽉 참 | 커넥션 풀 고갈 connection pool exhausted timeout waiting for connection hikari 반납 누수 active |
응용 프로그램이 DB 연결 몇 개를 미리 만들어 돌려 쓰는데, 모두 쓰이고 있어 새 요청이 기다리다 실패한 것입니다. 네트워크가 끊긴 것이 아닙니다.
원인을 가르는 법: DB 에서 지금 돌고 있는 쿼리를 봅니다.
- 오래 도는 쿼리가 많음: 느린 쿼리나 잠금이 원인. 풀을 늘려도 DB 만 더 힘들어짐
- 쉬고 있는(sleep, idle in transaction) 연결이 많음: 프로그램이 연결을 돌려주지 않는 누수
- DB 의 최대 연결 수에 걸림: 서버 대수 × 풀 크기가 DB 한도를 넘음
크기는 크다고 좋지 않습니다. DB 서버 코어 수의 2~4배에서 시작합니다. 서버를 늘리면 합계가 함께 늘어나는 것을 잊지 마세요.
급할 때는 DB 에서 오래 도는 쿼리를 끊고 응용 서버를 한 대씩 재시작합니다. 방화벽이 쉬는 연결을 몰래 끊는 것도 비슷한 증상을 만듭니다. 이때는 새벽이나 점심 뒤 첫 요청만 실패합니다.

## db-slow | DB가 느릴 때 볼 순서 | db 느림 슬로우 쿼리 실행 계획 인덱스 락 cpu 디스크 데이터베이스 성능 |
1. 전부 느린가, 한 화면만 느린가. 한 화면이면 그 쿼리입니다.
2. 잠금에 막혀 있는 세션이 있는지 봅니다. 있으면 막고 있는 쪽을 처리합니다.
3. 지금 오래 도는 쿼리를 찾습니다.
SHOW FULL PROCESSLIST; :: MySQL. Time 이 큰 것
SELECT pid, now()-query_start AS t, state, wait_event_type, left(query,80) FROM pg_stat_activity WHERE state<>'idle' ORDER BY t DESC; :: PostgreSQL. 오래 도는 순서
SELECT session_id, blocking_session_id, wait_type, wait_time FROM sys.dm_exec_requests WHERE session_id>50; :: MSSQL. 막은 세션과 기다리는 이유
4. 서버의 CPU, 메모리, 디스크 응답 시간. 디스크가 20ms 를 넘으면 저장소 쪽
5. 실행 계획(EXPLAIN)에서 전체를 다 읽는지(Full Scan, Seq Scan) 확인
갑자기 느려졌으면 최근 바뀐 것부터 봅니다. 새 배포, 자료 급증, 통계 정보가 오래됨, 백업이나 집계 작업과 겹침. 네트워크인지는 서버에서 직접 같은 쿼리를 돌려 비교하면 갈립니다.

## db-lock | DB 잠금(Lock)과 데드락 | 락 lock 데드락 deadlock 블로킹 멈춤 kill 세션 트랜잭션 커밋 안함 1205 ora-00060 |
잠금은 한 사람이 고치는 동안 다른 사람을 기다리게 하는 정상 기능입니다. 고치고 커밋하지 않은 채 두면 뒤의 모두가 줄을 섭니다. 데드락은 둘이 서로를 기다리는 것으로, DB 가 한쪽을 자동으로 실패시킵니다.
SELECT * FROM sys.innodb_lock_waits\G :: MySQL. 막은 쪽과 막힌 쪽
SELECT pid, pg_blocking_pids(pid), query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0; :: PostgreSQL. 막은 프로세스 번호
EXEC sp_who2; :: MSSQL. BlkBy 칸이 막은 세션
SELECT sid, serial#, blocking_session, event FROM v$session WHERE blocking_session IS NOT NULL; :: Oracle. 막은 세션과 기다리는 이유
막은 세션을 끊으면(KILL 번호, pg_terminate_backend, ALTER SYSTEM KILL SESSION) 하던 일이 되돌려집니다. 큰 작업이면 되돌리는 데 더 오래 걸리므로 무엇을 하던 것인지 먼저 확인하고 담당자와 상의합니다.
데드락이 되풀이되면 프로그램이 표를 고치는 순서를 맞추고 트랜잭션을 짧게 해야 합니다.

## db-ora-net | 오라클 접속 오류(ORA-12541, 12154, 12514, 12170) | ora-12541 ora-12154 ora-12514 ora-12170 리스너 tnsnames tnsping 1521 접속 안됨 |
| 번호 | 뜻 | 할 일 |
| ORA-12154 | 접속 이름을 못 찾음 | 내 PC 의 tnsnames.ora, TNS_ADMIN 위치 |
| ORA-12541 | 서버에 리스너가 없음 | 서버에서 lsnrctl status, start |
| ORA-12514 | 리스너는 있는데 그 서비스를 모름 | DB 가 떠 있는지, 서비스 이름 |
| ORA-12170, 12535 | 시간 초과 | 방화벽, IP, 1521 |
| ORA-01017 | 계정이나 비밀번호 틀림 | 대소문자 구분 |
| ORA-28000 | 계정 잠김 | ALTER USER 이름 ACCOUNT UNLOCK |
tnsping 이름 :: 리스너까지 닿는지. DB 가 정상인지는 모름
lsnrctl services :: 리스너가 아는 서비스 목록
DB 를 방금 켰다면 1분쯤 뒤 리스너에 등록됩니다. 급하면 ALTER SYSTEM REGISTER; 를 합니다.
처음 접속은 1521 인데 그다음 다른 포트로 옮겨 가는 구성이면 방화벽에서 1521 만 열어서는 안 됩니다. RAC 는 SCAN 주소와 VIP 까지 모두 엽니다.

## db-ora-space | 오라클 공간 부족(테이블스페이스, 아카이브 로그) | 테이블스페이스 부족 ora-01653 ora-00257 아카이브 로그 가득 rman delete fra datafile 추가 |
아카이브 로그 자리가 차면(ORA-00257) DB 전체가 멈춥니다. 가장 급한 상황입니다.
SELECT * FROM v$recovery_file_dest; :: 자리(FRA)와 사용량
crosscheck archivelog all; delete archivelog all completed before 'sysdate-2'; :: RMAN 에서. 이틀 지난 것 지우기. 백업이 끝났는지 먼저 확인
ALTER SYSTEM SET db_recovery_file_dest_size=500G; :: 디스크 여유가 있으면 한도 늘리기
운영체제에서 rm 으로 지우면 오라클은 모르고 계속 찼다고 여깁니다. 지웠다면 RMAN 에서 crosscheck 를 해야 풀립니다.
테이블스페이스가 모자라면(ORA-01653, 01654) 파일을 더합니다.
ALTER TABLESPACE USERS ADD DATAFILE '/oradata/users02.dbf' SIZE 10G AUTOEXTEND ON MAXSIZE 30G;
백업이 며칠 실패하면 아카이브 로그가 지워지지 않아 이렇게 됩니다. 백업 결과를 매일 확인하고 80% 에서 알람을 겁니다.

## db-mssql | MSSQL 접속 실패와 트랜잭션 로그 가득 참 | mssql sql server 접속 안됨 18456 1433 tcp 사용 트랜잭션 로그 꽉참 9002 로그 백업 ldf |
접속 실패는 번호로 가릅니다. 18456 은 포트는 되는데 계정 문제입니다. 서버의 오류 로그에 상태 번호가 있습니다(5 계정 없음, 8 비밀번호 틀림, 58 윈도우 인증만 허용). 40 이나 53 은 서버에 닿지 못한 것입니다. 구성 관리자에서 TCP/IP 사용, 방화벽 1433, 이름 있는 인스턴스면 UDP 1434 와 SQL Browser 서비스를 봅니다.
트랜잭션 로그가 차면(9002) 쓰기가 모두 멈춥니다.
SELECT name, log_reuse_wait_desc FROM sys.databases; :: 왜 안 비워지는지
LOG_BACKUP 이면 로그 백업을 하면 비워집니다. 전체 백업만 하고 로그 백업을 안 하면 끝없이 커집니다.
BACKUP LOG 디비 TO DISK='D:\bak\db.trn'; :: 로그 백업
DBCC SHRINKFILE(로그이름, 4096); :: 그다음 파일 크기 줄이기
ACTIVE_TRANSACTION 이면 끝나지 않은 큰 작업, AVAILABILITY_REPLICA 면 이중화 상대가 끊긴 것입니다. 시점 복구가 필요 없는 DB 는 복구 모델을 단순으로 둡니다.

## db-mysql | MySQL 연결 한도와 복제 문제 | mysql too many connections 1040 복제 끊김 replication replica io running sql running 1045 mariadb |
Too many connections(1040): 동시 연결이 max_connections 를 넘었습니다. 관리자 자리 하나는 남아 있어 root 로 들어갈 수 있습니다.
SHOW STATUS LIKE 'Threads_connected'; SHOW FULL PROCESSLIST; :: 누가 쓰는지
SET GLOBAL max_connections=500; :: 바로 늘리기. my.cnf 에도 적어야 유지
Sleep 이 수백 개면 프로그램이 연결을 안 돌려주는 것입니다. 1045 는 계정이나 비밀번호, 또는 그 IP 에서 허용되지 않은 계정입니다. Host is blocked 는 접속 실패가 쌓인 것으로, 관리자로 들어가 TRUNCATE TABLE performance_schema.host_cache; 를 하면 풀립니다(옛 버전은 FLUSH HOSTS).
복제 확인:
SHOW REPLICA STATUS\G :: 옛 버전은 SHOW SLAVE STATUS
IO 와 SQL 이 둘 다 Yes 여야 합니다. IO 가 No 면 네트워크나 계정, SQL 이 No 면 자료가 어긋난 것이고 Last_SQL_Error 에 이유가 있습니다. 오류를 건너뛰면 두 서버의 자료가 달라진 채 굳으므로 원인을 모르면 처음부터 다시 맞춥니다. Seconds_Behind_Source 가 계속 늘면 복제 서버가 따라오지 못하는 것입니다.

## db-pg | PostgreSQL 접속 거부와 용량 증가 | postgresql pg_hba.conf 접속 거부 no entry listen_addresses 5432 vacuum bloat too many clients |
Connection refused 는 서버가 그 주소로 듣고 있지 않은 것입니다. postgresql.conf 의 listen_addresses 를 '*' 로 하고 재시작합니다.
no pg_hba.conf entry 는 듣고는 있지만 그 IP, 계정, DB 조합이 허용 목록에 없는 것입니다. pg_hba.conf 에 한 줄 넣고 다시 읽힙니다.
host mydb myuser 10.10.30.0/24 scram-sha-256 :: pg_hba.conf 에 넣을 줄. DB 이름, 계정, 허용할 대역, 인증 방식
SELECT pg_reload_conf(); :: 재시작 없이 적용
password authentication failed 는 계정 문제, too many clients already 는 max_connections 초과입니다.
PostgreSQL 은 고치거나 지운 줄의 옛 내용을 남겨 두었다가 VACUUM 이 치웁니다. 끝나지 않은 트랜잭션이나 버려진 복제 슬롯이 있으면 치우지 못해 용량이 계속 늘고 느려집니다.
SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn)) FROM pg_replication_slots; :: 안 쓰는 슬롯이 잡고 있는 양

## db-backup | DB 백업 방법 | db 백업 덤프 mysqldump pg_dump rman sql server 전체 로그 백업 물리 논리 시점 복구 |
DB 파일을 켜진 채로 복사한 것은 백업이 아닙니다. 되살릴 때 깨져 있습니다.
논리 백업(덤프)은 글자로 뽑는 것이라 버전이 달라도 되살릴 수 있지만 큰 DB 에서는 느립니다. 물리 백업은 파일 단위라 빠릅니다. 여기에 로그까지 받아 두면 '어제 14시 32분'으로 되돌릴 수 있습니다.
mysqldump --single-transaction --routines --triggers -u root -p 디비 | gzip > db.sql.gz :: MySQL
pg_dump -Fc -f db.dump 디비 :: PostgreSQL. 되살리기는 pg_restore -d 디비 db.dump
BACKUP DATABASE 디비 TO DISK='D:\bak\db.bak' WITH COMPRESSION, CHECKSUM; :: MSSQL
RMAN> backup database plus archivelog; :: Oracle
가상 서버 백업은 DB 를 잠깐 정리하고 찍는 방식(윈도우 VSS, 앞뒤 스크립트)인지 확인합니다. 달마다 다른 서버에 실제로 되살려 봐야 합니다. 덤프 파일에는 개인정보가 그대로 들어 있으니 암호화해 보관합니다.

## db-ha | DB 이중화 방식 | db 이중화 rac always on 복제 active standby galera patroni 공유 스토리지 자동 전환 |
| 방식 | 특징 |
| 공유 저장소 클러스터 | 서버만 두 대, 저장소는 하나. 저장소가 죽으면 끝 |
| Oracle RAC | 여러 서버가 동시에 같은 DB 를 엶. 비싸고 전용 네트워크 필요 |
| MSSQL Always On | 자료까지 복제. 읽기 전용 복제본도 가능 |
| PostgreSQL 스트리밍 복제 + Patroni | 자료 복제에 자동 전환을 더함 |
| MySQL 복제, InnoDB Cluster, Galera | 비동기, 또는 여러 대가 함께 확인 |
동기 복제는 잃는 자료가 없지만 상대가 느리면 함께 느려지고, 비동기는 몇 초를 잃을 수 있습니다.
네트워크에서 챙길 것: 하트비트용 회선을 서비스망과 나누기, 판정할 제3의 표 두기(둘만 있으면 끊겼을 때 둘 다 주인이 될 수 있음), 넘어가면 IP 가 옮겨 가므로 스위치의 ARP 갱신, RAC 의 전용망은 10G 이상 이중화.
복제는 백업이 아닙니다. 잘못 지운 것도 그대로 복제됩니다.

## b-index | DB 인덱스와 트랜잭션, 정규화 | 인덱스 뜻 index 트랜잭션 acid 정규화 조인 기본 개념 데이터베이스 |
인덱스는 책 뒤의 찾아보기입니다. 전체를 다 읽지 않고 필요한 줄로 바로 갑니다. 대신 자료를 넣고 고칠 때마다 함께 고쳐야 해서 많으면 쓰기가 느려집니다.
트랜잭션은 '모두 되거나 모두 안 되거나'로 묶는 단위입니다. 이체에서 출금만 되고 입금이 안 되는 일을 막습니다. 커밋하면 확정, 롤백하면 없던 일이 됩니다.
정규화는 같은 정보를 한 곳에만 적게 표를 나누는 일입니다. 고객 주소를 주문마다 적지 않고 고객 표에 한 번만 적습니다.
네트워크 담당자가 자주 겪는 것: 새 조건으로 검색하는 화면이 추가된 뒤 DB 전체가 느려졌다면 인덱스가 없어 전체를 읽는 경우가 많습니다. 네트워크를 의심하기 전에 DB 담당자에게 실행 계획을 봐 달라고 하세요.

## b-redis | Redis가 하는 일과 장애 | 레디스 redis 캐시 세션 저장 메모리 db 6379 maxmemory oom evicted 센티널 |
자료를 메모리에 두는 아주 빠른 저장소입니다. DB 결과를 잠깐 보관하거나(캐시), 여러 웹 서버가 로그인 세션을 함께 쓰거나, 순서표(대기열)로 씁니다. 기본 포트는 TCP 6379 입니다.
웹 서버가 여러 대일 때 로그인이 풀리는 문제는 두 가지로 풉니다. 로드밸런서에서 같은 서버로 보내거나(세션 유지), 세션을 Redis 에 두고 함께 쓰는 것입니다. 뒤쪽이 서버 한 대가 죽어도 로그인이 유지됩니다.
redis-cli -h 서버 ping :: PONG 이면 정상
redis-cli info memory | grep used_memory_human :: 쓴 메모리
redis-cli --bigkeys :: 큰 항목 찾기
OOM command not allowed 는 maxmemory 를 넘은 것입니다. 캐시로만 쓰면 maxmemory-policy allkeys-lru 로 오래된 것을 버리게 합니다. KEYS * 는 전체를 멈추게 하니 운영에서 쓰지 않습니다. 비밀번호 없이 인터넷에 열린 Redis 는 바로 공격당합니다.

## b-mq | 메시지 큐(Kafka, RabbitMQ) | 메시지 큐 카프카 kafka rabbitmq 비동기 밀림 lag 대기열 컨슈머 |
보내는 프로그램과 받는 프로그램 사이에 두는 우체통입니다. 받는 쪽이 느리거나 잠깐 죽어도 쌓아 두었다가 처리합니다. 주문이 몰려도 앞단은 빨리 답할 수 있습니다.
RabbitMQ 는 메시지마다 처리됐는지 확인하는 작업 분배에, Kafka 는 엄청난 양을 순서대로 쌓아 여러 곳이 읽는 데 어울립니다.
밀림(lag)이 계속 늘면 받는 쪽이 따라가지 못하는 것입니다. 받는 프로그램이 살아 있는지, DB 가 느리지 않은지 보고 수를 늘립니다. Kafka 는 파티션 수보다 많이 늘려도 소용없습니다.
네트워크에서 자주 막히는 이유: Kafka 는 처음 접속한 뒤 서버가 알려 준 주소(advertised.listeners)로 다시 접속합니다. 그 주소가 사설 이름이면 밖에서는 '연결은 됐는데 안 되는' 상태가 됩니다. 모든 브로커의 9092(TLS 는 9093)를 엽니다. RabbitMQ 는 5672, 관리 화면 15672 입니다.

## b-apigw | API 게이트웨이와 CORS | api 게이트웨이 역할 cors 에러 access-control-allow-origin 인증 속도 제한 라우팅 프리플라이트 |
API 게이트웨이는 여러 API 앞에 서는 현관입니다. 인증, 횟수 제한, 경로 나누기, 기록을 한곳에서 맡습니다. 로드밸런서는 '어느 서버로', 게이트웨이는 '이 사람이 이 기능을 써도 되나'까지 봅니다.
CORS 오류는 방화벽이나 네트워크 문제가 아닙니다. 브라우저가 다른 주소의 자료를 가져올 때 그 서버가 허락했는지 확인하는 규칙입니다. curl 로는 되는데 브라우저에서만 안 되면 이것입니다. API 서버(또는 앞단)가 Access-Control-Allow-Origin 응답 헤더를 보내야 하고, 고치는 쪽은 API 서버입니다.
본 요청 앞에 OPTIONS 요청이 먼저 가므로(프리플라이트), WAF 나 프록시가 OPTIONS 를 막으면 같은 오류가 납니다. 서버가 502 를 내도 헤더가 없어 CORS 오류처럼 보이니 응답 번호를 먼저 봅니다.

## app-chain | 인증서를 바꿨는데 일부에서만 오류(중간 인증서) | ssl 체인 오류 중간 인증서 누락 unable to get local issuer 모바일만 오류 자바 pkix fullchain |
브라우저는 빠진 중간 인증서를 알아서 구해 오지만 휴대폰, 자바, curl 은 그러지 못합니다. 그래서 PC 에서는 되고 앱이나 서버 연동만 실패합니다.
openssl s_client -connect www.example.com:443 -servername www.example.com </dev/null | grep -E "s:|i:|Verify" :: 서버가 내준 인증서 목록. 한 장만 나오면 중간 인증서가 빠진 것
순서는 서버 인증서 → 중간 인증서입니다. Nginx 는 두 파일을 그 순서로 이어 붙인 것을 ssl_certificate 에 적습니다. IIS 는 중간 인증서를 '중간 인증 기관' 저장소에 넣습니다. 로드밸런서는 체인 칸이 따로 있습니다.
자바의 PKIX path building failed 는 접속하는 쪽 자바가 그 발급 기관을 모르는 것입니다. 사내 인증서면 keytool -importcert 로 그 자바의 cacerts 에 넣습니다. 오래된 자바와 옛 안드로이드는 새 루트 인증서를 모를 수 있습니다.
