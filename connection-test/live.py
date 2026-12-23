#!/usr/bin/env python3
"""Sends one command to LivePilot in Live (TCP 9878). Example: python3 -B live.py get_session_info '{}'"""
import socket, json, sys
def cmd(t, params=None, timeout=40):
    s = socket.create_connection(("127.0.0.1", 9878), timeout=timeout)
    s.sendall((json.dumps({"id": "spin", "type": t, "params": params or {}}) + "\n").encode())
    buf = b""
    while b"\n" not in buf:
        d = s.recv(65536)
        if not d: break
        buf += d
    s.close()
    return json.loads(buf.decode())
if __name__ == "__main__":
    r = cmd(sys.argv[1], json.loads(sys.argv[2]) if len(sys.argv) > 2 else {})
    print(json.dumps(r, indent=1)[:int(sys.argv[3]) if len(sys.argv) > 3 else 3000])
