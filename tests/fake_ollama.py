"""시험용 가짜 Ollama 서버 (실제 모델 없음). 받은 요청을 기억하고 정해진 답을 조금씩 흘려보냄. 단독 실행: python3 tests/fake_ollama.py 11999"""
import json
import sys
import threading
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REQS: list = []
EMB: list = []      # 뜻 검색 요청으로 받은 글
CTL = {"delay": 0.01, "active": 0, "max_active": 0, "aborted": 0, "answer": None, "fail": 0, "no_think": False, "loaded": []}


def default_answer(body: dict) -> str:
    u = body["messages"][-1]["content"]
    if "<doc>" in u:
        return "**MTU 불일치**가 가장 흔합니다 [1]. `show ip ospf neighbor` 로 확인하세요. 관리 IP 는 203.0.113.77 입니다 [9]."
    return "일반적으로 MTU 를 확인합니다."


def vec(t: str, n: int = 256) -> list:
    """진짜 뜻이 아니라 글자 조각을 센 값. 흐름을 시험하는 용도"""
    v = [0.0] * n
    for i in range(len(t) - 1):
        v[zlib.crc32(t[i:i + 2].lower().encode()) % n] += 1.0
    return v


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _json(self, o, code=200):
        b = json.dumps(o).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path == "/api/version":
            return self._json({"version": "0.40.21-fake"})
        if self.path == "/api/tags":
            return self._json({"models": [{"name": "qwen3.5:4b", "size": 3400000000}, {"name": "qwen3.5:2b-q4_K_M", "size": 1900000000}, {"name": "big:cloud", "size": 300}, {"name": "hidden:1b", "size": 300, "remote_host": "https://ollama.com:443"}]})
        if self.path == "/api/ps":
            return self._json({"models": [{"name": n, "size": 3800000000, "size_vram": 2356000000} for n in CTL["loaded"]]})
        self._json({"error": "not found"}, 404)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        if self.path == "/api/embed":
            if CTL["fail"]:
                return self._json({"error": "out of memory"}, CTL["fail"])
            EMB.append(body["input"])
            return self._json({"model": body["model"], "embeddings": [vec(t) for t in body["input"]]})
        REQS.append(body)
        if CTL["fail"]:
            return self._json({"error": "out of memory /home/secret/path"}, CTL["fail"])
        if CTL["no_think"] and "think" in body:
            return self._json({"error": "model does not support thinking"}, 400)
        if body.get("model") not in CTL["loaded"]:
            CTL["loaded"] = [body.get("model")]      # 실제 서버처럼 하나만 올라가 있음
        if body.get("stream") is False:
            return self._json({"message": {"role": "assistant", "content": "요약"}, "done": True, "prompt_eval_count": 1000, "prompt_eval_duration": int(25e9), "eval_count": 90, "eval_duration": int(9e9)})
        CTL["active"] += 1
        CTL["max_active"] = max(CTL["max_active"], CTL["active"])
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson")
            self.send_header("Transfer-Encoding", "chunked")
            self.end_headers()

            def put(o):
                b = (json.dumps(o, ensure_ascii=False) + "\n").encode()
                self.wfile.write(f"{len(b):x}\r\n".encode() + b + b"\r\n")
                self.wfile.flush()
            a = CTL["answer"](body) if callable(CTL["answer"]) else (CTL["answer"] or default_answer(body))
            for i in range(0, len(a), 4):
                time.sleep(CTL["delay"])
                put({"message": {"role": "assistant", "content": a[i:i + 4]}, "done": False})
            put({"message": {"role": "assistant", "content": ""}, "done": True, "done_reason": "stop", "prompt_eval_count": 321, "eval_count": len(a) // 4, "load_duration": int(2e9), "prompt_eval_duration": int(9e9), "eval_duration": int(max(1, len(a) // 4) / 11 * 1e9)})
            self.wfile.write(b"0\r\n\r\n")
        except (BrokenPipeError, ConnectionResetError):
            CTL["aborted"] += 1
            self.close_connection = True
        finally:
            CTL["active"] -= 1


class Srv(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):   # 끊긴 연결은 시험의 일부
        pass


def start(port: int = 0) -> tuple[ThreadingHTTPServer, int]:
    s = Srv(("127.0.0.1", port), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, s.server_address[1]


if __name__ == "__main__":
    s, p = start(int(sys.argv[1]) if len(sys.argv) > 1 else 11999)
    if len(sys.argv) > 2:
        CTL["delay"] = float(sys.argv[2])
    print("fake ollama", p, flush=True)
    while True:
        time.sleep(3600)
