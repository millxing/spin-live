#!/usr/bin/env python3
"""Loads the new build of Spin in the open Live Set.

Run: python3 -B tools/reload.py <track index>     (the Spin device must be the first device of the track)

Live reads the device file again when a deleted device comes back with undo. The device then has all
its values, settings and maps (tested in Live 13). So this tool deletes the device and undoes that.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
track = int(sys.argv[1])


def live(kind, params):
    out = subprocess.run([sys.executable, "-B", str(HERE / "live.py"), kind, json.dumps(params), "400000"],
                         capture_output=True, text=True).stdout
    reply = json.loads(out)
    if not reply.get("ok"):
        raise SystemExit("%s failed: %s" % (kind, out[:300]))
    return reply["result"]


old = live("get_device_parameters", {"track_index": track, "device_index": 0})
if old["parameters"][1]["name"] != "Bank 1 Knob 01":
    raise SystemExit("the first device of track %d is not Spin" % track)
live("delete_device", {"track_index": track, "device_index": 0})
time.sleep(1.5)
live("undo", {})
time.sleep(3.5)
new = live("get_device_parameters", {"track_index": track, "device_index": 0})
same = [p["value"] for p in old["parameters"]] == [p["value"] for p in new["parameters"][:len(old["parameters"])]]
print("loaded the new build on track %d, %d parameters, values %s" % (track, len(new["parameters"]), "the same" if same else "DIFFERENT"))
