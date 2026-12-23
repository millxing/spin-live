#!/usr/bin/env python3
"""Builds "Spin Connection Test.amxd" (a Max for Live audio effect) and installs it with its script.

Run: python3 -B build.py            builds and installs
     python3 -B build.py --script   installs only the script (the open device loads it again by itself)

The device file is a short binary header and the Max patcher as JSON text. The format is the same as
"Max Audio Effect.amxd" in Live (Contents/App-Resources/Misc/Max Devices).
"""
import json
import shutil
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
INSTALL = Path.home() / "Music/Ableton/User Library/Spin Test"
NAME = "Spin Connection Test.amxd"
SCRIPT = "spin_test.js"

boxes = []
lines = []


def box(ident, **attributes):
    attributes["id"] = ident
    boxes.append({"box": attributes})


def obj(ident, text, inlets, outlets, x, y, width=150.0, **more):
    box(ident, maxclass="newobj", text=text, numinlets=inlets, numoutlets=len(outlets), outlettype=outlets,
        patching_rect=[x, y, width, 22.0], fontname="Arial Bold", fontsize=10.0, **more)


def line(source, outlet, destination, inlet):
    lines.append({"patchline": {"source": [source, outlet], "destination": [destination, inlet]}})


# Sound goes through the device with no change.
obj("obj-in", "plugin~", 2, ["signal", "signal"], 30.0, 30.0, 53.0)
obj("obj-out", "plugout~", 2, ["signal", "signal"], 30.0, 70.0, 53.0)
line("obj-in", 0, "obj-out", 0)
line("obj-in", 1, "obj-out", 1)

obj("obj-device", "live.thisdevice", 1, ["bang", "int", "int"], 150.0, 30.0, 90.0)
obj("obj-receive", "udpreceive 7401", 1, [""], 260.0, 30.0, 100.0)
obj("obj-script", "v8 " + SCRIPT, 2, ["", "", "", ""], 150.0, 110.0, 330.0,
    saved_object_attributes={"parameter_enable": 0})
obj("obj-surface", "live.object", 2, [""], 150.0, 190.0, 120.0, saved_object_attributes={"_persistence": 0})
obj("obj-send", "udpsend 127.0.0.1 7400", 1, [], 300.0, 190.0, 140.0)
line("obj-device", 0, "obj-script", 0)
line("obj-receive", 0, "obj-script", 0)
line("obj-script", 0, "obj-surface", 0)
line("obj-script", 1, "obj-surface", 1)
line("obj-script", 2, "obj-send", 0)
line("obj-surface", 0, "obj-script", 1)

box("obj-title", maxclass="comment", text="Spin connection test", numinlets=1, numoutlets=0,
    fontname="Arial Bold", fontsize=13.0, patching_rect=[500.0, 30.0, 200.0, 21.0],
    presentation=1, presentation_rect=[10.0, 8.0, 280.0, 21.0])
box("obj-status", maxclass="comment", text="Starting", numinlets=1, numoutlets=0, linecount=4,
    fontname="Arial", fontsize=11.0, patching_rect=[500.0, 110.0, 280.0, 60.0],
    presentation=1, presentation_rect=[10.0, 36.0, 280.0, 110.0])
line("obj-script", 3, "obj-status", 0)

patcher = {
    "patcher": {
        "fileversion": 1,
        "appversion": {"major": 9, "minor": 2, "revision": 2, "architecture": "x64", "modernui": 1},
        "classnamespace": "box",
        "rect": [100.0, 100.0, 900.0, 400.0],
        "openrect": [0.0, 0.0, 0.0, 169.0],
        "bglocked": 0,
        "openinpresentation": 1,
        "default_fontsize": 10.0,
        "default_fontface": 0,
        "default_fontname": "Arial Bold",
        "gridonopen": 1,
        "gridsize": [8.0, 8.0],
        "gridsnaponopen": 1,
        "objectsnaponopen": 1,
        "statusbarvisible": 2,
        "toolbarvisible": 1,
        "boxanimatetime": 500,
        "enablehscroll": 1,
        "enablevscroll": 1,
        "devicewidth": 300.0,
        "description": "",
        "digest": "",
        "tags": "",
        "style": "",
        "subpatcher_template": "",
        "boxes": boxes,
        "lines": lines,
        "dependency_cache": [],
        "latency": 0,
        "project": {
            "version": 1,
            "creationdate": 3590052493,
            "modificationdate": 3590052493,
            "viewrect": [0.0, 0.0, 300.0, 500.0],
            "autoorganize": 1,
            "hideprojectwindow": 1,
            "showdependencies": 1,
            "autolocalize": 0,
            "contents": {"patchers": {}},
            "layout": {},
            "searchpath": {},
            "detailsvisible": 0,
            "amxdtype": 1633771873,  # 'aaaa': audio effect
            "readonly": 0,
            "devpathtype": 0,
            "devpath": ".",
            "sortmode": 0,
            "viewmode": 0,
        },
        "autosave": 0,
    }
}


def amxd(document):
    payload = json.dumps(document, indent="\t").encode("utf-8") + b"\n\x00"
    header = b"ampf" + struct.pack("<I", 4) + b"aaaa" + b"meta" + struct.pack("<II", 4, 0)
    return header + b"ptch" + struct.pack("<I", len(payload)) + payload


INSTALL.mkdir(parents=True, exist_ok=True)
shutil.copyfile(HERE / SCRIPT, INSTALL / SCRIPT)
if "--script" not in sys.argv:
    data = amxd(patcher)
    (HERE / NAME).write_bytes(data)
    shutil.copyfile(HERE / NAME, INSTALL / NAME)
    print("built", NAME, len(data), "bytes")
print("installed in", INSTALL)
