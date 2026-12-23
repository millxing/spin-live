#!/usr/bin/env python3
"""Writes the log lines that the test device sends by UDP (port 7400) to udp.log."""
import socket, sys, re
from pathlib import Path
out = Path(__file__).resolve().parent / "udp.log"
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.bind(("127.0.0.1", 7400))
with open(out, "a", buffering=1) as f:
    while True:
        data, _ = s.recvfrom(65536)
        text = b" ".join(p for p in re.split(rb"\x00+", data) if p and p not in (b"log", b",s")).decode("utf-8", "replace")
        f.write(text + "\n")
