import http.server
import socketserver
import webbrowser
import os
import sys

PORT = 8085
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)
    
    def log_message(self, format, *args):
        pass

def is_port_in_use(port):
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(('localhost', port)) == 0

def run():
    # If already running on 8085, exit quietly so we don't start duplicate processes
    if is_port_in_use(PORT):
        if "--no-browser" not in sys.argv:
            webbrowser.open(f"http://localhost:{PORT}/index.html")
        sys.exit(0)

    url = f"http://localhost:{PORT}/index.html"
    print("=" * 60)
    print("  Lumina EPUB Reader - Personal & Open Source")
    print(f"  Running locally at: {url}")
    print("=" * 60)
    
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    
    socketserver.TCPServer.allow_reuse_address = True
    try:
        with socketserver.TCPServer(("", PORT), Handler) as httpd:
            httpd.serve_forever()
    except Exception as e:
        sys.exit(0)

if __name__ == "__main__":
    run()
