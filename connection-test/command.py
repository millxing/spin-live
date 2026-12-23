#!/usr/bin/env python3
"""Sends one command to the test device (UDP port 7401). Example: python3 -B command.py ring 0 64"""
import socket, struct, sys
def pad(b): return b + b"\x00" * (4 - len(b) % 4)
name, args = sys.argv[1], [int(a) for a in sys.argv[2:]]
packet = pad(("/" + name).encode()) + pad(("," + "i" * len(args)).encode()) + b"".join(struct.pack(">i", a) for a in args)
socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(packet, ("127.0.0.1", 7401))
