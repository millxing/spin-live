#!/usr/bin/env python3
"""Builds "Spin Param Test.amxd" (a Max for Live MIDI effect) and installs it with its scripts.
Run: python3 -B build.py   (add --script to install only the scripts)"""
import json
import shutil
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
INSTALL = Path.home() / "Music/Ableton/User Library/Spin Test"
NAME = "Spin Param Test.amxd"
SCRIPT = "param_test.js"
CORE = HERE.parent / "src" / "spin_core.js"

boxes, lines, parameters = [], [], {}


def box(ident, **attributes):
    attributes["id"] = ident
    boxes.append({"box": attributes})


def obj(ident, text, inlets, outlets, x, y, width=150.0, **more):
    box(ident, maxclass="newobj", text=text, numinlets=inlets, numoutlets=len(outlets), outlettype=outlets,
        patching_rect=[x, y, width, 22.0], fontname="Arial Bold", fontsize=10.0, **more)


def line(source, outlet, destination, inlet):
    lines.append({"patchline": {"source": [source, outlet], "destination": [destination, inlet]}})


obj("obj-in", "midiin", 1, ["int"], 30.0, 30.0, 50.0)
obj("obj-out", "midiout", 1, [], 30.0, 70.0, 50.0)
line("obj-in", 0, "obj-out", 0)
obj("obj-device", "live.thisdevice", 1, ["bang", "int", "int"], 150.0, 30.0, 90.0)
obj("obj-receive", "udpreceive 7403", 1, [""], 260.0, 30.0, 100.0)
box("obj-script", maxclass="v8ui", filename=SCRIPT, numinlets=1, numoutlets=1, outlettype=[""], parameter_enable=0,
    patching_rect=[150.0, 110.0, 140.0, 140.0], presentation=1, presentation_rect=[8.0, 24.0, 140.0, 140.0],
    textfile={"filename": SCRIPT, "flags": 0, "embed": 0, "autowatch": 1})
line("obj-device", 0, "obj-script", 0)
line("obj-receive", 0, "obj-script", 0)


def number(ident, name, visibility, y, px):
    box(ident, maxclass="live.numbox", varname=name, numinlets=1, numoutlets=2, outlettype=["", "float"],
        parameter_enable=1, patching_rect=[400.0, y, 46.0, 15.0], presentation=1,
        presentation_rect=[px, 40.0, 46.0, 15.0],
        saved_attribute_attributes={"valueof": {
            "parameter_longname": name, "parameter_shortname": name, "parameter_type": 0,
            "parameter_mmin": 0.0, "parameter_mmax": 100.0, "parameter_unitstyle": 5,
            "parameter_invisible": visibility, "parameter_initial_enable": 1, "parameter_initial": [0.0]}})
    parameters[ident] = [name, name, 0]
    obj(ident + "-p", "prepend from " + name, 1, [""], 460.0, y, 120.0)
    line(ident, 0, ident + "-p", 0)
    line(ident + "-p", 0, "obj-script", 0)


number("obj-auto", "p_auto", 0, 110.0, 160.0)
number("obj-stored", "p_stored", 1, 140.0, 210.0)
number("obj-hidden", "p_hidden", 2, 170.0, 260.0)
box("obj-toggle", maxclass="live.toggle", varname="p_toggle", numinlets=1, numoutlets=1, outlettype=[""],
    parameter_enable=1, patching_rect=[400.0, 200.0, 15.0, 15.0], presentation=1,
    presentation_rect=[160.0, 70.0, 15.0, 15.0],
    saved_attribute_attributes={"valueof": {
        "parameter_longname": "p_toggle", "parameter_shortname": "p_toggle", "parameter_type": 2,
        "parameter_enum": ["off", "on"], "parameter_mmax": 1, "parameter_invisible": 0}})
parameters["obj-toggle"] = ["p_toggle", "p_toggle", 0]
obj("obj-toggle-p", "prepend from p_toggle", 1, [""], 460.0, 200.0, 120.0)
line("obj-toggle", 0, "obj-toggle-p", 0)
line("obj-toggle-p", 0, "obj-script", 0)
obj("obj-blob", "pattr p_blob", 1, ["", "", ""], 400.0, 230.0, 80.0, varname="p_blob", restore=[0.0],
    saved_object_attributes={"parameter_enable": 1},
    saved_attribute_attributes={"valueof": {
        "parameter_longname": "p_blob", "parameter_shortname": "p_blob", "parameter_type": 3,
        "parameter_invisible": 1, "parameter_initial_enable": 0}})
parameters["obj-blob"] = ["p_blob", "p_blob", 0]
obj("obj-blob-p", "prepend from p_blob", 1, [""], 490.0, 230.0, 120.0)
line("obj-blob", 0, "obj-blob-p", 0)
line("obj-blob-p", 0, "obj-script", 0)
box("obj-title", maxclass="comment", text="Spin parameter test", numinlets=1, numoutlets=0,
    fontname="Arial Bold", fontsize=11.0, patching_rect=[600.0, 30.0, 200.0, 21.0],
    presentation=1, presentation_rect=[8.0, 4.0, 200.0, 19.0])

parameters["parameterbanks"] = {"0": {"index": 0, "name": "", "parameters": ["-"] * 8}}
parameters["inherited_shortname"] = 1
patcher = {"patcher": {
    "fileversion": 1,
    "appversion": {"major": 9, "minor": 2, "revision": 2, "architecture": "x64", "modernui": 1},
    "classnamespace": "box", "rect": [100.0, 100.0, 900.0, 400.0], "openrect": [0.0, 0.0, 0.0, 169.0],
    "bglocked": 0, "openinpresentation": 1, "default_fontsize": 10.0, "default_fontface": 0,
    "default_fontname": "Arial Bold", "gridonopen": 1, "gridsize": [8.0, 8.0], "gridsnaponopen": 1,
    "objectsnaponopen": 1, "statusbarvisible": 2, "toolbarvisible": 1, "boxanimatetime": 500,
    "enablehscroll": 1, "enablevscroll": 1, "devicewidth": 320.0, "description": "", "digest": "", "tags": "",
    "style": "", "subpatcher_template": "", "boxes": boxes, "lines": lines, "parameters": parameters,
    "dependency_cache": [], "latency": 0,
    "project": {"version": 1, "creationdate": 3590052786, "modificationdate": 3590052786,
                "viewrect": [0.0, 0.0, 300.0, 500.0], "autoorganize": 1, "hideprojectwindow": 1,
                "showdependencies": 1, "autolocalize": 0, "contents": {"patchers": {}}, "layout": {},
                "searchpath": {}, "detailsvisible": 0, "amxdtype": 1835887981,  # 'mmmm': MIDI effect
                "readonly": 0, "devpathtype": 0, "devpath": ".", "sortmode": 0, "viewmode": 0},
    "autosave": 0}}


def amxd(document):
    payload = json.dumps(document, indent="\t").encode("utf-8") + b"\n\x00"
    header = b"ampf" + struct.pack("<I", 4) + b"mmmm" + b"meta" + struct.pack("<II", 4, 0)
    return header + b"ptch" + struct.pack("<I", len(payload)) + payload


INSTALL.mkdir(parents=True, exist_ok=True)
shutil.copyfile(HERE / SCRIPT, INSTALL / SCRIPT)
shutil.copyfile(CORE, INSTALL / CORE.name)
if "--script" not in sys.argv:
    data = amxd(patcher)
    (HERE / NAME).write_bytes(data)
    shutil.copyfile(HERE / NAME, INSTALL / NAME)
    print("built", NAME, len(data), "bytes")
print("installed in", INSTALL)
