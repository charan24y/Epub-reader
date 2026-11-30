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
        # Keep console clean
        pass

def find_free_port(start_port):
    import socket
    port = start_port
    while port < start_port + 100:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(('localhost', port)) != 0:
                return port
        port += 1
    return start_port

def run():
    port = find_free_port(PORT)
    url = f"http://localhost:{port}/index.html"
    print("=" * 60)
    print("  Lumina EPUB Reader - Personal & Open Source")
    print(f"  Running locally at: {url}")
    print("  Opening your browser now... (Press Ctrl+C to stop)")
    print("=" * 60)
    
    webbrowser.open(url)
    
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", port), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down reader...")
            sys.exit(0)

if __name__ == "__main__":
    run()
