// Core of Spin for Live: the messages of the DJ TechTools MIDI Fighter Twister in "native mode", the LED
// ring patterns, the ranges, and the record of what the hardware shows. No Max or Live code is necessary,
// so this file also runs in Node (see tests/test_spin_core.js).
//
// The names here have US spelling: `color` is `colour` in the C++ file.
// This file is a port of src/SpinCore.hpp of the Entangled Particles plugin for VCV Rack. The sections
// have the same order and the same names, so the two files are easy to compare. tests/golden.json holds
// the results of the C++ file, and the tests compare this file with them.
//
// Native mode is a mode of the Twister firmware. In native mode the computer controls all LEDs, and the
// knobs send steps (left or right), not values. The Twister keeps no native mode setting after a disconnect.
// Source of the message formats: doc/NativeMode.md in the firmware source (branch "setup-mode") at
// https://github.com/DJ-TechTools/Midi_Fighter_Twister_Open_Source
//
// Use in Max:   const spin = require("spin_core.js");
// Use in Node:  const spin = require("../src/spin_core.js");

"use strict";

const KNOBS = 16;        // 4 x 4, row by row, knob 0 is top left
const BANKS = 4;         // one Spin device for each bank
const SIDE_BUTTONS = 6;  // 0 to 2: left side, top to bottom. 3 to 5: right side.
const RING_LEDS = 11;

// Ring styles. The numbers are the numbers of the firmware.
const DOT = 0;
const BAR = 1;
const BLENDED_BAR = 2;
const SPREAD_BAR = 3;
const STYLE_COUNT = 4;
const STYLE_NAMES = ["Dot", "Bar", "Blended bar", "Spread bar"];

// What a push on a knob does.
const PUSH_GATE = 0;    // gate output is high while you push
const PUSH_TOGGLE = 1;  // each push changes the gate output between low and high
const PUSH_RESET = 2;   // a push sets the knob to its default
const PUSH_FINE = 3;    // turn while you push: small steps
const ACTION_COUNT = 4;
const ACTION_NAMES = [
	"Gate (high while pushed)",
	"Toggle (each push: on or off)",
	"Reset the knob to its default",
	"Fine (turn while pushed)",
];
const FINE_FACTOR = 0.125;

// Voltage ranges. A bipolar range gives the knob a center detent on the ring.
const RANGES = [
	{name: "0 V to 10 V", low: 0, high: 10, bipolar: false},
	{name: "0 V to 5 V", low: 0, high: 5, bipolar: false},
	{name: "0 V to 1 V", low: 0, high: 1, bipolar: false},
	{name: "-5 V to +5 V", low: -5, high: 5, bipolar: true},
	{name: "-10 V to +10 V", low: -10, high: 10, bipolar: true},
	{name: "-1 V to +1 V", low: -1, high: 1, bipolar: true},
];
const RANGE_COUNT = RANGES.length;

function clampInt(value, low, high) {
	return value < low ? low : (value > high ? high : value);
}
function clampFloat(value, low, high) {
	return value < low ? low : (value > high ? high : value);
}

// Knob position (0 to 1) to volts.
function toVolts(position, range) {
	const r = RANGES[clampInt(range, 0, RANGE_COUNT - 1)];
	return r.low + (r.high - r.low) * clampFloat(position, 0, 1);
}
function fromVolts(volts, range) {
	const r = RANGES[clampInt(range, 0, RANGE_COUNT - 1)];
	return clampFloat((volts - r.low) / (r.high - r.low), 0, 1);
}
// The position that a reset gives: the center for a bipolar range, fully left for the others.
function defaultPosition(range) {
	return RANGES[clampInt(range, 0, RANGE_COUNT - 1)].bipolar ? 0.5 : 0;
}

// Knob position (0 to 1) to the ring position that the Twister uses (0 to 127). 0.5 gives 64, the detent.
function ringPosition(position) {
	return clampInt(Math.floor(clampFloat(position, 0, 1) * 127 + 0.5), 0, 127);
}

// Number of knob steps for the full travel, for each resolution setting.
const RESOLUTION_STEPS = [127, 254, 508, 1016];
const RESOLUTION_COUNT = RESOLUTION_STEPS.length;
const RESOLUTION_NAMES = [
	"Coarse (127 steps)",
	"Normal (254 steps)",
	"Fine (508 steps)",
	"Very fine (1016 steps)",
];

// Smoothing time of the CV outputs (seconds), for each setting.
const SMOOTHING_TIMES = [0, 0.005, 0.02, 0.1];
const SMOOTHING_COUNT = SMOOTHING_TIMES.length;
const SMOOTHING_NAMES = ["Off", "5 ms", "20 ms", "100 ms"];

// Color of the bar below a knob: {r, g, b}. Each part is 0 to 127, as the Twister uses.
function rgb(r, g, b) {
	return {r: r, g: g, b: b};
}
function sameColor(a, b) {
	return a.r === b.r && a.g === b.g && a.b === b.b;
}
const COLOR_OFF = Object.freeze(rgb(0, 0, 0));
const COLOR_WHITE = Object.freeze(rgb(127, 127, 127));
// Default color of the knobs of each bank, so you can see on the Twister which bank is in use.
const BANK_COLORS = [
	Object.freeze(rgb(0, 40, 127)),   // blue
	Object.freeze(rgb(0, 127, 30)),   // green
	Object.freeze(rgb(127, 50, 0)),   // orange
	Object.freeze(rgb(127, 0, 90)),   // magenta
];

// Hue (0 to 1), saturation and brightness (0 to 1) to a color.
function fromHsv(hue, saturation, value) {
	hue = hue - Math.floor(hue);
	const h = hue * 6;
	const sector = Math.trunc(h);
	const f = h - sector;
	const p = value * (1 - saturation);
	const q = value * (1 - saturation * f);
	const t = value * (1 - saturation * (1 - f));
	let r, g, b;
	switch (sector % 6) {
		case 0: r = value; g = t; b = p; break;
		case 1: r = q; g = value; b = p; break;
		case 2: r = p; g = value; b = t; break;
		case 3: r = p; g = q; b = value; break;
		case 4: r = t; g = p; b = value; break;
		default: r = value; g = p; b = q; break;
	}
	return rgb(
		clampInt(Math.trunc(r * 127 + 0.5), 0, 127),
		clampInt(Math.trunc(g * 127 + 0.5), 0, 127),
		clampInt(Math.trunc(b * 127 + 0.5), 0, 127));
}

// Colors of the plate behind the knobs (the "face" of the Twister on the panel). Each part is 0 to 255.
// This is only the look of the panel. It changes nothing on the hardware.
const FACES = [
	{name: "Black", r: 24, g: 24, b: 26},
	{name: "Graphite", r: 62, g: 62, b: 68},
	{name: "Silver", r: 172, g: 174, b: 180},
	{name: "White", r: 236, g: 236, b: 232},
	{name: "Sand", r: 206, g: 190, b: 152},
	{name: "Navy", r: 18, g: 30, b: 68},
	{name: "Teal", r: 10, g: 62, b: 66},
	{name: "Forest", r: 18, g: 56, b: 34},
	{name: "Burgundy", r: 78, g: 18, b: 32},
	{name: "Plum", r: 54, g: 24, b: 72},
	{name: "Rust", r: 122, g: 54, b: 20},
];
const FACE_COUNT = FACES.length;
// This face number shows an image file on the plate.
const FACE_IMAGE = FACE_COUNT;
// On a light face, the LEDs that are off and the text are dark.
function faceIsLight(face) {
	const f = FACES[clampInt(face, 0, FACE_COUNT - 1)];
	return 0.299 * f.r + 0.587 * f.g + 0.114 * f.b > 140;
}
// Brightness of the image on the plate. A dim image keeps the LEDs easy to read.
const IMAGE_LEVELS = [1, 0.75, 0.5, 0.3];
const IMAGE_LEVEL_COUNT = IMAGE_LEVELS.length;
const IMAGE_LEVEL_NAMES = ["100 %", "75 %", "50 %", "30 %"];

const NAME_LENGTH = 8;

// Settings of one knob. They are saved with the device.
class KnobSettings {
	constructor() {
		this.color = rgb(BANK_COLORS[0].r, BANK_COLORS[0].g, BANK_COLORS[0].b);
		this.pushColor = rgb(COLOR_WHITE.r, COLOR_WHITE.g, COLOR_WHITE.b);  // while pushed (or while a toggle is on)
		this.style = BAR;
		this.range = 0;
		this.action = PUSH_GATE;
		this.name = "";
	}
	setName(text) {
		this.name = (text === null || text === undefined ? "" : String(text)).slice(0, NAME_LENGTH);
	}
}

// ---------------------------------------------------------------------------
// LED ring
// ---------------------------------------------------------------------------

// The numbers of the firmware are 32-bit floats. The same values are used here, so the results agree.
const F_12_7 = Math.fround(12.7);
const F_15_9 = Math.fround(15.9);
const F_11_65 = Math.fround(11.65);

// The ring that the Twister shows for a position (0 to 127). This is the same calculation as
// build_indicator_pattern() in the firmware (src/display_driver.c), so the panel and the hardware agree.
// In the firmware each LED is one bit of a 16-bit mask: bit 15 is LED 0, bit 5 is LED 10.
// Pattern B is fully on. Pattern A is the "blend": an LED that is partly on.
//
// The result is {led, detentRed, detentBlue}. `led` has the brightness of each LED (0 to 1). LED 0 is
// fully left, LED 5 is at the top, LED 10 is fully right. The detent LED is at the top. It has a red part
// and a blue part.
function ringPattern(position, style, detent, detentColor) {
	const ring = {led: new Array(RING_LEDS).fill(0), detentRed: 0, detentBlue: 0};
	position = clampInt(position, 0, 127);

	let maskA = 0, maskB = 0;
	let levelA = 0, levelB = 0;
	const blended = style === BLENDED_BAR || style === SPREAD_BAR;
	const bar = style === BAR || style === BLENDED_BAR;

	if (style === SPREAD_BAR) {
		// Opens from the top to the two sides. It ignores the detent.
		if (position > 0) {
			let mask = 0x0400;
			const spreadPosition = (position - 1) * 5 / 126;
			const spread = Math.trunc(spreadPosition);
			const blend = Math.trunc((spreadPosition - spread) * 127);
			for (let i = 0; i < spread; ++i)
				mask |= (mask >>> 1) | (mask << 1);
			if (blend > 0 && spread < 5) {
				const edge = (mask | (mask >>> 1) | (mask << 1)) & ~mask;
				maskA = mask | edge;
				levelA = blend;
				maskB = mask;
				levelB = 127 - blend;
			}
			else {
				maskB = mask;
				levelB = 127;
			}
		}
	}
	else {
		let mask = 0;
		let dots = 0;
		let remainder = 0;
		let fraction = 0;
		if (detent) {
			if (position === 63 || position === 64) {
				// In the detent: only the detent LED is on.
				detentColor = clampInt(detentColor, 0, 127);
				ring.detentBlue = detentColor / 127;
				ring.detentRed = (127 - detentColor) / 127;
				return ring;
			}
			mask = 0x0400;
			if (blended) {
				dots = Math.trunc((position - 63) / F_12_7);
				remainder = (position - 63) % F_12_7;
				fraction = Math.trunc(Math.abs(remainder * 10));
			}
			else {
				const center = position > 63 ? 63 : 64;
				dots = Math.trunc((position - center) / F_15_9);
				remainder = (position - center) % F_15_9;
				if (remainder < 0)
					dots -= 1;
				else
					dots += 1;
			}
		}
		else {
			if (blended) {
				dots = Math.trunc(position / 11.5);
				remainder = position % 11.5;
				fraction = Math.trunc(remainder * 11);
				mask = 0x10000;
			}
			else {
				dots = Math.trunc(position / F_11_65);
				mask = 0x8000;
			}
			if (position === 0)
				mask = 0;
		}
		if (bar) {
			for (let count = dots; count > 0; --count)
				mask |= mask >>> 1;
			for (let count = dots; count < 0; ++count)
				mask |= mask << 1;
		}
		else {
			if (dots >= 0)
				mask = mask >>> dots;
			else
				mask = mask << (-dots);
		}
		maskB = mask;
		levelB = 127;
		if (blended && remainder > 0) {
			maskA = mask | (mask >>> 1);
			levelA = fraction;
		}
		else if (blended && remainder < 0) {
			maskA = mask | (mask << 1);
			levelA = fraction;
		}
	}

	// The firmware shows a level as the number of display frames (of 96) in which the LED is on.
	const onA = clampInt(levelA, 0, 96) / 96;
	const onB = clampInt(levelB, 0, 96) / 96;
	for (let i = 0; i < RING_LEDS; ++i) {
		const bit = 1 << (15 - i);
		let level = 0;
		if (maskA & bit)
			level = onA;
		if ((maskB & bit) && onB > level)
			level = onB;
		ring.led[i] = level;
	}
	return ring;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

// Native mode uses one MIDI channel, the "system channel" of the Twister. The default is channel 4 (3 on the wire).
const DEFAULT_CHANNEL = 3;
// Controller numbers in native mode. The knob number (0 to 15) or button number (0 to 5) is added.
const CC_TURN = 64;  // from the Twister: 64 + steps. To the Twister: ring position (0 to 127).
const CC_PUSH = 80;  // from the Twister: 127 = pushed, 0 = released
const CC_SIDE = 96;  // from the Twister: 127 = pushed, 0 = released
// Side buttons with a function in Spin.
const SIDE_PREVIOUS_BANK = 1;  // left side, middle
const SIDE_NEXT_BANK = 4;      // right side, middle
const SIDE_BOTTOM_LEFT = 2;    // the two bottom buttons together set native mode on or off
const SIDE_BOTTOM_RIGHT = 5;

// A message is an array of bytes.

// F0, manufacturer 00 01 79 (DJ TechTools), 06 = native mode command, content, F7.
function sysex(...content) {
	return [0xf0, 0x00, 0x01, 0x79, 0x06, ...content, 0xf7];
}

// Native mode on or off.
function nativeModeMessage(on) {
	return sysex(0x00, on ? 1 : 0);
}
// Ring style and detent of one knob. detentColor: 0 = red, 127 = blue.
function ringConfigMessage(knob, style, detent, detentColor) {
	return sysex(0x01, 0x00, clampInt(knob, 0, KNOBS - 1), clampInt(style, 0, STYLE_COUNT - 1),
		detent ? 1 : 0, clampInt(detentColor, 0, 127));
}
// Color of the bar below one knob.
function colorMessage(knob, color) {
	return sysex(0x01, 0x01, clampInt(knob, 0, KNOBS - 1), color.r & 0x7f, color.g & 0x7f, color.b & 0x7f);
}
// How one knob sends its steps. speed = true: a fast turn sends larger steps (to maxStep, 1 to 17; 0 = 17).
function inputModeMessage(knob, speed, maxStep) {
	return sysex(0x01, 0x02, clampInt(knob, 0, KNOBS - 1), speed ? 1 : 0, 0, clampInt(maxStep, 0, 17));
}
// Ring position of one knob (0 to 127).
function ringPositionMessage(channel, knob, position) {
	return [0xb0 | (channel & 0x0f), CC_TURN + clampInt(knob, 0, KNOBS - 1), clampInt(position, 0, 127)];
}
// Standard MIDI question "who are you". The Twister answers with its firmware date.
function identityRequestMessage() {
	return [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7];
}

// Firmware date (year * 10000 + month * 100 + day) from the answer to the identity request, or 0.
// Example of an answer: F0 7E 7F 06 02 00 01 79 05 00 01 00 20 26 11 20 F7 gives 20261120.
function identityDate(bytes) {
	const size = bytes.length;
	if (size < 17 || bytes[0] !== 0xf0 || bytes[1] !== 0x7e || bytes[3] !== 0x06 || bytes[4] !== 0x02)
		return 0;
	if (bytes[5] !== 0x00 || bytes[6] !== 0x01 || bytes[7] !== 0x79)
		return 0;
	// The last four data bytes are the date, two decimal digits in each byte (for example 0x26 is "26").
	let value = 0;
	for (let i = size - 5; i < size - 1; ++i) {
		const high = bytes[i] >> 4, low = bytes[i] & 0x0f;
		if (high > 9 || low > 9)
			return 0;
		value = value * 100 + high * 10 + low;
	}
	return value;
}
// The device shows a warning for firmware older than this date. The date is an estimate: the firmware
// source got native mode on the system channel in September 2026. Tested: firmware 2026-11-20 (Rack)
// and 2026-12-17 (Live).
const MINIMUM_FIRMWARE_DATE = 20260917;

// What a message from the Twister means.
const EVENT_NONE = 0;
const EVENT_TURN = 1;  // value = steps: above 0 is to the right
const EVENT_PUSH = 2;  // value = 1 pushed, 0 released
const EVENT_SIDE = 3;  // value = 1 pushed, 0 released

// The result is {type, index, value, channel}.
function decode(bytes) {
	const e = {type: EVENT_NONE, index: 0, value: 0, channel: 0};
	if (bytes.length !== 3 || (bytes[0] & 0xf0) !== 0xb0)
		return e;
	e.channel = bytes[0] & 0x0f;
	const number = bytes[1] & 0x7f;
	const value = bytes[2] & 0x7f;
	if (number >= CC_TURN && number < CC_TURN + KNOBS) {
		e.type = EVENT_TURN;
		e.index = number - CC_TURN;
		e.value = value - 64;
	}
	else if (number >= CC_PUSH && number < CC_PUSH + KNOBS) {
		e.type = EVENT_PUSH;
		e.index = number - CC_PUSH;
		e.value = value >= 64 ? 1 : 0;
	}
	else if (number >= CC_SIDE && number < CC_SIDE + SIDE_BUTTONS) {
		e.type = EVENT_SIDE;
		e.index = number - CC_SIDE;
		e.value = value >= 64 ? 1 : 0;
	}
	return e;
}

// ---------------------------------------------------------------------------
// Banks
// ---------------------------------------------------------------------------

// The next bank that has a device, in the given direction (+1 or -1). It goes around at the ends.
// If no other bank has a device, the result is `current`. `present` is an array of 4 booleans.
function nextBank(present, current, direction) {
	for (let step = 1; step <= BANKS; ++step) {
		const bank = ((current + direction * step) % BANKS + BANKS) % BANKS;
		if (present[bank])
			return bank;
	}
	return current;
}
// The first bank with no device, or -1.
function freeBank(present, wanted) {
	if (wanted >= 0 && wanted < BANKS && !present[wanted])
		return wanted;
	for (let bank = 0; bank < BANKS; ++bank)
		if (!present[bank])
			return bank;
	return -1;
}

// ---------------------------------------------------------------------------
// What the hardware shows
// ---------------------------------------------------------------------------

// All that the Twister shows and does for one knob ("Show"):
//   {style, detent, detentColor, color: {r, g, b}, speed, maxStep, position}
// detent and speed are 0 or 1 (true and false are also accepted). position is 0 to 127.

const UNKNOWN = 0xff;

// Record of the last values sent to the Twister. sync() sends only what is different.
class Cache {
	constructor() {
		this.sent = new Array(KNOBS);
		this.forgetAll();
	}
	forget(knob) {
		this.sent[knob] = {
			style: UNKNOWN, detent: UNKNOWN, detentColor: UNKNOWN, color: rgb(UNKNOWN, UNKNOWN, UNKNOWN),
			speed: UNKNOWN, maxStep: UNKNOWN, position: UNKNOWN,
		};
	}
	forgetAll() {
		for (let i = 0; i < KNOBS; ++i)
			this.forget(i);
	}
	// Sends the messages that make knob `knob` of the Twister agree with `want`.
	// `send` is called with each message. `budget` is an object {left: number}: the number of messages
	// that this call can send. `budget.left` is decreased. If the budget is used up, the remaining
	// differences stay for the next call. Returns true if the knob agrees after this call.
	sync(knob, want, channel, send, budget) {
		const have = this.sent[knob];
		const detent = want.detent ? 1 : 0;
		const speed = want.speed ? 1 : 0;
		if (have.style !== want.style || have.detent !== detent || have.detentColor !== want.detentColor) {
			if (budget.left <= 0)
				return false;
			send(ringConfigMessage(knob, want.style, detent !== 0, want.detentColor));
			--budget.left;
			have.style = want.style;
			have.detent = detent;
			have.detentColor = want.detentColor;
		}
		if (!sameColor(have.color, want.color)) {
			if (budget.left <= 0)
				return false;
			send(colorMessage(knob, want.color));
			--budget.left;
			have.color = rgb(want.color.r, want.color.g, want.color.b);
		}
		if (have.speed !== speed || have.maxStep !== want.maxStep) {
			if (budget.left <= 0)
				return false;
			send(inputModeMessage(knob, speed !== 0, want.maxStep));
			--budget.left;
			have.speed = speed;
			have.maxStep = want.maxStep;
		}
		if (have.position !== want.position) {
			if (budget.left <= 0)
				return false;
			send(ringPositionMessage(channel, knob, want.position));
			--budget.left;
			have.position = want.position;
		}
		return true;
	}
}

module.exports = {
	KNOBS, BANKS, SIDE_BUTTONS, RING_LEDS,
	DOT, BAR, BLENDED_BAR, SPREAD_BAR, STYLE_COUNT, STYLE_NAMES,
	PUSH_GATE, PUSH_TOGGLE, PUSH_RESET, PUSH_FINE, ACTION_COUNT, ACTION_NAMES, FINE_FACTOR,
	RANGES, RANGE_COUNT, clampInt, clampFloat, toVolts, fromVolts, defaultPosition, ringPosition,
	RESOLUTION_STEPS, RESOLUTION_COUNT, RESOLUTION_NAMES,
	SMOOTHING_TIMES, SMOOTHING_COUNT, SMOOTHING_NAMES,
	rgb, sameColor, COLOR_OFF, COLOR_WHITE, BANK_COLORS, fromHsv,
	FACES, FACE_COUNT, FACE_IMAGE, faceIsLight, IMAGE_LEVELS, IMAGE_LEVEL_COUNT, IMAGE_LEVEL_NAMES,
	NAME_LENGTH, KnobSettings,
	ringPattern,
	DEFAULT_CHANNEL, CC_TURN, CC_PUSH, CC_SIDE,
	SIDE_PREVIOUS_BANK, SIDE_NEXT_BANK, SIDE_BOTTOM_LEFT, SIDE_BOTTOM_RIGHT,
	sysex, nativeModeMessage, ringConfigMessage, colorMessage, inputModeMessage, ringPositionMessage,
	identityRequestMessage, identityDate, MINIMUM_FIRMWARE_DATE,
	EVENT_NONE, EVENT_TURN, EVENT_PUSH, EVENT_SIDE, decode,
	nextBank, freeBank,
	UNKNOWN, Cache,
};
