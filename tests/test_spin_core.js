// Tests of the Spin core for Live (src/spin_core.js).
// Run with: node tests/test_spin_core.js
//
// Part 1 has the same checks as tests/test_spin_core.cpp of the Entangled Particles plugin.
// The message bytes and the ring patterns in that file were checked on a Twister (firmware 2026-11-20).
// Part 2 compares the JavaScript core with the results of the C++ core (tests/golden.json, made by
// tests/dump_core.cpp).

"use strict";

const fs = require("fs");
const path = require("path");
const spin = require("../src/spin_core.js");

let failures = 0;
let checks = 0;
function check(condition, text) {
	checks++;
	if (!condition) {
		failures++;
		if (failures <= 40) {
			// The line of the test that called check().
			const line = (new Error().stack.split("\n")[2] || "").trim();
			console.log("FAIL: " + (text || "") + " " + line);
		}
	}
}

function closeTo(a, b, epsilon) {
	return Math.abs(a - b) <= (epsilon === undefined ? 1e-4 : epsilon);
}
function sameBytes(message, want) {
	if (!Array.isArray(message) || message.length !== want.length)
		return false;
	for (let i = 0; i < want.length; ++i)
		if (message[i] !== want[i])
			return false;
	return true;
}
// Number of LEDs that are on (more than half), and the first and last of them.
function lit(ring) {
	const l = {count: 0, first: -1, last: -1};
	for (let i = 0; i < spin.RING_LEDS; ++i) {
		if (ring.led[i] > 0.5) {
			if (l.first < 0)
				l.first = i;
			l.last = i;
			l.count++;
		}
	}
	return l;
}

// ---------------------------------------------------------------------------
// Part 1: the checks of the C++ test
// ---------------------------------------------------------------------------

function testMessages() {
	console.log("messages");
	check(sameBytes(spin.nativeModeMessage(true), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x00, 0x01, 0xf7]));
	check(sameBytes(spin.nativeModeMessage(false), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x00, 0x00, 0xf7]));
	// Knob 4: bar, with detent, blue detent LED.
	check(sameBytes(spin.ringConfigMessage(3, spin.BAR, true, 127), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x00, 0x03, 0x01, 0x01, 0x7f, 0xf7]));
	// Knob 1: dot, no detent.
	check(sameBytes(spin.ringConfigMessage(0, spin.DOT, false, 0), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf7]));
	const red = spin.rgb(127, 0, 0);
	check(sameBytes(spin.colourMessage(0, red), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x01, 0x00, 0x7f, 0x00, 0x00, 0xf7]));
	const green = spin.rgb(0, 127, 0);
	check(sameBytes(spin.colourMessage(3, green), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x01, 0x03, 0x00, 0x7f, 0x00, 0xf7]));
	// From the firmware document: "Make top left knob velocity sensitive, capped at 3 steps".
	check(sameBytes(spin.inputModeMessage(0, true, 3), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x02, 0x00, 0x01, 0x00, 0x03, 0xf7]));
	check(sameBytes(spin.inputModeMessage(0, false, 0), [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x02, 0x00, 0x00, 0x00, 0x00, 0xf7]));
	// Ring position on channel 4.
	check(sameBytes(spin.ringPositionMessage(3, 3, 127), [0xb3, 0x43, 0x7f]));
	check(sameBytes(spin.ringPositionMessage(3, 0, 0), [0xb3, 0x40, 0x00]));
	check(sameBytes(spin.identityRequestMessage(), [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]));
	// Values out of range do not make a bad message.
	check(spin.ringPositionMessage(3, 99, 300)[1] === 0x4f);
	check(spin.ringPositionMessage(3, 99, 300)[2] === 0x7f);
}

function testDecode() {
	console.log("decode");
	// These are messages that a real Twister sent.
	let e = spin.decode([0xb3, 0x40, 0x41]);
	check(e.type === spin.EVENT_TURN && e.index === 0 && e.value === 1 && e.channel === 3);
	e = spin.decode([0xb3, 0x40, 0x3e]);
	check(e.type === spin.EVENT_TURN && e.index === 0 && e.value === -2);
	e = spin.decode([0xb3, 0x5f, 0x7f]);
	check(e.type === spin.EVENT_PUSH && e.index === 15 && e.value === 1);
	e = spin.decode([0xb3, 0x5c, 0x00]);
	check(e.type === spin.EVENT_PUSH && e.index === 12 && e.value === 0);
	e = spin.decode([0xb3, 0x62, 0x7f]);
	check(e.type === spin.EVENT_SIDE && e.index === 2 && e.value === 1);
	// Not native mode messages.
	check(spin.decode([0xb0, 0x05, 0x40]).type === spin.EVENT_NONE);
	check(spin.decode([0xb3, 0x66, 0x7f]).type === spin.EVENT_NONE);
	check(spin.decode([0x93, 0x40, 0x7f]).type === spin.EVENT_NONE);

	const identity = [0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x11, 0x20, 0xf7];
	check(spin.identityDate(identity) === 20261120);
	check(spin.identityDate(identity) >= spin.MINIMUM_FIRMWARE_DATE);
	check(spin.identityDate(identity.slice(0, 10)) === 0);
	const other = identity.slice();
	other[7] = 0x10;  // a different manufacturer
	check(spin.identityDate(other) === 0);
}

function testRings() {
	console.log("rings");
	// The five patterns of the hardware test. The Twister showed each of them as written here.
	// Dot at 127: one LED, fully right.
	let l = lit(spin.ringPattern(127, spin.DOT, false, 0));
	check(l.count === 1 && l.first === 10);
	// Bar at 127: all LEDs.
	l = lit(spin.ringPattern(127, spin.BAR, false, 0));
	check(l.count === 11 && l.first === 0 && l.last === 10);
	// Blended bar at 64: the left half.
	let ring = spin.ringPattern(64, spin.BLENDED_BAR, false, 0);
	l = lit(ring);
	check(l.first === 0 && l.last === 5 && l.count === 6);
	check(ring.led[5] > 0.5 && ring.led[5] < 1);  // the last LED is partly on
	check(ring.led[6] === 0);
	// Bar with detent at 127: from the top to fully right.
	l = lit(spin.ringPattern(127, spin.BAR, true, 127));
	check(l.count === 6 && l.first === 5 && l.last === 10);
	// Bar with detent at 0: from fully left to the top.
	l = lit(spin.ringPattern(0, spin.BAR, true, 127));
	check(l.count === 6 && l.first === 0 && l.last === 5);

	// In the detent, only the detent LED is on.
	ring = spin.ringPattern(64, spin.BAR, true, 127);
	check(lit(ring).count === 0);
	check(closeTo(ring.detentBlue, 1) && closeTo(ring.detentRed, 0));
	ring = spin.ringPattern(63, spin.DOT, true, 0);
	check(lit(ring).count === 0);
	check(closeTo(ring.detentRed, 1) && closeTo(ring.detentBlue, 0));
	// Out of the detent, the detent LED is off.
	ring = spin.ringPattern(80, spin.BAR, true, 127);
	check(ring.detentBlue === 0 && ring.detentRed === 0);

	// No detent, position 0: all LEDs are off.
	for (let style = 0; style < spin.STYLE_COUNT; ++style)
		check(lit(spin.ringPattern(0, style, false, 0)).count === 0);
	// Dot: one LED, and it moves to the right when the position increases.
	let previous = -1;
	for (let position = 1; position <= 127; ++position) {
		l = lit(spin.ringPattern(position, spin.DOT, false, 0));
		check(l.count === 1);
		check(l.first >= previous);
		previous = l.first;
	}
	check(previous === 10);
	// Bar: always from LED 0, and it gets longer.
	previous = 0;
	for (let position = 1; position <= 127; ++position) {
		l = lit(spin.ringPattern(position, spin.BAR, false, 0));
		check(l.first === 0 && l.count === l.last + 1);
		check(l.count >= previous);
		previous = l.count;
	}
	// Dot with detent: one LED, left of the top below the centre, right of the top above it.
	l = lit(spin.ringPattern(20, spin.DOT, true, 0));
	check(l.count === 1 && l.first < 5);
	l = lit(spin.ringPattern(110, spin.DOT, true, 0));
	check(l.count === 1 && l.first > 5);
	// Blended bar with detent: from the top to the two ends.
	l = lit(spin.ringPattern(127, spin.BLENDED_BAR, true, 0));
	check(l.first === 5 && l.last === 10);
	l = lit(spin.ringPattern(0, spin.BLENDED_BAR, true, 0));
	check(l.first === 0 && l.last === 5);
	// Spread bar: symmetrical about the top. At 127 all LEDs are on.
	for (let position = 1; position <= 127; ++position) {
		ring = spin.ringPattern(position, spin.SPREAD_BAR, false, 0);
		for (let i = 0; i < 5; ++i)
			check(closeTo(ring.led[i], ring.led[10 - i]));
		check(ring.led[5] > 0);
	}
	check(lit(spin.ringPattern(127, spin.SPREAD_BAR, false, 0)).count === 11);
	check(lit(spin.ringPattern(1, spin.SPREAD_BAR, false, 0)).count === 1);
	// All levels are 0 to 1, for all positions and styles.
	for (let style = 0; style < spin.STYLE_COUNT; ++style)
		for (let detent = 0; detent < 2; ++detent)
			for (let position = -5; position <= 140; ++position) {
				ring = spin.ringPattern(position, style, detent !== 0, 64);
				for (let i = 0; i < spin.RING_LEDS; ++i)
					check(ring.led[i] >= 0 && ring.led[i] <= 1);
			}
}

function testRanges() {
	console.log("ranges");
	check(closeTo(spin.toVolts(0, 0), 0) && closeTo(spin.toVolts(1, 0), 10));
	check(closeTo(spin.toVolts(0.5, 3), 0) && closeTo(spin.toVolts(0, 3), -5) && closeTo(spin.toVolts(1, 3), 5));
	check(closeTo(spin.toVolts(2, 1), 5));  // clamped
	for (let range = 0; range < spin.RANGE_COUNT; ++range) {
		check(closeTo(spin.fromVolts(spin.toVolts(0.3, range), range), 0.3));
		check(spin.defaultPosition(range) === (spin.RANGES[range].bipolar ? 0.5 : 0));
		// The default gives 0 V on each range.
		check(closeTo(spin.toVolts(spin.defaultPosition(range), range), 0));
	}
	check(spin.ringPosition(0) === 0 && spin.ringPosition(1) === 127);
	check(spin.ringPosition(0.5) === 64);  // the detent position
	check(spin.ringPosition(-1) === 0 && spin.ringPosition(3) === 127);

	let c = spin.fromHsv(0, 1, 1);
	check(c.r === 127 && c.g === 0 && c.b === 0);
	c = spin.fromHsv(1 / 3, 1, 1);
	check(c.r === 0 && c.g === 127 && c.b === 0);
	c = spin.fromHsv(0.2, 0, 1);
	check(c.r === 127 && c.g === 127 && c.b === 127);

	const settings = new spin.KnobSettings();
	settings.setName("A VERY LONG NAME");
	check(settings.name.length === spin.NAME_LENGTH);
	settings.setName(null);
	check(settings.name === "");
}

function testBanks() {
	console.log("banks");
	const present = [true, false, true, false];
	check(spin.nextBank(present, 0, 1) === 2);
	check(spin.nextBank(present, 2, 1) === 0);
	check(spin.nextBank(present, 0, -1) === 2);
	const one = [false, true, false, false];
	check(spin.nextBank(one, 1, 1) === 1);
	check(spin.nextBank(one, 1, -1) === 1);
	const none = [false, false, false, false];
	check(spin.nextBank(none, 3, 1) === 3);
	check(spin.freeBank(present, 1) === 1);
	check(spin.freeBank(present, 0) === 1);
	check(spin.freeBank(present, -1) === 1);
	const all = [true, true, true, true];
	check(spin.freeBank(all, 2) === -1);
}

function testCache() {
	console.log("cache");
	let sent = [];
	const send = (m) => { sent.push(m); };
	const cache = new spin.Cache();
	const want = {
		style: spin.BAR, detent: 0, detentColour: 127, colour: spin.BANK_COLOURS[0], speed: 1, maxStep: 0, position: 100,
	};

	// The first time: ring configuration, colour, input mode, position.
	const budget = {left: 10};
	check(cache.sync(2, want, 3, send, budget));
	check(sent.length === 4 && budget.left === 6);
	check(sameBytes(sent[0], [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x00, 0x02, 0x01, 0x00, 0x7f, 0xf7]));
	check(sameBytes(sent[3], [0xb3, 0x42, 100]));
	// No change: no message.
	sent = [];
	check(cache.sync(2, want, 3, send, budget));
	check(sent.length === 0);
	// Only the position changes: one message.
	want.position = 101;
	check(cache.sync(2, want, 3, send, budget));
	check(sent.length === 1 && sameBytes(sent[0], [0xb3, 0x42, 101]));
	// Only the colour changes.
	sent = [];
	want.colour = spin.COLOUR_WHITE;
	check(cache.sync(2, want, 3, send, budget));
	check(sent.length === 1 && sent[0][6] === 0x01);
	// A budget that is too small: the remaining messages go in the next call.
	sent = [];
	cache.forget(2);
	budget.left = 2;
	check(!cache.sync(2, want, 3, send, budget));
	check(sent.length === 2 && budget.left === 0);
	budget.left = 10;
	check(cache.sync(2, want, 3, send, budget));
	check(sent.length === 4);
	// A different knob has its own record.
	sent = [];
	check(cache.sync(7, want, 3, send, budget));
	check(sent.length === 4 && sent[0][7] === 7);
	// forgetAll() makes each knob send all again.
	sent = [];
	cache.forgetAll();
	budget.left = 100;
	for (let i = 0; i < spin.KNOBS; ++i)
		check(cache.sync(i, want, 3, send, budget));
	check(sent.length === 4 * spin.KNOBS);
}

// Checks that are only necessary in JavaScript.
function testJavaScript() {
	console.log("javascript");
	// true and false for detent and speed are the same as 1 and 0: no message is sent again.
	let sent = [];
	const send = (m) => { sent.push(m); };
	const cache = new spin.Cache();
	const want = {style: spin.DOT, detent: true, detentColour: 127, colour: spin.rgb(1, 2, 3), speed: true, maxStep: 0, position: 5};
	const budget = {left: 100};
	check(cache.sync(0, want, 3, send, budget) && sent.length === 4);
	sent = [];
	check(cache.sync(0, want, 3, send, budget) && sent.length === 0);
	want.detent = 1;
	want.speed = 1;
	check(cache.sync(0, want, 3, send, budget) && sent.length === 0);
	want.detent = false;
	check(cache.sync(0, want, 3, send, budget) && sent.length === 1 && sent[0][9] === 0);
	// The record has a copy of the colour. A change in the same colour object is seen.
	sent = [];
	want.colour.g = 99;
	check(cache.sync(0, want, 3, send, budget));
	check(sent.length === 1 && sameBytes(sent[0], [0xf0, 0x00, 0x01, 0x79, 0x06, 0x01, 0x01, 0x00, 1, 99, 3, 0xf7]));
	// The default colours cannot be changed by accident.
	const settings = new spin.KnobSettings();
	settings.colour.r = 55;
	check(spin.BANK_COLOURS[0].r === 0);
	check(new spin.KnobSettings().colour.r === 0);
	// Each ring is a new object.
	const a = spin.ringPattern(127, spin.BAR, false, 0);
	a.led[0] = 0.25;
	check(spin.ringPattern(127, spin.BAR, false, 0).led[0] === 1);
	// A message is an array of whole numbers from 0 to 255.
	const messages = [spin.nativeModeMessage(true), spin.ringConfigMessage(15, 3, true, 127), spin.colourMessage(15, spin.rgb(127, 127, 127)),
		spin.inputModeMessage(15, true, 17), spin.ringPositionMessage(15, 15, 127), spin.identityRequestMessage()];
	for (const m of messages)
		for (const byte of m)
			check(Number.isInteger(byte) && byte >= 0 && byte <= 255);
	// A name is not longer than 8 characters. A number is accepted.
	settings.setName(12345678901);
	check(settings.name === "12345678");
	settings.setName(undefined);
	check(settings.name === "");
}

// ---------------------------------------------------------------------------
// Part 2: the same results as the C++ core
// ---------------------------------------------------------------------------

function sameList(a, b) {
	if (a.length !== b.length)
		return false;
	for (let i = 0; i < a.length; ++i)
		if (a[i] !== b[i])
			return false;
	return true;
}

function testGolden() {
	console.log("comparison with the C++ core");
	const golden = JSON.parse(fs.readFileSync(path.join(__dirname, "golden.json"), "utf8"));
	const f = Math.fround;  // the C++ core has 32-bit numbers

	// Constants and tables.
	for (const name of Object.keys(golden.constants))
		check(spin[name] === golden.constants[name], "constant " + name);
	check(sameList(spin.STYLE_NAMES, golden.styleNames), "style names");
	check(sameList(spin.ACTION_NAMES, golden.actionNames), "action names");
	check(golden.ranges.length === spin.RANGES.length, "number of ranges");
	golden.ranges.forEach((row, i) => {
		const r = spin.RANGES[i];
		check(r.name === row[0] && r.low === row[1] && r.high === row[2] && (r.bipolar ? 1 : 0) === row[3], "range " + i);
		check(spin.defaultPosition(i) === row[4], "default of range " + i);
	});
	check(golden.resolutions.length === spin.RESOLUTION_STEPS.length, "number of resolutions");
	golden.resolutions.forEach((row, i) => {
		check(spin.RESOLUTION_NAMES[i] === row[0] && spin.RESOLUTION_STEPS[i] === row[1], "resolution " + i);
	});
	check(golden.smoothings.length === spin.SMOOTHING_TIMES.length, "number of smoothing times");
	golden.smoothings.forEach((row, i) => {
		check(spin.SMOOTHING_NAMES[i] === row[0] && closeTo(f(spin.SMOOTHING_TIMES[i]), row[1], 1e-9), "smoothing " + i);
	});
	check(golden.imageLevels.length === spin.IMAGE_LEVELS.length, "number of image levels");
	golden.imageLevels.forEach((row, i) => {
		check(spin.IMAGE_LEVEL_NAMES[i] === row[0] && closeTo(f(spin.IMAGE_LEVELS[i]), row[1], 1e-9), "image level " + i);
	});
	check(golden.faces.length === spin.FACES.length, "number of faces");
	golden.faces.forEach((row, i) => {
		const face = spin.FACES[i];
		check(face.name === row[0] && face.r === row[1] && face.g === row[2] && face.b === row[3], "face " + i);
		check((spin.faceIsLight(i) ? 1 : 0) === row[4], "light face " + i);
	});
	const colours = [spin.COLOUR_OFF, spin.COLOUR_WHITE].concat(spin.BANK_COLOURS);
	check(colours.length === golden.colours.length, "number of colours");
	golden.colours.forEach((row, i) => {
		check(sameList([colours[i].r, colours[i].g, colours[i].b], row), "colour " + i);
	});
	const k = new spin.KnobSettings();
	check(sameList([k.colour.r, k.colour.g, k.colour.b, k.pushColour.r, k.pushColour.g, k.pushColour.b, k.style, k.range, k.action],
		golden.knobDefaults), "default settings of a knob");

	// Rings: each position, style and detent setting.
	let rows = 0;
	for (const row of golden.rings) {
		const ring = spin.ringPattern(row[0], row[1], row[2] !== 0, row[3]);
		let same = closeTo(ring.detentRed, row[15], 1e-6) && closeTo(ring.detentBlue, row[16], 1e-6);
		for (let i = 0; i < spin.RING_LEDS; ++i)
			same = same && closeTo(ring.led[i], row[4 + i], 1e-6);
		check(same, "ring: position " + row[0] + ", style " + row[1] + ", detent " + row[2] + ", detent colour " + row[3]);
		rows++;
	}
	check(rows === 1848, "number of rings");

	// Volts.
	for (const row of golden.volts) {
		const position = row[1] / 8;
		check(spin.toVolts(position, row[0]) === row[2], "toVolts: range " + row[0] + ", position " + position);
		check(closeTo(spin.fromVolts(position * 24 - 12, row[0]), row[3], 1e-6), "fromVolts: range " + row[0] + ", " + (position * 24 - 12) + " V");
	}
	// Ring positions.
	check(golden.ringPositions.length === 1041, "number of ring positions");
	golden.ringPositions.forEach((want, i) => {
		check(spin.ringPosition((i - 8) / 1024) === want, "ringPosition " + (i - 8) + " / 1024");
	});
	// Colours from hue, saturation and value.
	for (const row of golden.hsv) {
		const c = spin.fromHsv(row[0] / 32, row[1] / 4, row[2] / 4);
		check(c.r === row[3] && c.g === row[4] && c.b === row[5], "fromHsv " + row[0] + " " + row[1] + " " + row[2]);
	}

	// Messages. The loops are the same as in dump_core.cpp.
	check(sameBytes(spin.nativeModeMessage(false), golden.nativeMode[0]), "native mode off");
	check(sameBytes(spin.nativeModeMessage(true), golden.nativeMode[1]), "native mode on");
	check(sameBytes(spin.identityRequestMessage(), golden.nativeMode[2]), "identity request");
	let n = 0;
	for (let knob = -1; knob <= 16; ++knob)
		for (let style = -1; style <= 4; ++style)
			for (let detent = 0; detent < 2; ++detent)
				for (const colour of [-1, 0, 64, 127, 128])
					check(sameBytes(spin.ringConfigMessage(knob, style, detent !== 0, colour), golden.ringConfig[n++]),
						"ring configuration " + knob + " " + style + " " + detent + " " + colour);
	check(n === golden.ringConfig.length, "number of ring configurations");
	n = 0;
	const parts = [0, 1, 40, 127, 128, 255];
	for (let knob = -1; knob <= 16; ++knob)
		for (const r of parts)
			for (const g of parts)
				for (const b of parts)
					check(sameBytes(spin.colourMessage(knob, spin.rgb(r, g, b)), golden.colour[n++]), "colour " + knob + " " + r + " " + g + " " + b);
	check(n === golden.colour.length, "number of colour messages");
	n = 0;
	for (let knob = -1; knob <= 16; ++knob)
		for (let speed = 0; speed < 2; ++speed)
			for (let maxStep = -1; maxStep <= 18; ++maxStep)
				check(sameBytes(spin.inputModeMessage(knob, speed !== 0, maxStep), golden.inputMode[n++]), "input mode " + knob + " " + speed + " " + maxStep);
	check(n === golden.inputMode.length, "number of input mode messages");
	n = 0;
	for (const channel of [0, 3, 15, 16, 19])
		for (let knob = -1; knob <= 16; ++knob)
			for (const position of [-1, 0, 64, 127, 128, 300])
				check(sameBytes(spin.ringPositionMessage(channel, knob, position), golden.ringPosition[n++]), "ring position " + channel + " " + knob + " " + position);
	check(n === golden.ringPosition.length, "number of ring position messages");

	// Decode.
	n = 0;
	for (const status of [0xb0, 0xb3, 0xbf, 0x93, 0xc3, 0xa3])
		for (let number = 0; number < 128; ++number)
			for (const value of [0, 1, 47, 63, 64, 65, 81, 127]) {
				const e = spin.decode([status, number, value]);
				check(sameList([e.type, e.index, e.value, e.channel], golden.decode[n++]), "decode " + status + " " + number + " " + value);
			}
	check(n === golden.decode.length, "number of decoded messages");
	// A message that does not have 3 bytes is not a native mode message.
	check(spin.decode([0xb3, 0x40]).type === spin.EVENT_NONE && spin.decode([0xb3, 0x40, 0x41, 0x00]).type === spin.EVENT_NONE, "decode size");

	// Identity answers.
	const good = [0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x11, 0x20, 0xf7];
	const live = [0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x12, 0x17, 0xf7];
	const dates = [spin.identityDate(good), spin.identityDate(live)];
	for (let i = 0; i < 17; ++i)
		for (const change of [0x00, 0x1a, 0x7f]) {
			const bytes = good.slice();
			bytes[i] = change;
			dates.push(spin.identityDate(bytes));
		}
	for (let size = 0; size <= 17; ++size)
		dates.push(spin.identityDate(good.slice(0, size)));
	dates.push(spin.identityDate([0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x09, 0x09, 0x20, 0x25, 0x03, 0x31, 0xf7]));
	check(dates.length === golden.identity.length, "number of identity answers");
	dates.forEach((date, i) => check(date === golden.identity[i], "identity answer " + i));
	check(dates[1] === 20261217, "firmware date of the test in Live");

	// Banks.
	const next = [], free = [];
	for (let set = 0; set < 16; ++set) {
		const present = [0, 1, 2, 3].map((b) => ((set >> b) & 1) !== 0);
		for (let current = 0; current < spin.BANKS; ++current)
			next.push(spin.nextBank(present, current, 1), spin.nextBank(present, current, -1));
		for (let wanted = -1; wanted <= spin.BANKS; ++wanted)
			free.push(spin.freeBank(present, wanted));
	}
	check(sameList(next, golden.nextBank), "nextBank");
	check(sameList(free, golden.freeBank), "freeBank");

	// The record of the hardware: the same 2000 random steps as in dump_core.cpp.
	let seed = 12345;
	const rnd = (count) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 8) % count;
	};
	const cache = new spin.Cache();
	const wants = [];
	for (let i = 0; i < spin.KNOBS; ++i)
		wants.push({style: spin.BAR, detent: 0, detentColour: 127, colour: spin.BANK_COLOURS[0], speed: 1, maxStep: 0, position: 0});
	check(golden.cache.length === 2000, "number of steps of the record");
	for (let step = 0; step < golden.cache.length; ++step) {
		const forget = rnd(40);
		if (forget === 0)
			cache.forgetAll();
		else if (forget === 1)
			cache.forget(rnd(spin.KNOBS));
		const knob = rnd(spin.KNOBS);
		const want = wants[knob];
		const field = rnd(8);
		const number = rnd(128);
		if (field === 0)
			want.style = number % 4;
		else if (field === 1)
			want.detent = number % 2;
		else if (field === 2)
			want.detentColour = number;
		else if (field === 3)
			want.colour = number % 5 === 4 ? spin.COLOUR_WHITE : spin.BANK_COLOURS[number % 5];
		else if (field === 4)
			want.speed = number % 2;
		else if (field === 5)
			want.maxStep = number % 18;
		else if (field === 6)
			want.position = number;
		const channel = rnd(16);
		const budget = {left: rnd(6)};
		const row = [];
		const ok = cache.sync(knob, want, channel, (m) => { for (const byte of m) row.push(byte); }, budget);
		row.unshift(ok ? 1 : 0, budget.left);
		check(sameList(row, golden.cache[step]), "record, step " + step);
	}
}

testMessages();
testDecode();
testRings();
testRanges();
testBanks();
testCache();
testJavaScript();
testGolden();
if (failures === 0)
	console.log("spin core: all tests passed (" + checks + " checks)");
else
	console.log("spin core: " + failures + " failure(s) of " + checks + " checks");
process.exit(failures === 0 ? 0 : 1);
