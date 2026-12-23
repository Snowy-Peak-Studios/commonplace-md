"""Serves the app for the browser checks: python tests/e2e/serve.py [port, 8765 if not given]

The same as `python -m http.server`, with a longer line for waiting connections. Python lets 5 wait, and the app loads
many small files at once: on a busy computer some were refused, and a check failed by chance.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Server(ThreadingHTTPServer):
    request_queue_size = 256


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    root = Path(__file__).resolve().parents[2]
    print(f"Serving {root} on http://127.0.0.1:{port}/", flush=True)
    try:
        Server(("127.0.0.1", port), partial(SimpleHTTPRequestHandler, directory=str(root))).serve_forever()
    except KeyboardInterrupt:
        pass
