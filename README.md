# Spin for Live

Spin turns a DJ TechTools MIDI Fighter Twister into 64 knobs for Ableton Live, each with an LED ring that shows the real value of the control it is mapped to. The colors are yours to choose, and the panel in Live mirrors the hardware knob for knob. Click **Map**, click any control in Live, and the knob is connected. No MIDI learn, no pickup jumps, no knob that points one way while the sound does another.

It is the Max for Live sibling of the Spin module in the Entangled Particles plugin for VCV Rack, and it uses the same "native mode" of the Twister, where the computer draws every LED and the knobs send fine steps.

![The Spin device in Live](images/spin-device.png)

## What you get

- **Four banks of 16 knobs** in one device: 64 knobs and 64 pushes, each one a Live parameter that you can automate. Right-click the value of a knob and you get Live's own menu, as on any control in Live.
- **A Map button for every knob and every push**, with a range for each map.
- **A whole device in one click.** Pick **Map a device**, click any control of an instrument or effect, and its controls land on the knobs in order.
- **Mod or Remote for every knob map.** Mod adds to a control and leaves it free; Remote takes the control over.
- **Knob moves that record.** Arm automation in Live, press record and turn: the curve lands in the clip or on the track.
- **LED rings that follow everything**: your hand, the mouse, automation, undo.
- **Up to 1016 steps** for one sweep of a knob, with an optional speed-sensitive mode, and a side button that makes every knob fine while you hold it.
- **Four things a push can do**: Gate, Toggle, Reset and Fine.
- **A default for each knob** that you set yourself, one push or one double-click away.
- **A color for each knob**, and a second color that shows while its push is on.
- **Everything is saved with the Live Set**: values, names, colors, maps.

## What you need

- A MIDI Fighter Twister with firmware dated 17 September 2026 (`20260917`) or later. That is the oldest firmware Spin supports, and the first with the native mode that Spin uses. Update with the Midi Fighter Utility from DJ TechTools if yours is older. Spin tells you when it is.
- Ableton Live with Max for Live. Spin was made and tested in Live 13 (beta 31). It has not been tried in Live 12.

## Setup

You do this once.

1. Download `Spin.amxd` from the [latest release](https://github.com/millxing/spin-live/releases/latest) and put it anywhere you like. Live's User Library is a good place. It is a single file with nothing else to install.
2. Connect the Twister.
3. In Live, open **Settings** and select **Link, Tempo & MIDI**.
4. Set one **Control Surface** to **MaxForLive**. Set its **Input** and its **Output** to **Midi Fighter Twister**.
5. Drag Spin onto a MIDI track. Any MIDI track will do; Spin passes MIDI through untouched.

A few seconds later the lamp under **Twister**, at the right of Spin's panel, turns green and reads `Connected`, and the Twister lights up in the colors of bank 1.

Spin talks to the Twister on MIDI channel 4, the Twister's factory setting for its system channel. If you ever changed that in the Midi Fighter Utility, set it back to 4.

Spin does not have to sit on the track it controls. One Spin device can reach every control in the Set.

## The panel

The left side is the face: the 16 knobs of the bank in use, drawn the way the Twister shows them. Each knob has its LED ring, its number on the cap, a color bar, a name and its value. A knob you have not touched yet is drawn quietly, with a short color bar, so the knobs you use stand out and an empty bank stays calm.

At the far left of the face is the bank rail: four buttons, `1` to `4`, each with a bar in the color of its bank, like the side buttons of the Twister.

The value is the real thing wherever Spin can get it. A knob with a Remote map shows what the control in Live shows, such as `632 Hz` or `Low-pass`. A knob with a Mod map shows what it adds, such as `+12.5 %`. A knob with no map shows its own position.

Small dark tags below the value tell you what a knob is connected to: a blue **M** for a Mod map, an amber **R** for a Remote map, a gray **P** for a map of its push. They stay quiet on purpose: the strong colors on the face are the ones you choose for your knobs.

The value on the face is also a real Live number box, invisible but there. Right-click it for Live's own menu: **Show Automation**, **Edit MIDI Map**, **Map to Macro** and the rest. When a knob has automation, Live's automation dot appears in front of its value.

Right of the face are three panels, built like the panels of Live's own devices.

**Knob** shows which knob you selected, for example `Knob 4` of `Bank 1`, and what that knob is: its name, its ring, its polarity and its two colors. The selected knob has a thin light frame on the face.

**Maps** shows what the knob does in Live. The dark display at its top names the place the knob leads to, such as `Bass › Auto Filter › Frequency`, and below that, in large figures, the value the control has right now. When the place is too long for the display, it loses the track first; the name of the control always stays. For a knob with a Mod map the large value is what the control has with the knob's share added, such as `1.4 kHz`, and the share itself stands beside it, such as `+12.5 %`. The thin line at the bottom of the display is the full travel of the control: the lit part is the range the knob can reach, and the white mark is where the control is now. Under the display are the two maps of the knob, **Turn** and **Push**.

**Twister** shows the connection and holds the settings that apply to all knobs.

The panels take their colors and their typeface from Live, so they look like one of Live's own devices in whichever theme you use. The switches are Live's own too: of two choices side by side, the one in use is lit.

With **Follow** on, you do not have to click at all: turn or push a knob on the Twister and the panels show that knob. Follow is calm about it. While you play two knobs at once, the panels stay with the one they show, and for two seconds after you change a setting they stay where you are working.

Short messages appear in the display when Spin did something you might not expect, for example when a map moved from one knob to another. They go away after a few seconds, or when you select another knob.

### Knobs

| To do this | On the Twister | With the mouse |
| --- | --- | --- |
| Change a value | Turn the knob | Drag the knob up or down |
| Change it finely | Hold the top left side button and turn. Or set the push to **Fine**, then push and turn. | Hold Shift while you drag |
| Go to the default | Push the knob. New knobs start in **Reset** mode. For other modes, hold the top right side button and push. | Double-click the knob |
| Push a knob | Push it | Click the color bar below the knob (it lights up under the mouse), or Alt-click the knob |
| Use Live's menu for a knob | | Right-click its value |
| See the settings of a knob | Turn or push it (with **Follow** on) | Click the knob |

The default of a knob is the left end, or the center for a bipolar knob. A knob with a Remote map has a better one: the default of the control it sets, so a reset puts a volume at 0 dB and not at silence. To choose your own, put the knob where you want it and pick **Set default here** from the **More...** menu. A default of your own is a place on the knob, so Spin drops it when the knob changes between unipolar and bipolar or between Mod and Remote.

A knob gesture is one step in Live's undo history, not hundreds. Spin writes the value to Live when the knob has been at rest for a third of a second. If you save the Set in that third of a second, the Set holds the value from before the gesture.

### Recording automation

Spin's knobs record like Live's own. Switch on **Automation Arm**, start recording in the Session or the Arrangement, and turn. While Live records, Spin writes the knob to Live about 30 times a second, so the curve in the clip is the move you made.

The pushes record too:

| Push | What is recorded | What plays back |
| --- | --- | --- |
| **Gate** | The push parameter, on while you hold the knob | The push map switches with the automation |
| **Toggle** | The push parameter, each time it switches | The same |
| **Reset** | The knob jumping to its default, on the knob's own lane. The push parameter records the press too. | The knob jumps as it did. A push map follows the press. |
| **Fine** | The fine move of the knob, on the knob's lane. The push parameter records the press too. | The knob moves as it did. A push map follows the press. |

Automation lanes carry the fixed names of the parameters, such as `Bank 1 Knob 07`, not the name you typed for the knob. Live fixes the name of a parameter when a device is built, and a device cannot change it afterwards.

When a knob has automation and you grab it, your hand wins. Live grays the automation out and lights its **Re-Enable Automation** button, exactly as it does for its own controls. Click that button to hand the knob back.

A recorded take adds many steps to the undo history. That is how recording works in Live; outside of recording a gesture stays one step.

### Banks

The Twister controls one bank at a time, and the panel shows that bank.

- On the Twister, the middle side button on the right goes to the next bank and the middle side button on the left goes to the previous one.
- In Live, click `1`, `2`, `3` or `4` in the bank rail at the left of the face.
- The four bank buttons are Live parameters (`Select Bank 1` to `Select Bank 4`), so you can give each one a key or a MIDI note with Live's own key and MIDI mapping.

Knobs in the other banks keep working. Their maps stay connected and their automation plays; you just cannot see or turn them until you come back.

A Live Set always opens in bank 1.

## Maps

A map connects a knob to a control in Live: a filter frequency, a send, a macro, a device switch.

1. Click the knob on the face.
2. Click **Map** beside **Turn** in the Maps panel. The button lights up and reads `Click a control`.
3. Click the control in Live.

The button now shows the name of the control, and so does the knob on the face (in light gray, until you give the knob a name of your own, which is white and bold). A long name is shortened to fit beside the knob, so `LFO Stereo Mode` becomes `LFO St. Mode`. The display above always shows the full path: track, device and control. Rest the mouse on the Map button and Live's Info View shows it too. To change your mind before step 3, click the button again.

The small **×** beside it removes the map.

Until a knob has a map, the row below the Map button is gray. It shows what a new map will get: **Mod**, with a depth of `50 %`.

A control can belong to one map. If you map it to a second knob, the second knob takes it, and Spin tells you which knob gave it up.

### Many maps at once

Two entries in the **More...** menu save you most of the clicking.

- **Map a device.** Select the knob to start from, pick **Map a device**, and click any one control of an instrument or effect. Spin gives the controls of that device to the knobs from there on, in Live's own order, the order a Push shows them in. Knobs that already have a map are skipped, and so are controls that already belong to a knob. The device's on/off switch is left out; that one is better on a push. An empty bank and one click put the first 16 controls of a synth under your hands.
- **Map knobs in a row.** Select the first knob, pick **Map knobs in a row**, and click one control after another in Live. After each click Spin moves on to the next knob without a map. Click **Map** to stop.

Both follow the usual rule: a control Live can modulate becomes a Mod map, a control that moves in steps becomes a Remote map.

### Three ways to set up a bank

- **A synth under your hands.** Empty bank, **Map a device**, one click. Then switch the knobs you want to *own* to Remote, and leave the rest in Mod so the patch stays editable with the mouse.
- **A performance page.** Map eight controls from eight different devices with **Map knobs in a row**: a filter here, a send there, a delay time. Give each knob a short name and a color per instrument.
- **A knob with a kill switch.** Map the turn to a send amount and the push, set to **Toggle**, to the on/off switch of the effect on the return track.

### Mod and Remote

When a knob has a map, a switch appears beside it. It decides how the knob and the control work together.

| | Mod | Remote |
| --- | --- | --- |
| What the knob does | Adds to the value the control has in Live | Sets the value of the control |
| The control in Live | Stays free. You can move it and automate it, and it shows Live's blue modulation arc. | Is taken over and shown in gray |
| The LED ring | Bipolar: center means "nothing added" | Unipolar: shows the real value of the control. A filter at half its travel lights half the ring. |

A new map starts in **Mod**, the way modulators in Live work today. There is one exception. Live cannot modulate a control that moves in steps, such as a filter type or an on/off switch, so Spin maps those as **Remote** and says so.

The ring follows the switch, and the sound does not jump when you flip it:

- **To Mod**: the knob becomes bipolar and goes to its center, so the control stays exactly where it is.
- **To Remote**: the knob becomes unipolar and takes the value you hear at that moment, including whatever the knob was adding in Mod. If the Remote range of the knob is too narrow to hold that value, Spin widens the range and tells you.

You can still set **Unipolar** or **Bipolar** yourself afterwards. A pan control in Remote, for example, is nicer with a center detent. When you change the polarity of a knob in Mod, Spin moves the knob so that it keeps adding the same amount. If the knob was taking away and the new range could not do that, Spin widens the range and tells you, so the sound never jumps.

Flipping the switch takes two steps in Live's undo history: one for the old map, one for the new.

### Ranges

The percent boxes beside each map set its range. What they mean depends on the map, and Live's Info View explains the box under the mouse.

- **Remote**: two boxes. The first is the value of the control with the knob fully left, the second with the knob fully right. `0 %` and `100 %` are the ends of the control's travel. Make the first box higher than the second and the knob works backwards.
- **Mod**, bipolar knob: one box, the **depth**. It is how far the knob moves the control each way from its center. A new knob starts at `50 %`, half the travel each way. `100 %` reaches the full travel down and up; `25 %` reaches a quarter. A negative depth turns the direction around.
- **Mod**, unipolar knob: two boxes. The knob adds from the first (fully left) to the second (fully right). Both can go from `-100 %` to `100 %`, so a knob can also take away: `0 %` and `-40 %` make a knob that pulls a control down by up to 40 percent.

Remote and Mod keep their own ranges. Switch a knob from one to the other and back, and each range is as you left it.

### Maps for the push

The **Push** group, below **Turn**, maps the push of the knob in the same way. It starts with a **Map** button of its own. Below that is the menu that sets what a push does, and then two percent boxes labeled `Off / On`: the value of the control while the push is off, and while it is on. With **Gate** the control is on while you hold the knob down. With **Toggle** each push switches it. That makes a knob's push a good bypass switch for the very thing the knob controls. When you map a Toggle push, it takes the state the control already has, so mapping a device's on/off switch does not switch the device.

A push map always works as Remote. It follows the push whatever the push is set to: with **Reset** or **Fine** the mapped control is on while you hold the knob down, as with Gate.

## The settings of a knob

| Setting | What it does |
| --- | --- |
| **Name** | Up to 12 characters, capitals and small letters, shown on the face. Type it and press Return, or just select another knob. A knob with no name shows the name of the control it turns. A knob with a map for its push only shows the control of the push. |
| **Ring** | How the LED ring shows the value: `Dot`, `Bar`, `Blended bar` or `Spread bar`. The blended styles fade between LEDs, so you can read a value more finely than 11 LEDs suggest. |
| **Unipolar / Bipolar** | Bipolar gives the ring a center detent, shows the value as plus and minus, and makes Reset go to the center. A map sets this for you (see [Mod and Remote](#mod-and-remote)). |
| The menu in the **Push** group | `Gate`: on while pushed. `Toggle`: each push switches on or off. `Reset`: the knob goes to its default. `Fine`: push and turn for small steps. |
| **Color** and **Pushed** | Two boxes, each with a palette. **Color** is the color of the LED under the knob. **Pushed** is its color while the push is on. The palette has 36 colors and the four bank colors. |
| **More...** | A menu of things you do now and then. `Copy to row`, `Copy to column` and `Copy to all 16` give ring, polarity, push and colors of this knob to other knobs of the bank; `Colors to all 16` copies only the two colors. Names, maps, ranges and defaults stay as they are, and a knob whose push has a map keeps what its push does, so a copy never switches a mapped control. `Set default here` makes the present value the default of the knob, and `Usual default` takes that back. `Reset knob settings` returns the settings of the knob to what a new device has; its value and its maps stay. So do the polarity and the ranges of a map it has, and what a mapped push does (a Toggle that is on stays on), so nothing you hear changes. `Reset bank settings` does the same for all 16 knobs. `Map knobs in a row` and `Map a device` are explained under [Many maps at once](#many-maps-at-once). |

Four settings in the Twister panel apply to all knobs:

| Setting | What it does |
| --- | --- |
| **Steps** | How many steps make one full sweep: `127`, `254`, `508` or `1016`. More steps give finer control and a longer turn. |
| **Even / Fast** | `Fast` makes a quick turn travel further than a slow one. |
| **Follow** | On: the panels show the knob you last turned or pushed on the Twister. Off: they stay on the knob you clicked. |
| **Use Twister** | Off hands the Twister back: Spin puts it in its normal mode so another program can use it. The panel and the maps keep working with the mouse and with automation. This switch is for the moment and is not saved: a Set always opens with it on. |

To keep Spin away from the Twister for good in one Set, switch the device off with its on/off button in Live's title bar. Live saves that button, and Spin leaves the Twister alone for as long as it is off. Live stops a device that is off, so Spin does nothing at all until you switch it on again.

## Spin in the Live Set

Each knob and each push is a Live parameter, named so they sort well: `Bank 1 Knob 01` to `Bank 4 Knob 16`, and `Bank 1 Push 01` to `Bank 4 Push 16`. You can automate them, and the rings on the Twister follow the automation.

A push parameter holds the state of a **Toggle**. A push set to Gate is momentary. It is written to its parameter only while Live records, so it can be recorded as automation without filling the undo history the rest of the time.

On a Push, or any controller that shows device parameters in pages of eight, Spin offers nine pages: `Bank 1: 1-8`, `Bank 1: 9-16` and so on for the four banks, then `Select bank`. Live reports these pages for the device; they have not been tried on a real Push.

Values, names, colors, settings and maps are saved in the Live Set. Undo and redo in Live cover all of them, maps included.

## The connection status

The lamp and the words under **Twister** show the state of the Twister. Click them, or the **Help** button at the bottom of that panel, for an explanation. For the problems that need you to do something (no control surface, a control surface problem, old firmware), the explanation opens by itself.

| Status | Meaning |
| --- | --- |
| Green lamp, `Connected` | Connected. The explanation shows the firmware date. |
| `Not found` | The Twister does not answer. |
| `Surface stuck` | Live's MaxForLive control surface gives no reply at all. See [Problems](#problems). |
| `No control surface` | Live has no MaxForLive control surface. See [Setup](#setup). |
| `Surface problem` | Live has a MaxForLive control surface, but it did not accept all of Spin's controls. |
| Orange lamp, `Old firmware` | The firmware is older than 17 September 2026. Spin does not send anything to such a Twister; it stays in its normal mode. |
| `Not in use` | **Use Twister** is off. |
| `Device off` | Spin is switched off with its on/off button in Live. |
| `In use by another Spin` | A second Spin device has the Twister. |

## Good to know

- **One Twister, one Spin.** If a Set has two Spin devices, the first one gets the Twister and the other one says so. The second takes over when you delete the first or switch its **Use Twister** off. Its panel and its maps work in the meantime.
- **Spin in VCV Rack and Spin in Live cannot share the Twister.** Close Rack, or switch **Use the Twister** off in the menu of Spin in Rack. This also applies to Rack running as a plugin inside Live.
- **The two bottom side buttons** of the Twister, pushed together, switch it between native mode and normal mode. Spin sets native mode again after about a second. To really hand the Twister to another program, use **Use Twister**.
- **Before you delete Spin or close the Set, switch Use Twister off** if you want the Twister back in its normal mode. Live cuts a device off from the hardware before it tells the device that it is going away, so Spin gets no chance to tidy up by itself. If you forget, the Twister simply keeps its last colors. Push the two bottom side buttons together, or unplug it and plug it in again, and it is back to normal. If you open another Set with Spin, there is nothing to do: Spin takes the Twister again.
- **The six side buttons.** The middle pair changes the bank. The top left one, held, makes every knob turn in fine steps. The top right one, held, turns a push into "go to the default". The bottom pair, pushed together, is the Twister's own native mode switch (see above).
- **Spin rests when nothing happens.** It checks ten times a second while idle and a hundred times a second while you play, and it redraws its panel at most 25 times a second, so a Set with Spin in it costs next to nothing when you are not touching the Twister.
- **A Gate push and its automation.** If a Gate push has recorded automation and you push the knob by hand while it plays, your hand wins, as with a knob: Live suspends that automation until you click **Re-Enable Automation**.
- **How this manual was tested.** The device was made and tested in Live 13 beta 31, with a real Twister and with the device saved in a Live Set. Maps, ranges, recording, undo and the connection were measured in Live. Not tried yet: Live 12, a real Push, saving Spin as a preset (`.adv`), and a Twister with old firmware. The right-click menu and typing into the value of a knob are Live's own number box at work; they were checked in pictures, not yet by hand.

## Problems

| What you see | What to do |
| --- | --- |
| `No control surface` | In Live's Settings, under Link, Tempo & MIDI, set a Control Surface to MaxForLive with Midi Fighter Twister as Input and Output. |
| `Surface problem` | Set the MaxForLive control surface to **None** in Live's Settings and then to **MaxForLive** again. If another Max for Live device also uses that control surface, remove it. |
| The Twister is lit but nothing answers | Check that its system channel is 4 in the Midi Fighter Utility. |
| A knob turns but nothing is recorded | Switch on **Automation Arm** in Live. In the Session, the track must also be armed and a clip must be recording. |
| A knob does not follow its automation any more | You moved it by hand, so Live suspended the automation. Click **Re-Enable Automation** in Live. |
| A map came out as Remote though new maps are Mod | The control moves in steps. Live cannot modulate those. |
| `Not found` | Most often Live has dropped the Twister from the ports of the control surface. That can happen when the Twister is plugged in again: it may come back under a new name, such as **Midi Fighter Twister #2**, and Live then resets both ports to **None**.<br>1. In Live, open **Settings** and select **Link, Tempo & MIDI**.<br>2. Find the row where the Control Surface is **MaxForLive**.<br>3. Set **Input** and **Output** in that row to the Twister, under whatever name it has now.<br>4. Close Settings. Spin shows `Connected` a few seconds later.<br>If both ports were already right, check the USB cable, and check that Spin in Rack is not using the Twister. |
| `Surface stuck` | Live's MaxForLive control surface has stopped answering Spin. A deleted Max for Live device that kept its MIDI connection can leave it in this state (Spin before version 1.2 did that when you deleted the device that was using the Twister). In Live's Settings, set the control surface from **MaxForLive** to **None** and back to **MaxForLive**, then set Input and Output to Midi Fighter Twister again. |
| `Old firmware`, orange lamp | Update the Twister with the Midi Fighter Utility. |
| `In use by another Spin` | Delete the other Spin device, switch its **Use Twister** off, or switch that device off. |
| `Device off` | Switch Spin on with the on/off button in its title bar. |
| The Twister does not work in another program while Live is open | Spin keeps it in native mode. Switch **Use Twister** off. |
| The Twister keeps Spin's colors after you deleted Spin or closed the Set | It is still in native mode. Push the two bottom side buttons together. Next time, switch **Use Twister** off first. |
| A mapped control is gray and you cannot move it | The map is in Remote. Switch it to Mod, or remove the map. |
| A knob in Mod cannot reach the top or the bottom of a control | Mod adds to the value the control has in Live. Move the control itself, or raise the depth in the percent box. |
| The Map button does nothing when you click a control | Spin's own controls cannot be mapped. Some controls in Live are not parameters and cannot be mapped by any device. |

## Different from Spin in Rack

- A knob in Rack has a CV jack. A knob in Live has a **Map** button, because Live has no cables.
- Rack uses one module for each bank. Live uses one device with all four banks.
- The voltage ranges of Rack become **Unipolar / Bipolar** and the range boxes of each map.
- Names in Live can be 12 characters long, with small letters. Rack has 8 capitals.
- The top two side buttons (fine, default), **Follow**, your own default for a knob and the mouse push exist only in Live for now.
- The settings live in the panels beside the face, where Rack has them in the right-click menu.

## For developers

The device is generated; there is no patch to edit by hand.

| File | What it is |
| --- | --- |
| `src/spin_core.js` | The Twister messages, the ring patterns, the record of what the hardware shows. A port of `SpinCore.hpp` from the Rack plugin. |
| `src/spin_model.js` | Banks, turn and push logic, settings, the lists that are saved. |
| `src/spin_logic.js` | The decisions of the device that need no Live to make: ranges that keep a value, who may take the Twister, when a value is written, what Follow does, the plan for **Map a device**. |
| `src/spin_device.js` | The panel, the connection to Live and to the Twister, the maps. |
| `build.py` | Writes `Spin.amxd` and installs it in Live's User Library. It reads the layout numbers from `spin_device.js`, so the panel has one source for them. |
| `tests/` | Tests for the core, the model and the logic. They run in Node. |
| `tools/` | Helpers for testing the device in a running Live. |

```sh
node tests/test_spin_core.js       # compares the core with the C++ original
node tests/test_spin_model.js
node tests/test_spin_logic.js
python3 -B build.py --release      # one file: build/release/Spin.amxd
python3 -B build.py                # test build, with test commands and a log
```

The release build holds its script inside the device. The test build keeps the four scripts as files beside the device, listens for test commands on UDP port 7405 and writes `log.txt`; do not give that one to anybody.

## License

Spin for Live is released under the [MIT License](LICENSE).
