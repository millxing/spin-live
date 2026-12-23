#!/usr/bin/env python3
"""Builds "Spin.amxd" (a Max for Live MIDI effect) and installs it in Live's User Library.

Run: python3 -B build.py             the test build: the device, with its three scripts as files next to it
     python3 -B build.py --script    installs only the scripts (the open test device loads them again by itself)
     python3 -B build.py --release   the release build: one file, the scripts are in the device
     Add --no-install to make the files in build/ only, with no change of Live's User Library.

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
NO_INSTALL = "--no-install" in sys.argv
VERSION = "1.2.1"
SOURCE = HERE / "src"
BUILD = HERE / "build"
INSTALL = Path.home() / "Music/Ableton/User Library/Spin"
NAME = "Spin.amxd"
SCRIPTS = ["spin_device.js", "spin_model.js", "spin_logic.js", "spin_core.js"]

BANKS, KNOBS = 4, 16


def script_numbers():
    """The numbers of the layout, from the script of the panel: it draws the face, and the controls of
    Live that this file makes must be at the same places. One source: the lines "const NAME = number"
    at the start of spin_device.js."""
    numbers = {}
    for line in (SOURCE / "spin_device.js").read_text().split("\n")[:90]:
        if line.startswith("const "):
            for name, value in re.findall(r"([A-Z][A-Z_0-9]*) = (-?\d+(?:\.\d+)?)(?=[,;])", line):
                numbers[name] = float(value)
    return numbers


LAYOUT = script_numbers()
WIDTH, HEIGHT = LAYOUT["WIDTH"], LAYOUT["HEIGHT"]
GRID_X, GRID_Y, CELL_W, CELL_H = (LAYOUT[name] for name in ("GRID_X", "GRID_Y", "CELL_W", "CELL_H"))
TEXT_X, LONE_VALUE_LINE = LAYOUT["TEXT_X"], LAYOUT["LONE_VALUE_LINE"]
BANK_X, BANK_Y, BANK_W, BANK_H, BANK_STEP = (LAYOUT[name] for name in ("BANK_X", "BANK_Y", "BANK_W", "BANK_H", "BANK_STEP"))
# The rows of the three panels, and in each panel: the left edge, the column of the controls beside a
# label, the right edge.
ROW_1, ROW_2, ROW_3, ROW_4, ROW_5, ROW_6 = (LAYOUT["ROW_%d" % n] for n in range(1, 7))
KNOB_L, KNOB_C, KNOB_R = (LAYOUT[name] for name in ("KNOB_L", "KNOB_C", "KNOB_R"))
MAPS_L, MAPS_C, MAPS_R = (LAYOUT[name] for name in ("MAPS_L", "MAPS_C", "MAPS_R"))
ALL_L, ALL_C, ALL_R = (LAYOUT[name] for name in ("ALL_L", "ALL_C", "ALL_R"))
ALL_1, ALL_2, ALL_3, ALL_4 = (LAYOUT["ALL_%d" % n] for n in range(1, 5))
UNMAP_W, MODE_W, RANGE_W = (LAYOUT[name] for name in ("UNMAP_W", "MODE_W", "RANGE_W"))
# The two numbers of a range end at the right edge of the Maps panel.
MAX_X = MAPS_R - RANGE_W
MIN_X = MAX_X - 2.0 - RANGE_W
assert MAPS_L + MODE_W < MIN_X, "Remote / Mod and the range do not fit in one row"
# The size of the text in the controls of Live (the size that a new control of Max for Live has).
FONT = 9.5

boxes, lines, parameters = [], [], {}
FIELD = [0.192, 0.192, 0.192, 1.0]     # a text box in Live's usual theme. The script gives it the color of the theme in use.
TEXT = [0.875, 0.875, 0.875, 1.0]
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
# Live deletes the device: freebang tells the script, which gives its controls and its claim back. Max
# does not call "notifydeleted" of a v8ui script in a device (tested in Live 13 beta 31).
obj("obj-free", "freebang", 1, ["bang"], 260.0, 100.0, 60.0)
box("obj-free-m", maxclass="message", text="freed", numinlets=2, numoutlets=1, outlettype=[""],
    patching_rect=[260.0, 130.0, 50.0, 22.0])
line("obj-free", 0, "obj-free-m", 0)
line("obj-free-m", 0, "obj-script", 0)
# Live tells when the user selects a different theme: the panels have the colors of the theme.
obj("obj-colors", "live.colors", 1, ["", "bang"], 350.0, 20.0, 70.0, varname="colors")
box("obj-colors-m", maxclass="message", text="themechanged", numinlets=2, numoutlets=1, outlettype=[""],
    patching_rect=[350.0, 50.0, 90.0, 22.0])
line("obj-colors", 1, "obj-colors-m", 0)
line("obj-colors-m", 0, "obj-script", 0)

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
        # The number box is on the face, in the place of the value text of its knob, with no color (the
        # face draws the value). So each knob has what a control of Live has: a right-click for
        # automation and MIDI or macro maps, the mark of automation, a value that the user types.
        # The script shows the boxes of the bank in use (showValueBoxes).
        # Live draws its mark of automation (a dot) at the top left of the box. The face moves the text
        # of the value to the right for a knob that has automation (watchAutomation in the script).
        # The script puts each box at the line of its value (showValueBoxes): the place here is that of
        # a knob with no name.
        clear = [0.0, 0.0, 0.0, 0.0]
        box(ident, maxclass="live.numbox", varname="kv_%d_%d" % (b, k), numinlets=1, numoutlets=2,
            outlettype=["", "float"], parameter_enable=1, patching_rect=[x, 380.0 + b * 25.0, 46.0, 15.0],
            presentation=1, hidden=0 if b == 0 else 1, fontsize=9.0,
            presentation_rect=[GRID_X + (k % 4) * CELL_W + TEXT_X, GRID_Y + (k // 4) * CELL_H + LONE_VALUE_LINE - 6.5, 44.0, 11.0],
            activebgcolor=clear, bordercolor=clear, focusbordercolor=clear, textcolor=clear,
            tricolor=clear, tribordercolor=clear,
            annotation="The value of knob %d of bank %d. Drag it, or click it and type a number. Right-click for "
                       "automation and for MIDI, key or macro maps of this knob." % (k + 1, b + 1),
            annotation_name="Bank %d Knob %d" % (b + 1, k + 1),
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

# The bank buttons, in the rail at the left of the face. Each is a Live parameter, so a key or a MIDI
# note can select a bank (Live's own key and MIDI mapping). They are buttons, not switches: the device
# never writes to them, so a bank change from the Twister makes no undo step.
# They have no color: the face draws them (paintRail in the script), so they can look like the side
# buttons of the Twister. Live draws a button of its own as a pill.
CLEAR = [0.0, 0.0, 0.0, 0.0]
NO_COLOR = {name: CLEAR for name in (
    "bgcolor", "bgoncolor", "activebgcolor", "activebgoncolor", "bordercolor", "focusbordercolor",
    "textcolor", "textoffcolor", "activetextcolor", "activetextoncolor")}
for b in range(BANKS):
    ident = "obj-bank-%d" % b
    name = "Select Bank %d" % (b + 1)
    box(ident, maxclass="live.text", varname="bank_%d" % b, mode=0, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text=str(b + 1), texton=str(b + 1), fontsize=FONT, **NO_COLOR,
        patching_rect=[120.0 + b * 110.0, 320.0, 25.0, 14.0],
        annotation="Makes the Twister control bank %d." % (b + 1), annotation_name="Bank %d" % (b + 1),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": AUTOMATED}},
        **shown([BANK_X, BANK_Y + b * BANK_STEP, BANK_W, BANK_H]))
    parameter(ident, name, name)
    box(ident + "-m", maxclass="message", text="bankbutton %d" % b, numinlets=2, numoutlets=1, outlettype=[""],
        patching_rect=[120.0 + b * 110.0, 345.0, 90.0, 22.0])
    line(ident, 0, ident + "-m", 0)
    line(ident + "-m", 0, "obj-script", 0)


# The controls of the three settings panels. They show the settings of the selected knob. They are hidden
# parameters: Live does not store them and they make no undo step. The lists above hold the settings.
def setting(name, ident, outlet=0):
    obj(ident + "-p", "prepend setting " + name, 1, [""], 0.0, 0.0, 110.0)
    boxes[-1]["box"]["patching_rect"] = [boxes[-2]["box"]["patching_rect"][0], 630.0, 120.0, 22.0]
    line(ident, outlet, ident + "-p", 0)
    line(ident + "-p", 0, "obj-script", 0)


def menu(name, items, rect, x, info):
    ident = "obj-ui-" + name
    # The menu has no color: the script draws it, with its text in the center (paintMenu). Live draws the
    # text of a menu at the left.
    clear = {key: CLEAR for key in ("activebgcolor", "bordercolor", "focusbordercolor", "textcolor", "tricolor")}
    box(ident, maxclass="live.menu", varname="ui_" + name, numinlets=1, numoutlets=3, outlettype=["", "", "float"],
        parameter_enable=1, fontsize=FONT, **clear, patching_rect=[x, 600.0, 100.0, 15.0], annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": items, "parameter_mmax": len(items) - 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


def tab(name, items, rect, x, info):
    """A selector of Live with its choices side by side: the one in use has the color of "on"."""
    ident = "obj-ui-" + name
    box(ident, maxclass="live.tab", varname="ui_" + name, numinlets=1, numoutlets=3, outlettype=["", "", "float"],
        parameter_enable=1, fontsize=FONT, num_lines_patching=1, num_lines_presentation=1,
        patching_rect=[x, 600.0, 100.0, 15.0], annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": items, "parameter_mmax": len(items) - 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


def check(name, rect, x, info):
    """A switch with its name beside it. The script draws the small box and the name (paintCheck): this
    control of Live has no color and is in front of both, so a click on the name works too."""
    ident = "obj-ui-" + name
    box(ident, maxclass="live.text", varname="ui_" + name, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text="", texton="", fontsize=FONT, **NO_COLOR, patching_rect=[x, 600.0, 60.0, 15.0],
        annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


def switch(name, off, on, rect, x, info):
    ident = "obj-ui-" + name
    box(ident, maxclass="live.text", varname="ui_" + name, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text=off, texton=on, fontsize=FONT, patching_rect=[x, 600.0, 60.0, 15.0],
        annotation=info, annotation_name=name.capitalize(),
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_" + name, "parameter_shortname": name, "parameter_type": ENUM,
            "parameter_enum": [off, on], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown(rect))
    parameter(ident, "ui_" + name, name)
    setting(name, ident)


box("obj-ui-name", maxclass="textedit", varname="ui_name", numinlets=1, numoutlets=4, outlettype=["", "int", "", ""],
    keymode=1, lines=1, fontname="Ableton Sans Medium", fontsize=FONT, bgcolor=FIELD, textcolor=TEXT, bordercolor=FIELD,
    border=0.0, rounded=0.0, parameter_enable=0, patching_rect=[-20.0, 600.0, 90.0, 18.0],
    textjustification=1,
    annotation="Name of the selected knob (12 characters). Type the name, then press Return or select a different knob. A knob with no name shows the name of the control that it is mapped to.", annotation_name="Name",
    **shown([KNOB_C + 2.0, ROW_1 + 1.0, KNOB_R - KNOB_C - 4.0, 13.0]))
setting("name", "obj-ui-name")
menu("style", ["Dot", "Bar", "Blended bar", "Spread bar"], [KNOB_C, ROW_2, KNOB_R - KNOB_C, 15.0], 100.0,
     "How the LED ring of the selected knob shows its value.")
tab("bipolar", ["Unipolar", "Bipolar"], [KNOB_L, ROW_3, KNOB_R - KNOB_L, 15.0], 220.0,
       "Bipolar: the knob has a center detent on the ring, and a reset goes to the center.")
# The menu of the push is below the Map button of the push: each group (Turn, Push) starts with its Map button.
menu("action", ["Gate", "Toggle", "Reset", "Fine"], [MAPS_C, ROW_5, MAPS_R - MAPS_C, 15.0], 340.0,
     "What a push on the selected knob does. Gate: on while pushed. Toggle: each push sets it on or off. "
     "Reset: the knob goes to its default. Fine: turn while pushed for small steps.")
menu("copy", ["More...", "Copy to row", "Copy to column", "Copy to all 16", "Colors to all 16",
              "Set default here", "Usual default", "Reset knob settings", "Map knobs in a row", "Map a device",
              "Reset bank settings"], [KNOB_L, ROW_6, KNOB_R - KNOB_L, 15.0], 460.0,
     "Copy: gives ring, polarity, push and colors of the selected knob to its row, its column or all 16 knobs "
     "of the bank (or only the colors). Names, maps and defaults do not change, and a knob whose push has a map keeps what its push does. "
     "Set default here: the value that the knob has now becomes its default, where Reset and a double-click go. "
     "Usual default: the default is the left end again (the center for a bipolar knob). "
     "Reset knob settings: the settings of the selected knob as in a new device. Its value and its maps stay, as does what a mapped push does, "
     "and so do the polarity and the range of a map that it has. Reset bank settings: the same for all 16 knobs. "
     "Map knobs in a row: click a control in Live for this knob, then for the next knob with no map, and so on. "
     "Map a device: click one control of a device in Live, and the knobs from this one get the controls of that device.")
boxes[-2]["box"]["annotation_name"] = "More"
menu("resolution", ["127", "254", "508", "1016"], [ALL_C, ALL_3, ALL_R - ALL_C, 15.0], 580.0,
     "Number of knob steps for the full travel, for all knobs. More steps: finer control and a longer turn.")
tab("speed", ["Even", "Fast"], [ALL_L, ALL_4, ALL_R - ALL_L, 15.0], 700.0,
       "Fast: a fast turn gives larger steps. Even: each click of a knob is one step.")
check("follow", [ALL_L, ALL_2, ALL_R - ALL_L, 15.0], 760.0,
       "On: when you turn or push a knob on the Twister, the panel selects that knob and shows its settings.")
check("use", [ALL_L, ALL_1, ALL_R - ALL_L, 15.0], 820.0,
       "On: Spin uses the Twister. Off: Spin puts the Twister back in its normal mode, so a different "
       "program can use it. The knobs on the panel and the maps work with the switch on or off. "
       "Switch this off before you delete Spin or close the Live Set, if you want the Twister back in its normal mode. "
       "Live does not save this switch: a Live Set opens with it on. The on / off button of the device does the same "
       "and Live saves it.")
switch("help", "Help", "Help", [ALL_L, ROW_6, ALL_R - ALL_L, 15.0], 880.0,
       "Opens a text on the face about the connection to the Twister: what the status means and what to do. "
       "A click on the status or on the text closes it.")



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


def map_row(part, y, range_y, x, subject):
    """The controls of one map: the Map button and the button that removes the map in one row, the range
    in the row `range_y`."""
    ident = "obj-ui-map" + part
    box(ident, maxclass="live.text", varname="ui_map" + part, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text="Map", texton="Click a control", fontsize=FONT, patching_rect=[x, 600.0, 74.0, 15.0],
        annotation="Click Map, then click a control in Live. " + subject + " then controls it. "
                   "The button shows the name of the control.", annotation_name="Map",
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_map" + part, "parameter_shortname": "map" + part, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown([MAPS_C, y, MAPS_R - MAPS_C - UNMAP_W - 2.0, 15.0]))
    parameter(ident, "ui_map" + part, "map" + part)
    setting("map" + part, ident)
    ident = "obj-ui-unmap" + part
    # A switch, not a button: Live draws a button of its own as a pill, and a switch has the shape of the
    # Map button beside it. The script sets it off again at once.
    box(ident, maxclass="live.text", varname="ui_unmap" + part, mode=1, numinlets=1, numoutlets=2, outlettype=["", ""],
        parameter_enable=1, text="\u00d7", texton="\u00d7", fontsize=11.0, patching_rect=[x + 130.0, 600.0, 15.0, 15.0],
        annotation="Removes the map.", annotation_name="Unmap",
        saved_attribute_attributes={"valueof": {
            "parameter_longname": "ui_unmap" + part, "parameter_shortname": "unmap" + part, "parameter_type": ENUM,
            "parameter_enum": ["Off", "On"], "parameter_mmax": 1, "parameter_invisible": HIDDEN}},
        **shown([MAPS_R - UNMAP_W, y, UNMAP_W, 15.0]))
    parameter(ident, "ui_unmap" + part, "unmap" + part)
    setting("unmap" + part, ident)
    if part == "knob":
        tab("modeknob", ["Remote", "Mod"], [MAPS_L, range_y, MODE_W, 15.0], x + 200.0,
               "Remote: the knob sets the value of the control, and Live shows the control in gray. "
               "Mod: the knob adds to the value that the control has in Live, and you can still move the control. "
               "In Mod a bipolar knob adds nothing at its center.")
    more = ""
    ends = (("min", MIN_X, "Min", "The value of the control in Live when {}. 0 % is the bottom of its range." + more),
            ("max", MAX_X, "Max", "The value of the control in Live when {}. 100 % is the top of its range. "
                                  "Max can be lower than Min." + more))
    for end, offset, title, info in ends:
        ident = "obj-ui-" + end + part
        when = {"knobmin": "the knob is fully left", "knobmax": "the knob is fully right",
                "pushmin": "the push is off", "pushmax": "the push is on"}[part + end]
        box(ident, maxclass="live.numbox", varname="ui_" + end + part, numinlets=1, numoutlets=2,
            outlettype=["", "float"], parameter_enable=1, fontsize=FONT,
            patching_rect=[x + 260.0 + (0.0 if end == "min" else 40.0), 600.0, 29.0, 15.0], annotation=info.format(when), annotation_name=title,
            saved_attribute_attributes={"valueof": {
                "parameter_longname": "ui_" + end + part, "parameter_shortname": end + part, "parameter_type": INT,
                "parameter_mmin": 0.0, "parameter_mmax": 100.0, "parameter_unitstyle": 5,
                "parameter_invisible": HIDDEN}},
            **shown([offset, range_y, RANGE_W, 15.0]))
        parameter(ident, "ui_" + end + part, end + part)
        setting(end + part, ident)


map_row("knob", ROW_2, ROW_3, 900.0, "The selected knob")
map_row("push", ROW_4, ROW_6, 1500.0, "The push of the selected knob")



def swap_require(text):
    """The calls of require() go to the modules in the text (only the word "require", not a longer name)."""
    text, count = re.subn(r"(?<![\w.$])require\(", "__spinRequire(", text)
    assert "require(" not in text.replace("__spinRequire(", ""), "a require() that the build does not know"
    return text


def release_script():
    """The three scripts as one text, with no test parts. The device holds this text."""
    def source(name):
        return (SOURCE / name).read_text()

    def module(name):
        text = swap_require(source(name).replace('"use strict";', ""))
        return ('__spinModules["%s"] = (function () {\n"use strict";\nconst module = {exports: {}};\n%s\nreturn module.exports;\n})();\n'
                % (name, text))

    device = source("spin_device.js")
    device, count = re.subn(r"[ \t]*// <dev>.*?// </dev>\n", "", device, flags=re.S)
    assert count >= 2, "the dev marks changed"
    device, count = re.subn(r'const LOG_PATH = "[^"]*";', 'const LOG_PATH = "";', device)
    assert count == 1, "the log path changed"
    assert device.count("autowatch = 1;") == 1, "the autowatch line changed"
    device = swap_require(device.replace("autowatch = 1;", "autowatch = 0;"))
    for word in ("udpreceive", "7405", "/Users/"):
        assert word not in device, "a test part is in the release script: " + word
    head = ("// Spin for Live %s. This text is made by build.py from spin_core.js, spin_logic.js,\n"
            "// spin_model.js and spin_device.js. Do not edit it here.\n"
            "const __spinModules = {};\n"
            'function __spinRequire(name) { return __spinModules[name.replace("./", "")]; }\n' % VERSION)
    return head + module("spin_core.js") + module("spin_logic.js") + module("spin_model.js") + device


# The face. It is the last box, so it is behind the controls.
FACE_INFO = {"annotation_name": "Spin",
             "annotation": "The 16 knobs of the bank that the Twister controls. Click a knob to see its settings on the right. "
                           "Drag up or down to change its value (Shift: fine). Double-click: its default. "
                           "Click the color bar below a knob (or Alt-click the knob) to push it, as on the Twister. "
                           "The small marks show what a knob controls in Live: M = Mod map, R = Remote map, P = map of its push. "
                           "The buttons at the left select the bank. Click the status below Twister, or Help, for help with the connection. "
                           "Click the Color or Pushed box to select a color."}
if RELEASE:
    box("obj-script", maxclass="v8ui", numinlets=2, numoutlets=2, outlettype=["", ""],
        parameter_enable=0, border=0, patching_rect=[120.0, 60.0, WIDTH, HEIGHT], **FACE_INFO,
        textfile={"text": release_script(), "filename": "none", "flags": 0, "embed": 1, "autowatch": 0},
        **shown([0.0, 0.0, WIDTH, HEIGHT]))
else:
    box("obj-script", maxclass="v8ui", filename="spin_device.js", numinlets=2, numoutlets=2, outlettype=["", ""],
        parameter_enable=0, border=0, patching_rect=[120.0, 60.0, WIDTH, HEIGHT], **FACE_INFO,
        textfile={"filename": "spin_device.js", "flags": 0, "embed": 0, "autowatch": 1},
        **shown([0.0, 0.0, WIDTH, HEIGHT]))

# The pages that Push and other control surfaces show for this device: eight knobs on each page (the
# top two rows and the bottom two rows of each bank of the Twister), with the pushes of the same knobs
# on the buttons. The last page has the four bank buttons.
pages = {}
for b in range(BANKS):
    for half in range(2):
        numbers = range(half * 8 + 1, half * 8 + 9)
        pages[str(len(pages))] = {
            "index": len(pages), "name": "Bank %d: %d-%d" % (b + 1, half * 8 + 1, half * 8 + 8),
            "parameters": ["Bank %d Knob %02d" % (b + 1, n) for n in numbers],
            "buttons": ["Bank %d Push %02d" % (b + 1, n) for n in numbers]}
pages[str(len(pages))] = {
    "index": len(pages), "name": "Select bank", "parameters": ["-"] * 8,
    "buttons": ["Select Bank %d" % (b + 1) for b in range(BANKS)] + ["-"] * 4}
parameters["parameterbanks"] = pages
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


BUILD.mkdir(exist_ok=True)
if not NO_INSTALL:
    INSTALL.mkdir(parents=True, exist_ok=True)
if RELEASE:
    # One file. The scripts of a test build must go: the release device does not use them.
    (BUILD / "release").mkdir(exist_ok=True)
    data = amxd(patcher)
    (BUILD / "release" / NAME).write_bytes(data)
    (BUILD / "release" / "spin_release.js").write_text(release_script())
    if not NO_INSTALL:
        shutil.copyfile(BUILD / "release" / NAME, INSTALL / NAME)
        for script in SCRIPTS:
            (INSTALL / script).unlink(missing_ok=True)
    print("built the release", NAME, len(data), "bytes,", len(boxes), "boxes,", len(parameters) - 2, "parameters")
else:
    if not NO_INSTALL:
        for script in SCRIPTS:
            shutil.copyfile(SOURCE / script, INSTALL / script)
        # The test build writes its log beside this file.
        device, count = re.subn(r'const LOG_PATH = "[^"]*";', 'const LOG_PATH = %s;' % json.dumps(str(HERE / "log.txt")),
                                (SOURCE / "spin_device.js").read_text())
        assert count == 1, "the log path changed"
        (INSTALL / "spin_device.js").write_text(device)
    if "--script" not in sys.argv:
        data = amxd(patcher)
        (BUILD / NAME).write_bytes(data)
        if not NO_INSTALL:
            shutil.copyfile(BUILD / NAME, INSTALL / NAME)
        print("built the test build", NAME, len(data), "bytes,", len(boxes), "boxes,", len(parameters) - 2, "parameters")
print("not installed (--no-install)" if NO_INSTALL else "installed in %s" % INSTALL)
