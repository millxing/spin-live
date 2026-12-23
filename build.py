#!/usr/bin/env python3
"""Builds "Spin.amxd" (a Max for Live MIDI effect) and installs it in Live's User Library.

Run: python3 -B build.py             the test build: the device, with its three scripts as files next to it
     python3 -B build.py --script    installs only the scripts (the open test device loads them again by itself)
     python3 -B build.py --release   the release build: one file, the scripts are in the device

The test build has test commands (UDP port 7405, see tools/command.py) and writes log.txt. The release
build has none of that: build.py removes the parts of src/spin_device.js between the "dev" marks.

The device file is a short binary header and the Max patcher as JSON text. The format is the same as
"Max MIDI Effect.amxd" in Live (Contents/App-Resources/Misc/Max Devices).

The places of the controls are the same as the layout numbers in src/spin_device.js.
"""
import json
import shutil
import struct
import sys
from pathlib import Path

import re

HERE = Path(__file__).resolve().parent
RELEASE = "--release" in sys.argv
VERSION = "1.0"
SOURCE = HERE / "src"
BUILD = HERE / "build"
INSTALL = Path.home() / "Music/Ableton/User Library/Spin"
NAME = "Spin.amxd"
SCRIPTS = ["spin_device.js", "spin_model.js", "spin_core.js"]

BANKS, KNOBS = 4, 16
WIDTH, HEIGHT = 560.0, 169.0
STRIP_X = 314.0

boxes, lines, parameters = [], [], {}
LCD_BG = [0.094, 0.094, 0.102, 1.0]
TEXT = [0.92, 0.92, 0.92, 1.0]
DIM = [0.55, 0.55, 0.57, 1.0]
ORANGE = [1.0, 0.71, 0.2, 1.0]

# Parameter visibility in Live.
AUTOMATED, STORED, HIDDEN = 0, 1, 2
# Parameter types.
FLOAT, INT, ENUM, BLOB = 0, 1, 2, 3


def box(ident, **attributes):
    attributes["id"] = ident
    boxes.append({"box": attributes})


def obj(ident, text, inlets, outlets, x, y, width=120.0, **more):
    box(ident, maxclass="newobj", text=text, numinlets=inlets, numoutlets=len(outlets), outlettype=outlets,
        patching_rect=[x, y, width, 22.0], fontname="Arial Bold", fontsize=10.0, **more)


def line(source, outlet, destination, inlet):
    lines.append({"patchline": {"source": [source, outlet], "destination": [destination, inlet]}})


def parameter(ident, longname, shortname):
    parameters[ident] = [longname, shortname, 0]


def shown(rect):
    """Attributes of a control that the device shows."""
    return {"presentation": 1, "presentation_rect": rect}


# MIDI goes through the device with no change.
obj("obj-midiin", "midiin", 1, ["int"], 20.0, 20.0, 50.0)
obj("obj-midiout", "midiout", 1, [], 20.0, 60.0, 50.0)
line("obj-midiin", 0, "obj-midiout", 0)

obj("obj-device", "live.thisdevice", 1, ["bang", "int", "int"], 120.0, 20.0, 90.0)
if not RELEASE:
    obj("obj-receive", "udpreceive 7405", 1, [""], 230.0, 20.0, 100.0)
    line("obj-receive", 0, "obj-script", 0)
obj("obj-surface", "live.object", 2, [""], 120.0, 160.0, 120.0, saved_object_attributes={"_persistence": 0})
line("obj-device", 0, "obj-script", 0)
line("obj-script", 0, "obj-surface", 0)
line("obj-script", 1, "obj-surface", 1)
line("obj-surface", 0, "obj-script", 1)

# The values of the knobs and the gates: one Live parameter for each knob of each bank. They are not
# shown. The face shows them.
obj("obj-knob-funnel", "funnel 64", 64, ["list"], 400.0, 500.0, 700.0)
obj("obj-knob-prepend", "prepend knob", 1, [""], 400.0, 540.0, 90.0)
line("obj-knob-funnel", 0, "obj-knob-prepend", 0)
line("obj-knob-prepend", 0, "obj-script", 0)
obj("obj-gate-funnel", "funnel 64", 64, ["list"], 400.0, 800.0, 700.0)
obj("obj-gate-prepend", "prepend gate", 1, [""], 400.0, 840.0, 90.0)
line("obj-gate-funnel", 0, "obj-gate-prepend", 0)
line("obj-gate-prepend", 0, "obj-script", 0)
for b in range(BANKS):
    for k in range(KNOBS):
        index = b * KNOBS + k
        x = 400.0 + k * 50.0
        ident = "obj-kv-%d-%d" % (b, k)
        name = "Bank %d Knob %02d" % (b + 1, k + 1)
        box(ident, maxclass="live.numbox", varname="kv_%d_%d" % (b, k), numinlets=1, numoutlets=2,
            outlettype=["", "float"], parameter_enable=1, patching_rect=[x, 380.0 + b * 25.0, 46.0, 15.0],
            saved_attribute_attributes={"valueof": {
                "parameter_longname": name, "parameter_shortname": name, "parameter_type": FLOAT,
                "parameter_mmin": 0.0, "parameter_mmax": 100.0, "parameter_unitstyle": 5,
                "parameter_invisible": AUTOMATED, "parameter_initial_enable": 1, "parameter_initial": [0.0]}})
        parameter(ident, name, name)
        line(ident, 0, "obj-knob-funnel", index)
        ident = "obj-gt-%d-%d" % (b, k)
        name = "Bank %d Push %02d" % (b + 1, k + 1)
        box(ident, maxclass="live.toggle", varname="gt_%d_%d" % (b, k), numinlets=1, numoutlets=1,
            outlettype=[""], parameter_enable=1, patching_rect=[x, 680.0 + b * 25.0, 15.0, 15.0],
            saved_attribute_attributes={"valueof": {
                "parameter_longname": name, "parameter_shortname": name, "parameter_type": ENUM,
                "parameter_enum": ["Off", "On"], "parameter_mmax": 1,
                "parameter_invisible": AUTOMATED, "parameter_initial_enable": 1, "parameter_initial": [0.0]}})
        parameter(ident, name, name)
        line(ident, 0, "obj-gate-funnel", index)

# The lists that hold the settings of the knobs (one for each bank) and of the device.
for b in range(BANKS + 1):
    varname = "sb_%d" % b if b < BANKS else "sd"
    name = "Settings Bank %d" % (b + 1) if b < BANKS else "Settings Device"
    ident = "obj-blob-%d" % b
    obj(ident, "pattr " + varname, 1, ["", "", ""], 120.0 + b * 150.0, 240.0, 80.0, varname=varname, restore=[0.0],
        saved_object_attributes={"parameter_enable": 1},
        saved_attribute_attributes={"valueof": {
            "parameter_longname": name, "parameter_shortname": name, "parameter_type": BLOB,
            "parameter_invisible": STORED, "parameter_initial_enable": 0}})
    parameter(ident, name, name)
    obj(ident + "-p", "prepend blob %d" % b, 1, [""], 120.0 + b * 150.0, 280.0, 90.0)
    line(ident, 0, ident + "-p", 0)
    line(ident + "-p", 0, "obj-script", 0)

# The bank buttons. Each is a Live parameter, so a key or a MIDI note can select a bank (Live's own
# key and MIDI mapping). They are buttons, not switches: the device never writes to them, so a bank
# change from the Twister makes no undo step.
for b in range(BANKS):
    ident = "obj-bank-%d" % b
    name = "Select Bank %d" % (b + 1)
    box(ident, maxclass="live.text", varname="bank_%d" % b, mode=0, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text=str(b + 1), texton=str(b + 1), fontsize=9.0,
        patching_rect=[120.0 + b * 110.0, 320.0, 25.0, 14.0],
        annotation="Makes the Twister control bank %d." % (b + 1), annotation_name="Bank %d" % (b + 1),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": AUTOMATED}},
        **shown([46.0 + b * 27.0, 2.0, 25.0, 13.0]))
    parameter(ident, name, name)
    box(ident + "-m", maxclass="message", text="bankbutton %d" % b, numinlets=2, numoutlets=1, outlettype=[""],
        patching_rect=[120.0 + b * 110.0, 345.0, 90.0, 22.0])
    line(ident, 0, ident + "-m", 0)
    line(ident + "-m", 0, "obj-script", 0)


# The controls of the settings strip. They show the settings of the selected knob. They are hidden
# parameters: Live does not store them and they make no undo step. The lists above hold the settings.
def setting(name, ident, outlet=0):
    obj(ident + "-p", "prepend setting " + name, 1, [""], 0.0, 0.0, 110.0)
    boxes[-1]["box"]["patching_rect"] = [boxes[-2]["box"]["patching_rect"][0], 440.0, 120.0, 22.0]
    line(ident, outlet, ident + "-p", 0)
    line(ident + "-p", 0, "obj-script", 0)


def menu(name, items, rect, x, info):
    ident = "obj-ui-" + name
    box(ident, maxclass="live.menu", varname="ui_" + name, numinlets=1, numoutlets=3, outlettype=["", "", "float"],
        parameter_enable=1, patching_rect=[x, 410.0, 100.0, 15.0], annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": items, "parameter_mmax": len(items) - 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


def switch(name, off, on, rect, x, info):
    ident = "obj-ui-" + name
    box(ident, maxclass="live.text", varname="ui_" + name, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text=off, texton=on, fontsize=9.0, patching_rect=[x, 410.0, 60.0, 15.0],
        annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": [off, on], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


box("obj-ui-name", maxclass="textedit", varname="ui_name", numinlets=1, numoutlets=4, outlettype=["", "int", "", ""],
    keymode=1, lines=1, fontname="Arial", fontsize=10.0, bgcolor=LCD_BG, textcolor=TEXT, bordercolor=[0.3, 0.3, 0.32, 1.0],
    border=1.0, rounded=2.0, parameter_enable=0, patching_rect=[-20.0, 410.0, 90.0, 18.0],
    annotation="Name of the selected knob (8 characters). Type the name, then press Return.", annotation_name="Name",
    **shown([STRIP_X + 36.0, 19.0, 80.0, 17.0]))
setting("name", "obj-ui-name")
menu("style", ["Dot", "Bar", "Blended bar", "Spread bar"], [STRIP_X + 36.0, 38.0, 80.0, 15.0], 100.0,
     "How the LED ring of the selected knob shows its value.")
switch("bipolar", "Unipolar", "Bipolar", [STRIP_X + 120.0, 38.0, 80.0, 15.0], 220.0,
       "Bipolar: the knob has a centre detent on the ring, and a reset goes to the centre.")
menu("action", ["Gate", "Toggle", "Reset", "Fine"], [STRIP_X + 36.0, 74.0, 80.0, 15.0], 340.0,
     "What a push on the selected knob does. Gate: on while pushed. Toggle: each push sets it on or off. "
     "Reset: the knob goes to its default. Fine: turn while pushed for small steps.")
menu("copy", ["Copy to...", "Row", "Column", "All 16"], [STRIP_X + 36.0, 129.0, 80.0, 15.0], 460.0,
     "Copies the settings of the selected knob to the knobs of its row, its column, or all knobs of the bank. "
     "The names and the maps do not change.")
menu("resolution", ["127", "254", "508", "1016"], [STRIP_X + 36.0, 149.0, 60.0, 15.0], 580.0,
     "Number of knob steps for the full travel, for all knobs.")
switch("speed", "Even", "Fast", [STRIP_X + 100.0, 149.0, 44.0, 15.0], 700.0,
       "Fast: a fast turn gives larger steps.")
switch("use", "Use Twister", "Use Twister", [STRIP_X + 172.0, 149.0, 74.0, 15.0], 820.0,
       "On: Spin uses the Twister. Off: Spin puts the Twister back in its normal mode, so a different "
       "program can use it. The knobs on the panel and the maps work with the switch on or off.")



# The maps. Each knob and each push of each bank can control one parameter of Live. A slot is
# type * 64 + bank * 16 + knob (type 0: knob, 1: push). One live.remote~ object for each slot holds the
# parameter. It keeps it in the Live Set ("_persistence") and it tells the script when Live changes it
# ("reportid": undo, a deleted parameter).
#
# A knob has a second slot (type 2) with a live.modulate~ object. That object adds to the value that
# the parameter has in Live (Mod). The script uses one of the two slots of a knob.
SLOTS = 3 * BANKS * KNOBS
obj("obj-map-ids", "route " + " ".join(str(i) for i in range(SLOTS)), 1, [""] * (SLOTS + 1), 400.0, 900.0, 1400.0,
    varname="map_ids")
for slot in range(SLOTS):
    ident = "obj-rm-%d" % slot
    x = 400.0 + (slot % 16) * 170.0
    y = 940.0 + (slot // 16) * 60.0
    kind = slot // (BANKS * KNOBS)
    smoothing = 1.0 if kind == 1 else 5.0
    if kind == 2:
        obj(ident, "live.modulate~ @reportid 1 @smoothing %g" % smoothing, 2, [""], x, y, 160.0,
            varname="rm_%d" % slot, saved_object_attributes={"_persistence": 1, "smoothing": smoothing})
    else:
        obj(ident, "live.remote~ @normalized 1 @reportid 1 @smoothing %g" % smoothing, 2, [""], x, y, 160.0,
            varname="rm_%d" % slot,
            saved_object_attributes={"_persistence": 1, "normalized": 1, "smoothing": smoothing})
    obj(ident + "-p", "prepend mapreport %d" % slot, 1, [""], x, y + 26.0, 130.0)
    line("obj-map-ids", slot, ident, 1)
    line(ident, 0, ident + "-p", 0)
    line(ident + "-p", 0, "obj-script", 0)

# The object that waits for a click on a parameter in Live. One object for all Map buttons: the script
# gives the parameter to the live.remote~ object of the slot.
obj("obj-picker", "live.map @strict 1", 1, ["", "", "", "int", ""], 700.0, 160.0, 120.0, varname="picker",
    saved_object_attributes={"_persistence": 0})
for outlet, name in ((1, "id"), (2, "name"), (3, "mapping")):
    obj("obj-picker-" + name, "prepend pick " + name, 1, [""], 600.0 + outlet * 120.0, 200.0, 110.0)
    line("obj-picker", outlet, "obj-picker-" + name, 0)
    line("obj-picker-" + name, 0, "obj-script", 0)


def map_row(part, y, x, subject):
    """The controls of one map: the Map button, the button that removes the map, and the range."""
    ident = "obj-ui-map" + part
    box(ident, maxclass="live.text", varname="ui_map" + part, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text="Map", texton="Click a control", fontsize=9.0, patching_rect=[x, 410.0, 74.0, 15.0],
        annotation="Click Map, then click a control in Live. " + subject + " then controls it. "
                   "The button shows the name of the control.", annotation_name="Map",
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_map" + part, "parameter_shortname": "map" + part, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown([STRIP_X + 36.0, y, 80.0, 15.0]))
    parameter(ident, "ui_map" + part, "map" + part)
    setting("map" + part, ident)
    ident = "obj-ui-unmap" + part
    box(ident, maxclass="live.text", varname="ui_unmap" + part, mode=0, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text="x", texton="x", fontsize=9.0, patching_rect=[x + 130.0, 410.0, 13.0, 15.0],
        annotation="Removes the map.", annotation_name="Unmap",
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_unmap" + part, "parameter_shortname": "unmap" + part, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown([STRIP_X + 118.0, y, 13.0, 15.0]))
    parameter(ident, "ui_unmap" + part, "unmap" + part)
    setting("unmap" + part, ident)
    if part == "knob":
        switch("modeknob", "Remote", "Mod", [STRIP_X + 133.0, y, 44.0, 15.0], x + 200.0,
               "Remote: the knob sets the value of the control, and Live shows the control in grey. "
               "Mod: the knob adds to the value that the control has in Live, and you can still move the control. "
               "In Mod a bipolar knob adds nothing at its centre.")
    more = " In Mod: how much the knob adds." if part == "knob" else ""
    ends = (("min", 179.0, "Min", "The value of the control in Live when {}. 0 % is the bottom of its range." + more),
            ("max", 213.0, "Max", "The value of the control in Live when {}. 100 % is the top of its range. "
                                  "Max can be lower than Min." + more))
    for end, offset, title, info in ends:
        ident = "obj-ui-" + end + part
        when = {"knobmin": "the knob is fully left", "knobmax": "the knob is fully right",
                "pushmin": "the push is off", "pushmax": "the push is on"}[part + end]
        box(ident, maxclass="live.numbox", varname="ui_" + end + part, numinlets=1, numoutlets=2,
            outlettype=["", "float"], parameter_enable=1, fontsize=9.0,
            patching_rect=[x + 260.0 + offset, 410.0, 29.0, 15.0], annotation=info.format(when), annotation_name=title,
            saved_attribute_attributes={"valueof": {
                "parameter_longname": "ui_" + end + part, "parameter_shortname": end + part, "parameter_type": INT,
                "parameter_mmin": 0.0, "parameter_mmax": 100.0, "parameter_unitstyle": 5,
                "parameter_invisible": HIDDEN}},
            **shown([STRIP_X + offset, y, 33.0, 15.0]))
        parameter(ident, "ui_" + end + part, end + part)
        setting(end + part, ident)


map_row("knob", 56.0, 900.0, "The selected knob")
map_row("push", 92.0, 1500.0, "The push of the selected knob")



def release_script():
    """The three scripts as one text, with no test parts. The device holds this text."""
    def source(name):
        return (SOURCE / name).read_text()

    def module(name):
        text = source(name).replace('"use strict";', "").replace("require(", "__spinRequire(")
        return ('__spinModules["%s"] = (function () {\n"use strict";\nconst module = {exports: {}};\n%s\nreturn module.exports;\n})();\n'
                % (name, text))

    device = source("spin_device.js")
    device, count = re.subn(r"[ \t]*// <dev>.*?// </dev>\n", "", device, flags=re.S)
    assert count == 2, "the dev marks changed"
    device, count = re.subn(r'const LOG_PATH = "[^"]*";', 'const LOG_PATH = "";', device)
    assert count == 1, "the log path changed"
    device = device.replace("autowatch = 1;", "autowatch = 0;").replace("require(", "__spinRequire(")
    for word in ("udpreceive", "7405", "/Users/"):
        assert word not in device, "a test part is in the release script: " + word
    head = ("// Spin for Live %s. This text is made by build.py from spin_core.js, spin_model.js and\n"
            "// spin_device.js. Do not edit it here.\n"
            "const __spinModules = {};\n"
            'function __spinRequire(name) { return __spinModules[name.replace("./", "")]; }\n' % VERSION)
    return head + module("spin_core.js") + module("spin_model.js") + device


# The face. It is the last box, so it is behind the controls.
if RELEASE:
    box("obj-script", maxclass="v8ui", numinlets=2, numoutlets=2, outlettype=["", ""],
        parameter_enable=0, border=0, patching_rect=[120.0, 60.0, WIDTH, HEIGHT],
        textfile={"text": release_script(), "filename": "none", "flags": 0, "embed": 1, "autowatch": 0},
        **shown([0.0, 0.0, WIDTH, HEIGHT]))
else:
    box("obj-script", maxclass="v8ui", filename="spin_device.js", numinlets=2, numoutlets=2, outlettype=["", ""],
        parameter_enable=0, border=0, patching_rect=[120.0, 60.0, WIDTH, HEIGHT],
        textfile={"filename": "spin_device.js", "flags": 0, "embed": 0, "autowatch": 1},
        **shown([0.0, 0.0, WIDTH, HEIGHT]))

parameters["parameterbanks"] = {"0": {"index": 0, "name": "", "parameters": ["-"] * 8}}
parameters["inherited_shortname"] = 1
patcher = {"patcher": {
    "fileversion": 1,
    "appversion": {"major": 9, "minor": 2, "revision": 2, "architecture": "x64", "modernui": 1},
    "classnamespace": "box", "rect": [100.0, 100.0, 1200.0, 700.0], "openrect": [0.0, 0.0, 0.0, 169.0],
    "bglocked": 0, "openinpresentation": 1, "default_fontsize": 10.0, "default_fontface": 0,
    "default_fontname": "Arial Bold", "gridonopen": 1, "gridsize": [8.0, 8.0], "gridsnaponopen": 1,
    "objectsnaponopen": 1, "statusbarvisible": 2, "toolbarvisible": 1, "boxanimatetime": 500,
    "enablehscroll": 1, "enablevscroll": 1, "devicewidth": WIDTH, "description": "", "digest": "", "tags": "",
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
BUILD.mkdir(exist_ok=True)
if RELEASE:
    # One file. The scripts of a test build must go: the release device does not use them.
    (BUILD / "release").mkdir(exist_ok=True)
    data = amxd(patcher)
    (BUILD / "release" / NAME).write_bytes(data)
    (BUILD / "release" / "spin_release.js").write_text(release_script())
    shutil.copyfile(BUILD / "release" / NAME, INSTALL / NAME)
    for script in SCRIPTS:
        (INSTALL / script).unlink(missing_ok=True)
    print("built the release", NAME, len(data), "bytes,", len(boxes), "boxes,", len(parameters) - 2, "parameters")
else:
    for script in SCRIPTS:
        shutil.copyfile(SOURCE / script, INSTALL / script)
    if "--script" not in sys.argv:
        data = amxd(patcher)
        (BUILD / NAME).write_bytes(data)
        shutil.copyfile(BUILD / NAME, INSTALL / NAME)
        print("built the test build", NAME, len(data), "bytes,", len(boxes), "boxes,", len(parameters) - 2, "parameters")
print("installed in", INSTALL)
