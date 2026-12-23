#!/usr/bin/env python3
"""Sends one command to the Spin device (test commands) (UDP port 7405). Example: python3 -B command.py midi 179 64 65"""
import socket, struct, sys
def pad(b): return b + b"\x00" * (4 - len(b) % 4)
name, tags, data = sys.argv[1], ",", b""
for a in sys.argv[2:]:
    try:
        data += struct.pack(">i", int(a)); tags += "i"
    except ValueError:
        data += pad(a.encode()); tags += "s"
packet = pad(("/" + name).encode()) + pad(tags.encode()) + data
socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(packet, ("127.0.0.1", 7405))
