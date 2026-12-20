# Prometheus 내보내기

장비 상태와 SNMP 수치를 Prometheus 형식으로 읽어 갈 수 있습니다. Grafana 같은 외부 도구에서 쓰려는 용도입니다.
읽기 전용이고, 내보내는 것은 숫자뿐입니다. 장비 접속 정보, 커뮤니티 문자열, 설정은 들어 있지 않습니다.

## 켜는 방법

기본은 **꺼져 있습니다**. 토큰을 정하면 켜집니다.

```
METRICS_TOKEN=24자 이상의 임의 값
```

- **Windows (`start-fabricops.bat`)**: `data\env.txt` 파일에 위 한 줄을 적고 서버를 다시 시작합니다. 파일이 없으면 새로 만듭니다.
- **Docker · 직접 실행**: 환경변수(`.env` 등)로 넘깁니다.

- 토큰을 비워 두면 `/metrics`는 404입니다.
- 24자보다 짧으면 서버가 켜지 않고 시작 로그에 이유를 남깁니다.
- 임의 값은 예를 들어 `python -c "import secrets; print(secrets.token_urlsafe(32))"`로 만듭니다.
- 웹 로그인과는 별개의 값입니다. 로그인 쿠키를 쓸 수 없는 Prometheus를 위해 토큰으로 지킵니다.

## 읽는 방법

```
GET /metrics
Authorization: Bearer <METRICS_TOKEN>
```

- 토큰이 없거나 틀리면 401입니다. 틀린 요청은 같은 주소에서 분당 30번까지만 응답합니다.
- 응답은 `text/plain; version=0.0.4` (Prometheus 텍스트 형식)이고 캐시하지 않습니다.
- 서버는 기본으로 `127.0.0.1`에만 연결합니다. 다른 PC의 Prometheus가 읽게 하려면 서버 연결 주소를 열고 `ALLOW_NETS`로 Prometheus 주소만 허용하세요. HTTPS를 쓰는 것을 권합니다.

## Prometheus 설정 예

```yaml
scrape_configs:
  - job_name: fabricops
    scrape_interval: 60s
    scheme: https                       # HTTP로 쓰면 토큰이 평문으로 갑니다
    tls_config:
      insecure_skip_verify: true        # 자체 서명 인증서일 때만. 운영에서는 인증서를 정식으로 바꾸세요
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/fabricops.token
    static_configs:
      - targets: ["서버주소:8080"]
```

SNMP 수집 주기가 기본 60초이므로 `scrape_interval`을 그보다 짧게 잡아도 값은 60초마다 바뀝니다.

## 내보내는 지표

| 지표 | 뜻 | 라벨 |
|---|---|---|
| `fabricops_device_up` | 상태 점검에 응답하면 1, 장애면 0 (알 수 없는 상태는 내보내지 않음) | topology, node, name |
| `fabricops_device_response_ms` | 마지막 점검의 응답 시간(ms) | 같음 |
| `fabricops_snmp_cpu_percent` | CPU 사용률 | 같음 |
| `fabricops_snmp_memory_percent` | 메모리 사용률 | 같음 |
| `fabricops_snmp_uptime_seconds` | 장비 가동 시간 | 같음 |
| `fabricops_snmp_last_poll_timestamp_seconds` | 마지막 SNMP 수집 시각(유닉스 초) | 같음 |
| `fabricops_snmp_interface_up` | 인터페이스가 up이면 1, down이면 0 | 위 라벨 + interface |
| `fabricops_snmp_interface_in_bps`, `_out_bps` | 들어오고 나가는 트래픽(bit/s) | 같음 |
| `fabricops_snmp_interface_errors_per_minute` | 분당 입력 오류 | 같음 |
| `fabricops_snmp_interface_utilization_percent` | 링크 사용률 | 같음 |
| `fabricops_store_rows` | 저장소의 행 수 | table (`samples`, `status`) |

- 값이 없는 항목(예: 첫 수집의 트래픽, CPU OID가 없는 프로필)은 줄 자체를 내보내지 않습니다. 0으로 채우지 않습니다.
- 지워진 토폴로지의 값은 내보내지 않습니다.
- `name` 라벨의 따옴표, 역슬래시, 줄바꿈은 이스케이프합니다.

## 확인한 범위

| 항목 | 결과 |
|---|---|
| 서버를 실제로 띄운 통합 시험 (`tests/test_server.py`) | 토큰 없음, 틀린 토큰, 꺼짐 상태(404), 값, 이스케이프, 비밀 미포함 확인 |
| `prometheus_client`의 공식 파서로 출력 읽기 | 통과 (직접 실행해 확인. 자동 시험에는 넣지 않음) |
| 실제 Prometheus 서버가 긁어 가는지 | **확인하지 못함** |
| Grafana 화면 | **확인하지 못함** |
| 실제 장비의 값 | **확인하지 못함** (시험용 SNMP 응답기로만 확인) |
