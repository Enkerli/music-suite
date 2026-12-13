#!/usr/bin/env python3
"""Serve the repository on http://localhost:8000 (or the port given) with caching turned off.

python3 -m http.server lets the browser keep player.js and player.css for a while, so after a
`git pull` a page can still run the old player. This server tells the browser to fetch every
file afresh, so a plain reload always shows what is in the folder.

    python3 tools/serve.py          # from the repository's top folder
    python3 tools/serve.py 8001     # another port
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    handler = functools.partial(NoCache, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {ROOT} at http://localhost:{port}/ with caching off. Ctrl+C stops it.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
