# Spin for Live

Spin turns a DJ TechTools MIDI Fighter Twister into 64 knobs for Ableton Live that always tell the truth. The LED ring under each knob shows the real value, the colours are yours to choose, and the panel in Live mirrors the hardware knob for knob. Click **Map**, click any control in Live, and the knob is connected. No MIDI learn, no pickup jumps, no knob that points one way while the sound does another.

It is the Max for Live sibling of the Spin module in the Entangled Particles plugin for VCV Rack, and it uses the same "native mode" of the Twister, where the computer draws every LED and the knobs send fine steps.

![The Spin device in Live](images/spin-device.png)

## What you get

- **Four banks of 16 knobs** in one device: 64 knobs and 64 pushes, each one a Live parameter that you can automate.
- **A Map button for every knob and every push**, with a range for each map.
- **Mod or Remote for every knob map.** Mod adds to a control and leaves it free; Remote takes the control over.
- **LED rings that follow everything**: your hand, the mouse, automation, undo.
- **Up to 1016 steps** for one sweep of a knob, with an optional speed-sensitive mode.
- **Four things a push can do**: Gate, Toggle, Reset and Fine.
- **A colour for each knob**, and a second colour that shows while its push is on.
- **Everything is saved with the Live Set**: values, names, colours, maps.

## What you need

- A MIDI Fighter Twister with firmware dated 17 September 2026 (`20260917`) or later. That is the first firmware with the native mode that Spin uses. Update with the Midi Fighter Utility from DJ TechTools if yours is older. Spin tells you when it is.
- Ableton Live with Max for Live. Spin was made and tested in Live 13 (beta 31). It has not been tried in Live 12.

## Setup

You do this once.

1. Put `Spin.amxd` anywhere you like. Live's User Library is a good place. It is a single file with nothing else to install.
2. Connect the Twister.
3. In Live, open **Settings** and select **Link, Tempo & MIDI**.
4. Set one **Control Surface** to **MaxForLive**. Set its **Input** and its **Output** to **Midi Fighter Twister**.
5. Drag Spin onto a MIDI track. Any MIDI track will do; Spin passes MIDI through untouched.

A few seconds later the dot in Spin's header turns green and the Twister lights up in the colours of bank 1.

Spin does not have to sit on the track it controls. One Spin device can reach every control in the Set.

## The panel

The left side is the face: the 16 knobs of the bank in use, drawn the way the Twister shows them. Each knob has its LED ring, its number, a colour bar, a name and its value.

The right side is the strip: the settings of the knob you selected. Its title shows which one, for example `BANK 1  KNOB 4`. The selected knob has a bright frame on the face.

The header holds the bank buttons `1` to `4` and the connection status.

### Knobs

| To do this | On the Twister | With the mouse |
| --- | --- | --- |
| Change a value | Turn the knob | Drag the knob up or down |
| Change it finely | Set the push to **Fine**, then push and turn | Hold Shift while you drag |
| Go to the default | Set the push to **Reset**, then push | Double-click the knob |
| See the settings of a knob | | Click the knob |

A knob gesture is one step in Live's undo history, not hundreds. Spin writes the value to Live when the knob comes to rest.

### Banks

The Twister controls one bank at a time, and the panel shows that bank.

- On the Twister, the middle side button on the right goes to the next bank and the middle side button on the left goes to the previous one.
- In Live, click `1`, `2`, `3` or `4` in the header.
- The four bank buttons are Live parameters (`Select Bank 1` to `Select Bank 4`), so you can give each one a key or a MIDI note with Live's own key and MIDI mapping.

Knobs in the other banks keep working. Their maps stay connected and their automation plays; you just cannot see or turn them until you come back.

A Live Set always opens in bank 1.

## Maps

A map connects a knob to a control in Live: a filter frequency, a send, a macro, a device switch.

1. Click the knob on the face.
2. Click **Map** in the strip. The button turns orange and reads `Click a control`.
3. Click the control in Live.

The button now shows the name of the control, and so does the knob on the face (in light blue, until you give the knob a name of your own). To change your mind before step 3, click the button again.

The small **x** removes the map.

A control can belong to one map. If you map it to a second knob, the second knob takes it.

### Mod and Remote

When a knob has a map, a switch appears beside it. It decides how the knob and the control work together.

| | Mod | Remote |
| --- | --- | --- |
| What the knob does | Adds to the value the control has in Live | Sets the value of the control |
| The control in Live | Stays free. You can move it and automate it, and it shows Live's blue modulation arc. | Is taken over and shown in grey |
| The LED ring | Bipolar: centre means "nothing added" | Unipolar: shows the real value of the control |

A new map starts in **Mod**, the way modulators in Live work today.

The ring follows the switch, and nothing jumps when you flip it:

- **To Mod**: the knob becomes bipolar and goes to its centre, so the control stays exactly where it is.
- **To Remote**: the knob becomes unipolar and takes the value the control has at that moment.

You can still set **Unipolar** or **Bipolar** yourself afterwards. A pan control in Remote, for example, is nicer with a centre detent.

### Ranges

The two percent boxes beside each map set its range.

- **Remote**: the first box is the value of the control with the knob fully left, the second with the knob fully right. `0 %` and `100 %` are the ends of the control's travel. Make the first box higher than the second and the knob works backwards.
- **Mod**, bipolar knob: the distance between the two boxes is how far the knob can push the control each way. `0 %` and `100 %` reach the full travel down and up; `0 %` and `25 %` reach a quarter.
- **Mod**, unipolar knob: the knob adds from the first box (fully left) to the second (fully right).

### Maps for the push

The second **Map** row, below **Push**, maps the push of the knob in the same way. The first percent box is the value while the push is off, the second while it is on. With **Gate** the control is on while you hold the knob down. With **Toggle** each push switches it. That makes a knob's push a good bypass switch for the very thing the knob controls.

A push map always works as Remote.

## The settings of a knob

| Setting | What it does |
| --- | --- |
| **Name** | Up to 8 characters, shown on the face. Type it and press Return. |
| **Ring** | How the LED ring shows the value: `Dot`, `Bar`, `Blended bar` or `Spread bar`. The blended styles fade between LEDs, so you can read a value more finely than 11 LEDs suggest. |
| **Unipolar / Bipolar** | Bipolar gives the ring a centre detent, shows the value as plus and minus, and makes Reset go to the centre. A map sets this for you (see [Mod and Remote](#mod-and-remote)). |
| **Push** | `Gate`: on while pushed. `Toggle`: each push switches on or off. `Reset`: the knob goes to its default. `Fine`: push and turn for small steps. |
| **Colour** | Two boxes, each with a palette. **Knob** is the colour of the LED under the knob. **Pushed** is its colour while the push is on. The palette has 36 colours and the four bank colours. |
| **Copy to...** | Copies ring, polarity, push and colours of this knob to its `Row`, its `Column` or `All 16` knobs of the bank. Names and maps stay as they are. |

Two more settings at the bottom of the strip apply to all knobs:

| Setting | What it does |
| --- | --- |
| **Steps** | How many steps make one full sweep: `127`, `254`, `508` or `1016`. More steps give finer control and a longer turn. |
| **Even / Fast** | `Fast` makes a quick turn travel further than a slow one. |
| **Use Twister** | Off hands the Twister back: Spin puts it in its normal mode so another program can use it. The panel and the maps keep working with the mouse and with automation. |

## Spin in the Live Set

Each knob and each push is a Live parameter, named so they sort well: `Bank 1 Knob 01` to `Bank 4 Knob 16`, and `Bank 1 Push 01` to `Bank 4 Push 16`. You can automate them, and the rings on the Twister follow the automation.

A push parameter holds the state of a **Toggle**. A push set to Gate, Reset or Fine is momentary and is not written to its parameter.

Values, names, colours, settings and maps are saved in the Live Set. Undo and redo in Live cover all of them, maps included.

## The connection status

The dot and the text in the header show the state of the Twister. Click the text, or the small `?` beside it, for an explanation. For the conditions that need you to do something, the explanation opens by itself.

| Status | Meaning |
| --- | --- |
| Green dot, `Twister` | Connected. The explanation shows the firmware date. |
| `No Twister` | The Twister does not answer. |
| `No control surface` | Live has no MaxForLive control surface. See [Setup](#setup). |
| Orange dot, `Old firmware` | The firmware is older than 17 September 2026. |
| `Twister off` | **Use Twister** is off. |
| `In use by another Spin` | A second Spin device has the Twister. |

## Good to know

- **One Twister, one Spin.** If a Set has two Spin devices, the first one gets the Twister and the other one says so. The second takes over when you delete the first or switch its **Use Twister** off. Its panel and its maps work in the meantime.
- **Spin in VCV Rack and Spin in Live cannot share the Twister.** Close Rack, or switch **Use the Twister** off in the menu of Spin in Rack. This also applies to Rack running as a plugin inside Live.
- **The two bottom side buttons** of the Twister, pushed together, switch it between native mode and normal mode. Spin sets native mode again after about a second. To really hand the Twister to another program, use **Use Twister**.
- **Before you delete Spin or close the Set, switch Use Twister off** if you want the Twister back in its normal mode. Live cuts a device off from the hardware before it tells the device that it is going away, so Spin gets no chance to tidy up by itself. If you forget, the Twister simply keeps its last colours. Push the two bottom side buttons together, or unplug it and plug it in again, and it is back to normal. If you open another Set with Spin, there is nothing to do: Spin takes the Twister again.
- **The other four side buttons** have no function in Spin.

## Problems

| What you see | What to do |
| --- | --- |
| `No control surface` | In Live's Settings, under Link, Tempo & MIDI, set a Control Surface to MaxForLive with Midi Fighter Twister as Input and Output. |
| `No Twister` | Check the USB cable. Check that the MaxForLive control surface has Midi Fighter Twister as both Input and Output. Check that Spin in Rack is not using it. |
| `Old firmware`, orange dot | Update the Twister with the Midi Fighter Utility. |
| `In use by another Spin` | Delete the other Spin device, or switch its **Use Twister** off. |
| The Twister does not work in another program while Live is open | Spin keeps it in native mode. Switch **Use Twister** off. |
| The Twister keeps Spin's colours after you deleted Spin or closed the Set | It is still in native mode. Push the two bottom side buttons together. Next time, switch **Use Twister** off first. |
| A mapped control is grey and you cannot move it | The map is in Remote. Switch it to Mod, or remove the map. |
| A knob in Mod cannot reach the top or the bottom of a control | Mod adds to the value the control has in Live. Move the control itself, or widen the range in the two percent boxes. |
| The Map button does nothing when you click a control | Spin's own controls cannot be mapped. Some controls in Live are not parameters and cannot be mapped by any device. |

## Different from Spin in Rack

- A knob in Rack has a CV jack. A knob in Live has a **Map** button, because Live has no cables.
- Rack uses one module for each bank. Live uses one device with all four banks.
- The voltage ranges of Rack become **Unipolar / Bipolar** and the range boxes of each map.
- The settings live in the strip on the panel, where Rack has them in the right-click menu.

## For developers

The device is generated; there is no patch to edit by hand.

| File | What it is |
| --- | --- |
| `src/spin_core.js` | The Twister messages, the ring patterns, the record of what the hardware shows. A port of `SpinCore.hpp` from the Rack plugin. |
| `src/spin_model.js` | Banks, turn and push logic, settings, the lists that are saved. |
| `src/spin_device.js` | The panel, the connection to Live and to the Twister, the maps. |
| `build.py` | Writes `Spin.amxd` and installs it in Live's User Library. |
| `tests/` | Tests for the core and the model. They run in Node. |
| `tools/` | Helpers for testing the device in a running Live. |

```sh
node tests/test_spin_core.js       # compares the core with the C++ original
node tests/test_spin_model.js
python3 -B build.py --release      # one file: build/release/Spin.amxd
python3 -B build.py                # test build, with test commands and a log
```

The release build holds its script inside the device. The test build keeps the three scripts as files beside the device, listens for test commands on UDP port 7405 and writes `log.txt`; do not give that one to anybody.
