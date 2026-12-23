"""Serves the app for the browser checks: python tests/e2e/serve.py [port, 8765 if not given]

The same as `python -m http.server`, but for two things that made checks fail by chance, with a file of the app missing:
- Python lets 5 connections wait, and the app loads many small files at once: on a busy computer some were refused.
- It opens a connection for each file. The computer holds each one's port for minutes after, and many checks in a row
  used all of them up (ERR_ADDRESS_IN_USE). Here the browser keeps its few connections for the next files.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Server(ThreadingHTTPServer):
    request_queue_size = 256


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True  # a kept connection would wait a moment between a file's headers and its text


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    root = Path(__file__).resolve().parents[2]
    print(f"Serving {root} on http://127.0.0.1:{port}/", flush=True)
    try:
        Server(("127.0.0.1", port), partial(Handler, directory=str(root))).serve_forever()
    except KeyboardInterrupt:
        pass
