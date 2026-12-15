"""Local preview with fresh app assets; public map tiles retain their own cache."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class PreviewHandler(SimpleHTTPRequestHandler):
    # Some Windows installations have no system MIME mapping for WebP.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webp": "image/webp"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class PreviewServer(ThreadingHTTPServer):
    request_queue_size = 64


if __name__ == "__main__":
    PreviewServer(("127.0.0.1", 8765), PreviewHandler).serve_forever()
