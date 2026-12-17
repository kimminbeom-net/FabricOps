FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends iputils-ping && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home /app --shell /usr/sbin/nologin fabricops && mkdir -p /data && chown fabricops /data
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend backend
COPY frontend frontend
ENV DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1
VOLUME /data
EXPOSE 8080
WORKDIR /app/backend
# 루트가 아닌 계정으로 실행 (기존 ./data 는 한 번: sudo chown -R 10001 data)
USER fabricops
# HTTPS=1 (기본): /data/tls 인증서로 직접 HTTPS. 리버스 프록시 뒤라면 .env 에 HTTPS=0
ENV HTTPS=1
CMD ["sh", "-c", "if [ \"$HTTPS\" = \"1\" ]; then [ -f /data/tls/cert.pem ] || python mkcert.py /data/tls; export COOKIE_SECURE=true; exec uvicorn app:app --host 0.0.0.0 --port 8080 --proxy-headers --no-server-header --ws-max-size 1048576 --limit-concurrency 400 --timeout-keep-alive 5 --ssl-keyfile /data/tls/key.pem --ssl-certfile /data/tls/cert.pem; else exec uvicorn app:app --host 0.0.0.0 --port 8080 --proxy-headers --no-server-header --ws-max-size 1048576 --limit-concurrency 400 --timeout-keep-alive 5; fi"]
