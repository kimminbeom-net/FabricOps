"""화면 시험을 한 번에 실행: 시험용 서버를 새 data 폴더로 띄우고, 가짜 모델 서버를 켜고, 시험마다 새로 시작.
실행: python tests/run_e2e.py [이름 일부 ...]   (크롬 필요. 화면 사진은 FO_SHOTS)"""
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORT, PW = 8794, "Rk9!sutVe-51mb"
U = f"http://127.0.0.1:{PORT}/"
JOBS = [("howto_e2e.py", [U]), ("status_count_e2e.py", [U]), ("assist_ui_e2e.py", [U]), ("learn_ui_e2e.py", [U]), ("rack_ui_e2e.py", [U, "live"]), ("rack_ports_e2e.py", []), ("rack_edge_e2e.py", []), ("rack_xss_e2e.py", [U, "live"]),
        ("rack_api_security.py", []), ("security_probe.py", [U, PW]), ("field_ui_e2e.py", []), ("round_ui_e2e.py", [])]


def routes():
    """security_probe.py 가 볼 경로 목록을 지금 코드에서 다시 만듦"""
    code = """import app as A
out = set()
def walk(rs):                                          # FastAPI 새 판은 붙인 라우터를 펼치지 않고 그대로 들고 있음
    for r in rs:
        sub = getattr(r, 'routes', None) or getattr(getattr(r, 'original_router', None), 'routes', None)
        if sub:
            walk(sub)
        for m in getattr(r, 'methods', None) or ():
            if m not in ('HEAD', 'OPTIONS') and r.path.startswith('/'):
                out.add(m + ' ' + r.path)
walk(A.app.router.routes)
print(chr(10).join(sorted(out, key=lambda s: (s.split()[1], s))))"""
    out = subprocess.run([sys.executable, "-W", "ignore", "-c", code],
                         cwd=HERE.parent / "backend", env={**os.environ, "DATA_DIR": tempfile.mkdtemp(), "ADMIN_PASSWORD": PW, "SECRET_KEY": secrets.token_hex(32)}, capture_output=True, text=True, encoding="utf-8")
    L = [x for x in out.stdout.splitlines() if re.match(r"^[A-Z]+ /", x)]
    assert len(L) > 100, out.stderr[-500:]
    (HERE / "routes.txt").write_text("\n".join(L) + "\n", encoding="utf-8")
    return len(L)


def main():
    pick = sys.argv[1:]
    print("API", routes(), "개")
    fake = subprocess.Popen([sys.executable, str(HERE / "fake_ollama.py"), "11999", "0.06"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    bad = []
    try:
        for f, a in JOBS:
            if pick and not any(p in f for p in pick):
                continue
            d = Path(tempfile.mkdtemp())
            (d / "field.json").write_text(json.dumps({"mode": "server", "welcomed": True}))        # 처음 켰을 때 묻는 창은 field_ui_e2e.py 에서 시험
            (d / "topologies").mkdir()
            for t in json.loads((HERE.parent / "frontend/samples.json").read_text(encoding="utf-8")):
                (d / "topologies" / f"{t['id']}.json").write_text(json.dumps(t, ensure_ascii=False), encoding="utf-8")
            env = {**os.environ, "FO_VIEWER_PASSWORD": "Qm7!vetRu-29xk", "DATA_DIR": str(d), "ADMIN_PASSWORD": PW, "SECRET_KEY": secrets.token_hex(32), "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "LISTEN": "127.0.0.1",
                   "PYTHONWARNINGS": "ignore", "FO_ADMIN_PASSWORD": PW, "FO_URL": U, "FO_MODEL": "http://127.0.0.1:11999", "ASSIST_ALLOW_LOOPBACK": "1", "PYTHONIOENCODING": "utf-8"}
            log = open(d / "server.log", "w")
            sv = subprocess.Popen([sys.executable, "-W", "ignore", "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(PORT)], cwd=HERE.parent / "backend", env=env, stdout=log, stderr=log)
            try:
                for _ in range(80):
                    try:
                        urllib.request.urlopen(U + "api/health", timeout=2)
                        break
                    except OSError:
                        time.sleep(0.5)
                if f == "rack_api_security.py":
                    o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())
                    for p, b in (("login", {"username": "admin", "password": PW}), ("users", {"username": "vtest", "password": env["FO_VIEWER_PASSWORD"], "role": "viewer"})):
                        o.open(urllib.request.Request(U + "api/" + p, json.dumps(b).encode(), {"Content-Type": "application/json", "Origin": U.rstrip("/")}))
                r = subprocess.run([sys.executable, "-W", "ignore", str(HERE / f), *a], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900)
            finally:
                sv.terminate()
                sv.wait(10)
                log.close()
            o = r.stdout + r.stderr
            fails = [l for l in o.splitlines() if re.search(r"^\s*(FAIL|실패 [^0]|\[실패\])|Traceback", l)]
            srv = [l for l in (d / "server.log").read_text(errors="replace").splitlines() if "Traceback" in l or " 500 " in l]
            good = r.returncode == 0 and not fails and not srv
            print(f"{'통과' if good else '실패'}  {f}  {(o.strip().splitlines() or [''])[-1][:140]}", flush=True)
            if not good:
                bad.append(f)
                print("\n".join(("      " + l[:300]) for l in (fails[:12] or o.splitlines()[-12:]) + srv[:5]), flush=True)
            shutil.rmtree(d, ignore_errors=True)
    finally:
        fake.terminate()
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
