#!/usr/bin/env python3
"""Takes a picture of the device view of Live, also when a different window covers Live.

Run: python3 -B tools/shot.py <file.png> [x y width height]     (a part of the screen, default: the device view)
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

SWIFT = r'''
import CoreGraphics
import Foundation
let list = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]]
for w in list {
    let owner = w[kCGWindowOwnerName as String] as? String ?? ""
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    let height = b["Height"] as? Double ?? 0
    if owner.contains("Live") && height > 400 {
        print(w[kCGWindowNumber as String] as? Int ?? 0, b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0)
    }
}
'''
out = Path(sys.argv[1])
region = [int(v) for v in sys.argv[2:6]] if len(sys.argv) >= 6 else [500, 1140, 780, 270]
with tempfile.TemporaryDirectory() as folder:
    script = Path(folder) / "windows.swift"
    script.write_text(SWIFT)
    lines = subprocess.run(["swift", str(script)], capture_output=True, text=True).stdout.split("\n")
    # The largest window is the main window (the Settings window of Live is a window too).
    windows = [[float(v) for v in line.split()] for line in lines if line.strip()]
    number, wx, wy, ww, wh = max(windows, key=lambda w: w[3] * w[4])
    full = Path(folder) / "window.png"
    subprocess.run(["screencapture", "-x", "-o", "-l", str(int(number)), str(full)], check=True)
    image = Image.open(full)
    scale = image.size[0] / ww
    x, y, w, h = region
    box = [round((x - wx) * scale), round((y - wy) * scale), round((x - wx + w) * scale), round((y - wy + h) * scale)]
    image.crop(box).save(out)
print(out, image.size, "scale", scale)
