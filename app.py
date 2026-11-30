import http.server
import socketserver
import threading
import os
import sys
import webview

DIR = os.path.dirname(os.path.abspath(__file__))
PORT = 8088

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)
    def log_message(self, *args):
        pass

def find_free_port(start_port):
    import socket
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(('127.0.0.1', port)) != 0:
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
    port = find_free_port(PORT)
    server_thread = threading.Thread(target=start_server, args=(port,), daemon=True)
    server_thread.start()

    storage_dir = os.path.join(DIR, ".lumina_data")
    os.makedirs(storage_dir, exist_ok=True)

    ico_path = os.path.join(DIR, "icons", "app.ico")
    if not os.path.exists(ico_path):
        ico_path = None

    # Native desktop application window
    webview.create_window(
        title="Lumina EPUB Reader",
        url=f"http://127.0.0.1:{port}/index.html",
        width=1260,
        height=820,
        min_size=(720, 520),
        background_color="#0a0f1d",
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
