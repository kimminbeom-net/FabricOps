"""서버를 실제로 띄워 보는 통합 시험. 실행: python tests/test_server.py (pytest 없이 동작)

확인하는 것
  1. /metrics (Prometheus 내보내기): 토큰 없이는 거절, 켜지 않으면 404, 값과 이스케이프
  2. 지도의 상태 이력: 서버를 껐다 켜도 최근 24시간이 복원되고, 오래된 값과 없는 장비는 복원되지 않음
  3. 로그인 없이는 이력 API 접근 불가
시험용 SNMP 응답기(tests/fake_snmp_agent.py)와 임시 폴더만 쓰므로 실제 장비나 data/ 는 건드리지 않는다.
"""
import http.cookiejar
import json
import os
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACK = ROOT / "backend"
fails = 0


def check(name, cond):
    global fails
    print(("PASS " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


def free_port(udp=False):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM if udp else socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


class Server:
    def __init__(self, data: Path, extra_env: dict):
        self.port = free_port()
        self.base = f"http://127.0.0.1:{self.port}"
        self.data = data
        self.pw = extra_env.pop("_PW")
        self.env = {**os.environ, "SECRET_KEY": extra_env.pop("_KEY"), "ADMIN_PASSWORD": self.pw, "DATA_DIR": str(data), "OUTBOUND_ALLOW_LOOPBACK": "true",
                    "SYSLOG_PORT": "0", "MONITOR_INTERVAL": "5", "PYTHONWARNINGS": "ignore", **extra_env}
        self.env.pop("METRICS_TOKEN", None) if "METRICS_TOKEN" not in extra_env else None
        self.proc = None
        self.log = data.parent / f"server_{self.port}.log"
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def start(self):
        self.proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(self.port)],
                                     cwd=str(BACK), env=self.env, stdout=open(self.log, "wb"), stderr=subprocess.STDOUT)
        for _ in range(60):
            if self.proc.poll() is not None:
                raise RuntimeError("서버가 시작하지 못했습니다:\n" + self.log.read_text(errors="replace")[-1500:])
            try:
                urllib.request.urlopen(self.base + "/", timeout=2).read(1)
                return
            except Exception:
                time.sleep(0.5)
        raise RuntimeError("서버가 응답하지 않습니다")

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()

    def req(self, method, path, body=None, headers=None, opener=None):
        h = {"Origin": self.base, "Content-Type": "application/json", **(headers or {})}
        r = urllib.request.Request(self.base + path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
        try:
            with (opener or self.op).open(r, timeout=20) as resp:
                return resp.status, resp.read().decode("utf-8", "replace"), dict(resp.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", "replace"), dict(e.headers)

    def login(self):
        st, _, _ = self.req("POST", "/api/login", {"username": "admin", "password": self.pw})
        return st


def main():
    tmp = Path(tempfile.mkdtemp(prefix="fabricops_it_"))
    agent = None
    srv = srv2 = srv3 = None
    try:
        key, pw = secrets.token_hex(24), f"Tt-{secrets.token_hex(6)}-9!"
        token = secrets.token_urlsafe(32)
        comm = "c-" + secrets.token_hex(6)
        data = tmp / "data"
        (data / "topologies").mkdir(parents=True)
        # 장비 2대. 이름에 따옴표와 역슬래시가 들어 있어도 /metrics 가 깨지지 않아야 한다.
        topo = {"id": "it1", "name": "it1", "links": [], "nodes": [
            {"id": "r1", "name": "R1", "x": 10, "y": 10, "type": "router", "mgmt": {"host": "127.0.0.1", "port": 1}},
            {"id": "r2", "name": 'Bad"Name\\x', "x": 90, "y": 10, "type": "router", "mgmt": {"host": "127.0.0.1", "port": 1}}]}
        (data / "topologies" / "it1.json").write_text(json.dumps(topo), encoding="utf-8")
        aport = free_port(udp=True)
        agent = subprocess.Popen([sys.executable, str(ROOT / "tests" / "fake_snmp_agent.py"), str(aport), comm], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1.5)

        # ---------------- 1. /metrics
        srv = Server(data, {"_PW": pw, "_KEY": key, "METRICS_TOKEN": token})
        srv.start()
        check("로그인", srv.login() == 200)
        for nid in ("r1", "r2"):
            st, _, _ = srv.req("PUT", "/api/snmp/target", {"tid": "it1", "node": nid, "host": "127.0.0.1", "port": aport, "community": comm})
            check(f"SNMP 대상 등록 {nid}", st == 200)
        st, body, _ = srv.req("POST", "/api/snmp/poll", {"tid": "it1"})
        check("SNMP 수집 2대", st == 200 and json.loads(body).get("polled") == 2)

        anon = urllib.request.build_opener()                         # 쿠키 없는 클라이언트 (Prometheus 처럼)
        st, _, hd = srv.req("GET", "/metrics", opener=anon)
        check("토큰 없이는 401", st == 401)
        st, _, _ = srv.req("GET", "/metrics", headers={"Authorization": "Bearer " + token[:-1] + "x"}, opener=anon)
        check("틀린 토큰은 401", st == 401)
        st, _, _ = srv.req("GET", "/metrics", headers={"Authorization": "Basic " + token}, opener=anon)
        check("Bearer 가 아닌 방식은 401", st == 401)
        st, body, hd = srv.req("GET", "/metrics", headers={"Authorization": "Bearer " + token}, opener=anon)
        check("올바른 토큰은 200 + text/plain", st == 200 and hd.get("content-type", "").startswith("text/plain; version=0.0.4"))
        check("캐시 금지 헤더", "no-store" in hd.get("cache-control", ""))
        check("CPU 값 (7%)", 'fabricops_snmp_cpu_percent{topology="it1",node="r1",name="R1"} 7' in body)
        check("메모리 값 (20%)", 'fabricops_snmp_memory_percent{topology="it1",node="r1",name="R1"} 20' in body)
        check("인터페이스 값", 'fabricops_snmp_interface_up{topology="it1",node="r1",name="R1",interface="Et0/0"} 1' in body)
        ts = [float(ln.rsplit(" ", 1)[1]) for ln in body.splitlines() if ln.startswith('fabricops_snmp_last_poll_timestamp_seconds{topology="it1",node="r1"')]
        check("시각 값이 잘리지 않음 (초 단위 정밀도)", len(ts) == 1 and abs(ts[0] - time.time()) < 120 and ts[0] != float(f"{ts[0]:.6g}"))
        check("HELP/TYPE 는 지표마다 한 번", body.count("# TYPE fabricops_snmp_cpu_percent gauge") == 1)
        check("라벨 이스케이프 (따옴표, 역슬래시)", 'name="Bad\\"Name\\\\x"' in body)
        check("저장소 행 수 지표", 'fabricops_store_rows{table="samples"}' in body)
        check("비밀 값은 포함되지 않음", comm not in body and pw not in body and token not in body and "community" not in body.lower())
        bad = [ln for ln in body.splitlines() if ln and not ln.startswith("#") and len(ln.split(" ")) != 2 and '"} ' not in ln]
        check("모든 줄이 '이름{라벨} 값' 형식", not bad)
        # 이전 값이 지워진 토폴로지는 내보내지 않는다
        st, _, _ = srv.req("DELETE", "/api/topologies/it1")
        st, body, _ = srv.req("GET", "/metrics", headers={"Authorization": "Bearer " + token}, opener=anon)
        check("토폴로지를 지우면 그 값은 더 내보내지 않음", st == 200 and 'topology="it1"' not in body)
        srv.stop()

        # ---------------- 토큰이 없거나 짧으면 꺼짐
        for label, env in (("토큰을 정하지 않으면 /metrics 는 404", {}), ("24자보다 짧은 토큰이면 404", {"METRICS_TOKEN": "short-token"})):
            (data / "topologies" / "it1.json").write_text(json.dumps(topo), encoding="utf-8")
            s = Server(data, {"_PW": pw, "_KEY": key, **env})
            s.start()
            st, _, _ = s.req("GET", "/metrics", headers={"Authorization": "Bearer " + env.get("METRICS_TOKEN", "x" * 30)}, opener=urllib.request.build_opener())
            check(label, st == 404)
            s.stop()

        # ---------------- 2. 상태 이력 복원
        (data / "topologies" / "it1.json").write_text(json.dumps(topo), encoding="utf-8")
        srv2 = Server(data, {"_PW": pw, "_KEY": key})
        srv2.start()
        srv2.login()
        time.sleep(8)                                                # 감시가 첫 기록을 남길 시간
        st, body, _ = srv2.req("GET", "/api/history/it1/r1")
        first = json.loads(body)
        check("처음 켠 서버에도 이력이 쌓이기 시작", st == 200 and len(first) >= 1)
        srv2.stop()
        db = sqlite3.connect(str(data / "metrics.db"))
        n_db = db.execute("SELECT COUNT(*) FROM status WHERE tid='it1' AND nid='r1'").fetchone()[0]
        check("파일(metrics.db)에도 저장됨", n_db >= 1)
        now = time.time()
        rows = [(int(now - 3 * 3600 + i * 60), "it1", "r1", 20.0 + i % 5, None, None, "up") for i in range(120)]
        rows += [(int(now - 30 * 3600), "it1", "r1", 99.0, None, None, "up"),     # 24시간보다 오래된 값
                 (int(now - 600), "ghost", "r1", 1.0, None, None, "up"),         # 없는 토폴로지
                 (int(now - 600), "it1", "nonode", 1.0, None, None, "up")]       # 없는 장비
        db.executemany("INSERT INTO status VALUES (?,?,?,?,?,?,?)", rows)
        db.commit()
        db.close()
        srv3 = Server(data, {"_PW": pw, "_KEY": key})
        srv3.start()
        st, _, _ = srv3.req("GET", "/api/history/it1/r1")
        check("로그인 없이는 이력 API 401", st == 401)
        srv3.login()
        st, body, _ = srv3.req("GET", "/api/history/it1/r1")
        pts = json.loads(body)
        check("재시작 후 최근 24시간 복원 (120개 이상)", st == 200 and len(pts) >= 120)
        check("24시간보다 오래된 값은 복원하지 않음", all(p[1] != 99.0 for p in pts))
        check("시간 순서대로", [p[0] for p in pts] == sorted(p[0] for p in pts))
        check("[시각, 응답, CPU, 메모리, 상태] 형식", all(len(p) == 5 for p in pts))
        check("없는 토폴로지와 장비는 복원하지 않음", json.loads(srv3.req("GET", "/api/history/ghost/r1")[1]) == [] and json.loads(srv3.req("GET", "/api/history/it1/nonode")[1]) == [])
        srv3.stop()
    finally:
        for s in (srv, srv2, srv3):
            if s:
                s.stop()
        if agent:
            agent.kill()
        shutil.rmtree(tmp, ignore_errors=True)
    print("실패", fails)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
