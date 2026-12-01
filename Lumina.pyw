"""Lumina EPUB Reader - Single-file silent native desktop launcher."""
import http.server
import socketserver
import threading
import urllib.request
import os
import sys
import webview

DIR = os.path.dirname(os.path.abspath(__file__))
PORT = 8088
MAIN_WINDOW = None


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)

    def do_GET(self):
        if self.path == "/__lumina_ping":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"OK")
            return
        if self.path == "/__lumina_focus":
            if MAIN_WINDOW is not None:
                try:
                    MAIN_WINDOW.restore()
                    MAIN_WINDOW.show()
                except Exception:
                    pass
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"FOCUSED")
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def focus_existing_instance():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/__lumina_ping", timeout=0.6) as res:
            if res.status == 200:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/__lumina_focus", timeout=0.6).read()
                return True
    except Exception:
        return False
    return False


def find_free_port(start_port):
    import socket
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
        port += 1
    return start_port


def start_server(port):
    socketserver.TCPServer.allow_reuse_address = True
    try:
        with socketserver.TCPServer(("127.0.0.1", port), QuietHandler) as s:
            s.serve_forever()
    except Exception:
        pass


def main():
    global MAIN_WINDOW

    # If already open, bring existing window to front and exit cleanly
    if focus_existing_instance():
        sys.exit(0)

    port = find_free_port(PORT)
    server_thread = threading.Thread(target=start_server, args=(port,), daemon=True)
    server_thread.start()

    storage_dir = os.path.join(DIR, ".lumina_data")
    os.makedirs(storage_dir, exist_ok=True)

    ico_path = os.path.join(DIR, "icons", "app.ico")
    if not os.path.exists(ico_path):
        ico_path = None

    MAIN_WINDOW = webview.create_window(
        title="Lumina EPUB Reader",
        url=f"http://127.0.0.1:{port}/reader.html",
        width=1280,
        height=840,
        min_size=(740, 520),
        background_color="#0b1120",
        text_select=True,
        zoomable=True
    )

    webview.start(
        debug=False,
        private_mode=False,
        storage_path=storage_dir,
        icon=ico_path
    )
    sys.exit(0)


if __name__ == "__main__":
    main()
