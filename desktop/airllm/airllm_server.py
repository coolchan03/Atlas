"""
A small local server that lets Atlas talk to AirLLM (https://github.com/lyogavin/airllm, Apache-2.0) as if it were any other
OpenAI-style server. AirLLM runs a model too big for the computer's memory by loading one layer at a time from disk, so it can answer
with models that would not otherwise fit, but every new word re-reads every layer: expect seconds to minutes per word on a big model.

This file is Atlas's own glue; it imports AirLLM only when started for real. It listens on 127.0.0.1 only, answers one request at a time,
and implements just what the app uses: GET /health, GET /v1/models, POST /v1/chat/completions (streaming or not).

    python airllm_server.py --model <folder or Hugging Face name> --port 8765 [--compression 4bit|8bit] [--shards <folder>] [--fake]
"""
import argparse
import json
import os
import queue
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 4 * 1024 * 1024

# A folder of extra packages that comes first (the CUDA build of PyTorch, downloaded when the person asked for it). The Python inside
# Atlas ignores PYTHONPATH, so the folder is put on the path here, before anything imports torch.
_overlay = os.environ.get("ATLAS_AIRLLM_OVERLAY")
if _overlay and os.path.isdir(_overlay):
    sys.path.insert(0, _overlay)


def build_prompt(tokenizer, messages):
    """The model's own chat template when it has one, otherwise a plain transcript."""
    try:
        return tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    except Exception:
        lines = [f"{m.get('role', 'user')}: {m.get('content', '')}" for m in messages]
        return "\n".join(lines) + "\nassistant:"


def text_of(content):
    """OpenAI messages may carry a list of parts; only the text is used here."""
    if isinstance(content, list):
        return "".join(p.get("text", "") for p in content if isinstance(p, dict))
    return "" if content is None else str(content)


class FakeEngine:
    """Stands in for AirLLM so the server can be tested on any computer."""
    name = "fake-airllm"

    def stream(self, messages, max_new_tokens, temperature, stop_flag):
        last = text_of(messages[-1].get("content")) if messages else ""
        for word in f"Fake AirLLM answer to: {last}".split():
            if stop_flag.is_set():
                return
            time.sleep(0.01)
            yield word + " "


class AirEngine:
    def __init__(self, model, compression, shards):
        from airllm import AutoModel  # imported here so a missing install gives a clear message from start()
        kwargs = {}
        if compression:
            kwargs["compression"] = compression
        if shards:
            kwargs["layer_shards_saving_path"] = shards
        self.model = AutoModel.from_pretrained(model, **kwargs)
        self.name = str(model)

    def stream(self, messages, max_new_tokens, temperature, stop_flag):
        from transformers import StoppingCriteria, StoppingCriteriaList, TextIteratorStreamer
        tok = self.model.tokenizer
        prompt = build_prompt(tok, messages)
        ids = tok([prompt], return_tensors="pt", return_attention_mask=False, truncation=True, max_length=4096, padding=False)
        streamer = TextIteratorStreamer(tok, skip_prompt=True, skip_special_tokens=True)

        class Stop(StoppingCriteria):
            def __call__(self, input_ids, scores, **kw):
                return stop_flag.is_set()

        args = dict(max_new_tokens=max_new_tokens, use_cache=True, return_dict_in_generate=True, streamer=streamer,
                    stopping_criteria=StoppingCriteriaList([Stop()]))
        if temperature and temperature > 0:
            args.update(do_sample=True, temperature=temperature)
        errors = queue.Queue()

        def run():
            try:
                self.model.generate(ids["input_ids"].to(self.model.device), **args)
            except Exception as e:  # reported to the caller below
                errors.put(e)
                streamer.end()

        threading.Thread(target=run, daemon=True).start()
        for piece in streamer:
            yield piece
        if not errors.empty():
            raise errors.get()


def make_handler(engine, lock):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        def _json(self, status, body):
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/health":
                self._json(200, {"status": "ok"})
            elif self.path in ("/v1/models", "/models"):
                self._json(200, {"object": "list", "data": [{"id": "airllm", "object": "model", "owned_by": "airllm", "meta": {"name": engine.name}}]})
            else:
                self._json(404, {"error": {"message": "Not found"}})

        def do_POST(self):
            if self.path not in ("/v1/chat/completions", "/chat/completions"):
                return self._json(404, {"error": {"message": "Not found"}})
            try:
                length = int(self.headers.get("Content-Length") or 0)
                if length <= 0 or length > MAX_BODY:
                    return self._json(400, {"error": {"message": "The request body is missing or too large."}})
                req = json.loads(self.rfile.read(length))
                messages = [{"role": m.get("role", "user"), "content": text_of(m.get("content"))} for m in req.get("messages", [])]
                if not messages:
                    return self._json(400, {"error": {"message": "messages is required."}})
                max_new = max(1, min(int(req.get("max_tokens") or 256), 4096))
                temperature = float(req.get("temperature") or 0)
                stream = bool(req.get("stream"))
            except (ValueError, TypeError, AttributeError):
                return self._json(400, {"error": {"message": "The request is not valid: check the JSON, messages, max_tokens and temperature."}})
            if not lock.acquire(blocking=False):
                return self._json(429, {"error": {"message": "AirLLM is busy with another answer. It does one at a time."}})
            stop = threading.Event()
            try:
                stamp = int(time.time())
                if stream:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Transfer-Encoding", "chunked")
                    self.end_headers()

                    def send(obj):
                        payload = ("data: " + (obj if isinstance(obj, str) else json.dumps(obj)) + "\n\n").encode()
                        self.wfile.write(f"{len(payload):x}\r\n".encode() + payload + b"\r\n")
                        self.wfile.flush()

                    chunk = lambda delta, finish=None: {"id": f"airllm-{stamp}", "object": "chat.completion.chunk", "created": stamp, "model": "airllm",
                                                         "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
                    try:
                        send(chunk({"role": "assistant", "content": ""}))
                        for piece in engine.stream(messages, max_new, temperature, stop):
                            send(chunk({"content": piece}))
                        send(chunk({}, "stop"))
                        send("[DONE]")
                    except (BrokenPipeError, ConnectionResetError):
                        stop.set()  # the app stopped listening: stop generating
                    except Exception as e:
                        try:
                            send({"error": {"message": str(e)[:300]}})
                        except Exception:
                            pass
                    try:
                        self.wfile.write(b"0\r\n\r\n")
                    except Exception:
                        pass
                else:
                    try:
                        text = "".join(engine.stream(messages, max_new, temperature, stop))
                    except Exception as e:
                        return self._json(500, {"error": {"message": str(e)[:300]}})
                    self._json(200, {"id": f"airllm-{stamp}", "object": "chat.completion", "created": stamp, "model": "airllm",
                                     "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}]})
            finally:
                lock.release()

    return Handler


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True)
    p.add_argument("--port", type=int, required=True)
    p.add_argument("--compression", choices=["4bit", "8bit"])
    p.add_argument("--shards")
    p.add_argument("--fake", action="store_true")
    a = p.parse_args(argv)
    print("loading", flush=True)
    try:
        engine = FakeEngine() if a.fake else AirEngine(a.model, a.compression, a.shards)
    except ImportError as e:
        print(f"AIRLLM_MISSING {e}", flush=True)
        return 3
    except Exception as e:
        print(f"AIRLLM_LOAD_FAILED {e}", flush=True)
        return 4
    server = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(engine, threading.Lock()))
    print("ready", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
