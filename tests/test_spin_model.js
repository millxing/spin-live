// Tests of the model of Spin for Live (src/spin_model.js).
// Run with: node tests/test_spin_model.js
//
// The cases are those of tests/test_spin_rack.cpp of the Entangled Particles plugin (Twister input,
// Twister output, banks, save and load), changed for one device with four banks and no voltages.

"use strict";

const core = require("../src/spin_core.js");
const spin = require("../src/spin_model.js");

let failures = 0;
let checks = 0;
function check(condition, text) {
	checks++;
	if (!condition) {
		failures++;
		if (failures <= 40) {
			const line = (new Error().stack.split("\n")[2] || "").trim();
			console.log("FAIL: " + (text || "") + " " + line);
		}
	}
}
function closeTo(a, b, epsilon) {
	return Math.abs(a - b) <= (epsilon === undefined ? 1e-9 : epsilon);
}

// A model with a connected Twister. `sent` gets the messages to the Twister.
function harness() {
	const h = {model: new spin.Model(), sent: [], events: []};
	h.send = (m) => { h.sent.push(m); };
	h.model.onPosition = (b, k, source) => { h.events.push("position " + b + " " + k + " " + source); };
	h.model.onGate = (b, k, source) => { h.events.push("gate " + b + " " + k + " " + source); };
	h.model.onBank = (source) => { h.events.push("bank " + h.model.activeBank + " " + source); };
	h.model.onFirmware = () => { h.events.push("firmware " + h.model.firmwareDate); };
	h.model.setConnected(true);
	// Runs the model for a time, in steps of 10 ms.
	h.run = (seconds) => {
		const steps = Math.max(1, Math.round((seconds === undefined ? 0.05 : seconds) / 0.01));
		for (let i = 0; i < steps; ++i)
			h.model.tick(0.01, h.send);
	};
	h.turn = (knob, steps) => { h.model.receive([0xb3, 64 + knob, 64 + steps]); };
	h.push = (knob, down) => { h.model.receive([0xb3, 80 + knob, down ? 127 : 0]); };
	h.side = (button) => {
		h.model.receive([0xb3, 96 + button, 127]);
		h.model.receive([0xb3, 96 + button, 0]);
	};
	h.countSysex = (kind) => h.sent.filter((m) => m.length === 12 && m[5] === 0x01 && m[6] === kind).length;
	h.countPositions = () => h.sent.filter((m) => m.length === 3).length;
	h.lastColour = (knob) => {
		let c = null;
		for (const m of h.sent)
			if (m.length === 12 && m[6] === 0x01 && m[7] === knob)
				c = core.rgb(m[8], m[9], m[10]);
		return c;
	};
	h.lastPosition = (knob) => {
		let p = -1;
		for (const m of h.sent)
			if (m.length === 3 && m[1] === 64 + knob)
				p = m[2];
		return p;
	};
	return h;
}

function testTwisterInput() {
	console.log("twister input");
	const h = harness();
	const m = h.model;
	m.resolution = 1;  // 254 steps
	h.run();
	// 127 steps to the right: half of the travel.
	for (let i = 0; i < 127; ++i)
		h.turn(0, 1);
	check(closeTo(m.position[0][0], 0.5));
	check(m.valueText(0, 0) === "50 %");
	// A fast turn sends larger steps.
	h.turn(0, -17);
	check(closeTo(m.position[0][0], 0.5 - 17 / 254));
	// The ends of the travel.
	for (let i = 0; i < 400; ++i)
		h.turn(0, 1);
	check(m.position[0][0] === 1);
	for (let i = 0; i < 400; ++i)
		h.turn(0, -2);
	check(m.position[0][0] === 0);
	// Resolution: coarse is 127 steps.
	m.resolution = 0;
	h.turn(5, 1);
	check(closeTo(m.position[0][5], 1 / 127));
	// A change from the Twister has the source "twister".
	check(h.events[h.events.length - 1] === "position 0 5 twister");
	// A turn at the end of the travel changes nothing and gives no event.
	const count = h.events.length;
	h.turn(0, -3);
	check(h.events.length === count);

	// Push action: gate.
	check(m.gate[0][1] === false);
	h.push(1, true);
	check(m.gate[0][1] === true);
	for (let k = 0; k < core.KNOBS; ++k)
		check(m.gate[0][k] === (k === 1));
	h.push(1, false);
	check(m.gate[0][1] === false);
	// Toggle.
	m.setKnob(0, 2, {action: core.PUSH_TOGGLE});
	h.push(2, true);
	h.push(2, false);
	check(m.gate[0][2] === true);
	h.push(2, true);
	h.push(2, false);
	check(m.gate[0][2] === false);
	// Reset: fully left. On a bipolar knob that is the centre.
	m.setKnob(0, 3, {action: core.PUSH_RESET, bipolar: true});
	m.setPosition(0, 3, 0.9, "panel");
	h.push(3, true);
	check(closeTo(m.position[0][3], 0.5));
	check(m.valueText(0, 3) === "0 %");
	h.push(3, false);
	m.setKnob(0, 6, {action: core.PUSH_RESET});
	m.setPosition(0, 6, 0.9, "panel");
	h.push(6, true);
	check(m.position[0][6] === 0);
	h.push(6, false);
	// Fine: steps are 1/8 while the knob is pushed.
	m.setKnob(0, 4, {action: core.PUSH_FINE});
	m.resolution = 1;
	h.push(4, true);
	h.turn(4, 8);
	check(closeTo(m.position[0][4], 1 / 254));
	h.push(4, false);
	h.turn(4, 8);
	check(closeTo(m.position[0][4], 9 / 254));
	// The text of a bipolar value.
	m.setKnob(0, 7, {bipolar: true});
	m.setPosition(0, 7, 0.64, "panel");
	check(m.valueText(0, 7) === "+28 %");
	m.setPosition(0, 7, 0, "panel");
	check(m.valueText(0, 7) === "-100 %");
	// A toggle that is on goes off when the action changes.
	m.setKnob(0, 8, {action: core.PUSH_TOGGLE});
	h.push(8, true);
	h.push(8, false);
	check(m.gate[0][8] === true);
	m.setKnob(0, 8, {action: core.PUSH_GATE});
	check(m.gate[0][8] === false);
	// Messages that are not native mode messages change nothing.
	const before = JSON.stringify(m.position);
	m.receive([0xb0, 5, 64]);
	m.receive([0x93, 64, 127]);
	check(JSON.stringify(m.position) === before);
	// The firmware date from the identity answer.
	m.receive([0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x12, 0x17, 0xf7]);
	check(m.firmwareDate === 20261217 && !m.firmwareIsOld());
	check(h.events[h.events.length - 1] === "firmware 20261217");
	m.receive([0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x08, 0x24, 0xf7]);
	check(m.firmwareDate === 20260824 && m.firmwareIsOld());
	// The Twister can use a different system channel.
	m.receive([0xb5, 64, 65]);
	check(m.channel === 5);
}

function testTwisterOutput() {
	console.log("twister output");
	const h = harness();
	const m = h.model;
	h.run(0.5);
	// All settings of the 16 knobs go to the Twister: ring, colour, input mode, position.
	check(h.countSysex(0x00) >= 16);
	check(h.countSysex(0x01) >= 16);
	check(h.countSysex(0x02) >= 16);
	check(h.countPositions() >= 16);
	check(core.sameColour(h.lastColour(0), core.BANK_COLOURS[0]));
	check(h.lastPosition(7) === 0);
	// The first message is "native mode on".
	check(h.sent[0].length === 8 && h.sent[0][5] === 0x00 && h.sent[0][6] === 0x01);
	// Not more than 12 messages (and "native mode on") in one step.
	const first = harness();
	first.run(0.01);
	check(first.sent.length === spin.BUDGET + 1);
	// "Native mode on" goes out each second.
	h.sent.length = 0;
	h.run(2.1);
	const nativeOn = h.sent.filter((x) => x.length === 8 && x[5] === 0x00 && x[6] === 0x01).length;
	check(nativeOn === 2);
	// No change: only the slow repeat of one knob each half second (4 messages for a knob).
	check(h.sent.length - nativeOn <= 4 * 5);

	// A knob that Live or the panel moves: the ring of the Twister follows.
	h.sent.length = 0;
	m.setPosition(0, 7, 1, "live");
	h.run(0.05);
	check(h.lastPosition(7) === 127);
	m.setPosition(0, 7, 0.5, "panel");
	h.run(0.05);
	check(h.lastPosition(7) === 64);
	// A knob that the Twister turns: the ring follows also. sync() sends it with no wait.
	h.sent.length = 0;
	m.resolution = 0;
	h.turn(8, 10);
	m.sync(h.send);
	check(h.sent.length === 1 && h.lastPosition(8) === 10);
	// A new ring style, and a bipolar knob (detent on).
	h.sent.length = 0;
	m.setKnob(0, 9, {style: core.DOT, bipolar: true});
	h.run(0.05);
	check(h.sent.some((x) => x.length === 12 && x[6] === 0x00 && x[7] === 9 && x[8] === core.DOT && x[9] === 1));
	// The colour while the knob is pushed.
	h.sent.length = 0;
	h.push(0, true);
	h.run(0.05);
	check(core.sameColour(h.lastColour(0), core.COLOUR_WHITE));
	h.push(0, false);
	h.run(0.05);
	check(core.sameColour(h.lastColour(0), core.BANK_COLOURS[0]));
	// A gate that Live sets shows the push colour also.
	h.sent.length = 0;
	m.setGate(0, 1, true, "live");
	h.run(0.05);
	check(core.sameColour(h.lastColour(1), core.COLOUR_WHITE));
	// "Fast turn gives larger steps" off: the input mode of each knob goes out again.
	h.sent.length = 0;
	m.speedSensitive = false;
	h.run(0.1);
	// (The slow repeat of one knob can add one more message.)
	check(new Set(h.sent.filter((x) => x.length === 12 && x[6] === 0x02).map((x) => x[7])).size === 16);
	check(h.countSysex(0x02) <= 17);
	check(h.sent.every((x) => !(x.length === 12 && x[6] === 0x02) || x[8] === 0));
	// "Use the Twister" off: "native mode off" goes out, then nothing.
	h.sent.length = 0;
	m.setEnabled(false, h.send);
	check(h.sent.length === 1 && h.sent[0][5] === 0x00 && h.sent[0][6] === 0x00);
	h.sent.length = 0;
	m.setPosition(0, 1, 1, "panel");
	h.run(1.5);
	h.turn(2, 5);
	check(h.sent.length === 0);
	check(m.position[0][2] === 0);  // messages from the Twister are ignored
	// On again: all settings go out again.
	m.setEnabled(true, h.send);
	h.run(0.5);
	check(h.countSysex(0x01) >= 16 && h.lastPosition(1) === 127);
	// No Twister: nothing goes out.
	const none = harness();
	none.model.setConnected(false);
	none.run(2);
	check(none.sent.length === 0);
	// The two bottom side buttons: all settings go out again after 1.5 seconds.
	const b = harness();
	b.run(0.5);
	b.sent.length = 0;
	b.side(core.SIDE_BOTTOM_LEFT);
	b.run(1.0);
	check(b.countSysex(0x01) <= 2);
	b.run(1.0);
	check(b.countSysex(0x01) >= 16);
	// The device goes away: "native mode off".
	b.sent.length = 0;
	b.model.shutdown(b.send);
	check(b.sent.length === 1 && b.sent[0][6] === 0x00);
}

function testBanks() {
	console.log("banks");
	const h = harness();
	const m = h.model;
	h.run(0.5);
	check(m.activeBank === 0);
	// The Twister turns a knob of bank 1.
	h.turn(0, 20);
	const first = m.position[0][0];
	check(first > 0);
	// The right middle side button: bank 2. The Twister shows the colour and the positions of bank 2.
	h.sent.length = 0;
	h.side(core.SIDE_NEXT_BANK);
	check(m.activeBank === 1);
	check(h.events[h.events.length - 1] === "bank 1 twister");
	h.run(0.5);
	check(core.sameColour(h.lastColour(0), core.BANK_COLOURS[1]));
	check(h.lastPosition(0) === 0);
	// A turn goes to bank 2 now. Bank 1 keeps its value.
	h.turn(0, 50);
	check(m.position[1][0] > 0 && m.position[0][0] === first);
	// Each bank has its default colour.
	for (let bank = 0; bank < core.BANKS; ++bank)
		check(core.sameColour(m.knobs[bank][5].colour, core.BANK_COLOURS[bank]));
	// The side buttons go through all four banks, and around at the ends.
	h.side(core.SIDE_NEXT_BANK);
	check(m.activeBank === 2);
	h.side(core.SIDE_NEXT_BANK);
	check(m.activeBank === 3);
	h.side(core.SIDE_NEXT_BANK);
	check(m.activeBank === 0);
	h.side(core.SIDE_PREVIOUS_BANK);
	check(m.activeBank === 3);
	h.side(core.SIDE_PREVIOUS_BANK);
	check(m.activeBank === 2);
	// The other side buttons do not change the bank.
	h.side(0);
	h.side(3);
	check(m.activeBank === 2);
	// A click on a bank button.
	check(m.selectBank(0, "panel") === true);
	check(m.activeBank === 0 && h.events[h.events.length - 1] === "bank 0 panel");
	check(m.selectBank(0, "panel") === false);
	check(m.selectBank(4, "panel") === false && m.selectBank(-1, "panel") === false && m.selectBank(1.5, "panel") === false);
	h.run(0.5);
	check(h.lastPosition(0) === core.ringPosition(first));
	// A knob that is pushed during the change does not stay "pushed" in the old bank.
	h.push(3, true);
	check(m.gate[0][3] === true);
	h.side(core.SIDE_NEXT_BANK);
	check(m.gate[0][3] === false && m.pushed[0][3] === false);
	h.push(3, false);
	check(m.gate[1][3] === false);
	// A toggle that is on stays on in its bank.
	m.selectBank(0, "panel");
	m.setKnob(0, 4, {action: core.PUSH_TOGGLE});
	h.push(4, true);
	h.side(core.SIDE_NEXT_BANK);
	h.push(4, false);
	check(m.gate[0][4] === true && m.gate[1][4] === false);
	// A value that Live changes in a bank that is not in use: nothing goes to the Twister.
	h.run(0.5);
	h.sent.length = 0;
	m.setPosition(3, 9, 0.7, "live");
	m.sync(h.send);
	check(h.sent.length === 0);
	// A lost connection releases the knobs.
	h.push(5, true);
	check(m.gate[1][5] === true);
	m.setConnected(false);
	check(m.gate[1][5] === false);
}

function testSettings() {
	console.log("settings, save and load");
	const m = new spin.Model();
	// Values out of range are limited.
	check(m.setKnob(0, 0, {style: 9}) && m.knobs[0][0].style === core.SPREAD_BAR);
	check(m.setKnob(0, 0, {action: -3}) === false && m.knobs[0][0].action === core.PUSH_GATE);
	check(m.setKnob(0, 0, {colour: core.rgb(300, 1, 2)}) && m.knobs[0][0].colour.r === (300 & 0x7f));
	// The same value again: no change.
	check(m.setKnob(0, 0, {style: core.SPREAD_BAR, bipolar: false}) === false);
	// Names: not more than 8 characters, upper case, no characters that a list cannot hold.
	m.setKnob(0, 1, {name: "a very long name"});
	check(m.knobs[0][1].name === "A VERY L");
	m.setKnob(0, 1, {name: "  cut\u00e9off "});
	check(m.knobs[0][1].name === "CUTOFF");
	m.setKnob(0, 1, {name: null});
	check(m.knobs[0][1].name === "");
	check(spin.cleanName(12345678901) === "12345678");
	// The model keeps a copy of a colour.
	const colour = core.rgb(1, 2, 3);
	m.setKnob(0, 2, {colour: colour});
	colour.r = 99;
	check(m.knobs[0][2].colour.r === 1);
	check(core.BANK_COLOURS[0].r === 0);

	// Copy the settings of a knob. The names do not change.
	m.setKnob(1, 5, {colour: core.rgb(10, 20, 30), pushColour: core.rgb(1, 1, 1), style: core.DOT, bipolar: true, action: core.PUSH_FINE, name: "SOURCE"});
	m.setKnob(1, 6, {name: "KEEP"});
	check(m.copyKnob(1, 5, spin.COPY_ROW));
	for (let k = 0; k < core.KNOBS; ++k) {
		const inRow = Math.floor(k / 4) === 1;
		check((m.knobs[1][k].style === core.DOT) === inRow);
		check(m.knobs[1][k].bipolar === inRow);
	}
	check(m.knobs[1][6].name === "KEEP" && m.knobs[1][5].name === "SOURCE" && m.knobs[1][4].name === "");
	check(core.sameColour(m.knobs[1][7].colour, core.rgb(10, 20, 30)));
	m.copyKnob(1, 5, spin.COPY_COLUMN);
	check(m.knobs[1][1].action === core.PUSH_FINE && m.knobs[1][13].action === core.PUSH_FINE && m.knobs[1][0].action === core.PUSH_GATE);
	m.copyKnob(1, 5, spin.COPY_ALL);
	check(m.knobs[1].every((k) => k.style === core.DOT && k.action === core.PUSH_FINE));
	check(m.copyKnob(1, 5, spin.COPY_ALL) === false);
	// The other banks did not change.
	check(m.knobs[2].every((k) => k.style === core.BAR));

	// Save and load: the lists give the same settings in a new model.
	m.setKnob(3, 15, {name: "LAST", colour: core.rgb(127, 127, 0)});
	m.resolution = 3;
	m.speedSensitive = false;
	const other = new spin.Model();
	const sent = [];
	for (let b = 0; b < core.BANKS; ++b) {
		const list = m.bankToList(b);
		check(list.length === spin.BANK_LIST_SIZE && list.every((x) => Number.isInteger(x) && x >= 0 && x <= 127));
		other.bankFromList(b, list);
	}
	check(other.deviceFromList(m.deviceToList(), (x) => sent.push(x)));
	check(JSON.stringify(other.knobs) === JSON.stringify(m.knobs));
	check(other.resolution === 3 && other.speedSensitive === false && other.enabled === true);
	// The same list again: no change.
	check(other.bankFromList(1, m.bankToList(1)) === false);
	check(other.deviceFromList(m.deviceToList(), (x) => sent.push(x)) === false);
	// Lists that are not correct are ignored.
	check(other.bankFromList(0, []) === false);
	check(other.bankFromList(0, 0) === false);
	check(other.bankFromList(0, m.bankToList(0).slice(1)) === false);
	const wrong = m.bankToList(0);
	wrong[0] = 99;
	check(other.bankFromList(0, wrong) === false);
	check(other.deviceFromList([5], (x) => sent.push(x)) === false);
	check(JSON.stringify(other.knobs) === JSON.stringify(m.knobs));
	// The single 0 of a list that was never saved gives the defaults. Live sends it for an undo of the
	// first change of a setting.
	const fresh = new spin.Model();
	check(fresh.bankFromList(2, [0]) === false);
	fresh.setKnob(2, 3, {style: core.DOT, name: "X"});
	check(fresh.bankFromList(2, [0]) === true);
	check(JSON.stringify(fresh.knobs) === JSON.stringify(new spin.Model().knobs));
	fresh.resolution = 3;
	fresh.speedSensitive = false;
	check(fresh.deviceFromList([0], (x) => sent.push(x)) === true);
	check(fresh.resolution === 1 && fresh.speedSensitive === true && fresh.enabled === true);
	check(fresh.deviceFromList([0], (x) => sent.push(x)) === false);
	// Bad numbers in a list are limited, not copied.
	const bad = m.bankToList(2);
	bad[1 + 6] = 77;   // style of knob 1
	bad[1 + 8] = -5;   // action of knob 1
	other.bankFromList(2, bad);
	check(other.knobs[2][0].style === core.SPREAD_BAR && other.knobs[2][0].action === core.PUSH_GATE);
	// "Use the Twister" off in a loaded list.
	const off = new spin.Model();
	off.setConnected(true);
	const list = off.deviceToList();
	list[3] = 0;
	sent.length = 0;
	check(off.deviceFromList(list, (x) => sent.push(x)) && off.enabled === false);
	check(sent.length === 1 && sent[0][6] === 0x00);

	// The ranges of the mappings.
	const r = new spin.Model();
	check(r.mapValue(spin.MAP_KNOB, 0, 0) === 0 && r.mapValue(spin.MAP_PUSH, 0, 0) === 0);
	r.setPosition(0, 0, 0.25, "panel");
	check(closeTo(r.mapValue(spin.MAP_KNOB, 0, 0), 0.25));
	r.setGate(0, 0, true, "panel");
	check(r.mapValue(spin.MAP_PUSH, 0, 0) === 1);
	check(r.setKnob(0, 0, {min: 20, max: 60, pushMin: 100, pushMax: 0}));
	check(closeTo(r.mapValue(spin.MAP_KNOB, 0, 0), 0.30));
	check(r.mapValue(spin.MAP_PUSH, 0, 0) === 0);  // an inverted range: gate on gives the low end
	r.setGate(0, 0, false, "panel");
	check(r.mapValue(spin.MAP_PUSH, 0, 0) === 1);
	// An inverted range of a knob: the parameter goes down when the knob goes up.
	r.setKnob(0, 0, {min: 80, max: 30});
	r.setPosition(0, 0, 1, "panel");
	check(closeTo(r.mapValue(spin.MAP_KNOB, 0, 0), 0.30));
	// Values out of range are limited. A value that is not a whole number is rounded.
	r.setKnob(0, 1, {min: -5, max: 250, pushMin: 12.6});
	check(r.knobs[0][1].min === 0 && r.knobs[0][1].max === 100 && r.knobs[0][1].pushMin === 13);
	check(r.setKnob(0, 1, {min: 0, max: 100}) === false);
	// Copy does not change the ranges of the other knobs.
	r.copyKnob(0, 0, spin.COPY_ALL);
	check(r.knobs[0][5].min === 0 && r.knobs[0][5].max === 100);
	// The ranges are in the saved list.
	const r2 = new spin.Model();
	check(r2.bankFromList(0, r.bankToList(0)));
	check(JSON.stringify(r2.knobs[0]) === JSON.stringify(r.knobs[0]));
	// A list of version 1 (no ranges) is read, with the default ranges.
	const v1 = [1];
	for (let k = 0; k < core.KNOBS; ++k)
		v1.push(1, 2, 3, 4, 5, 6, core.DOT, 1, core.PUSH_FINE, 79, 76, 68, 0, 0, 0, 0, 0);
	check(v1.length === spin.BANK_LIST_SIZE_1);
	const old = new spin.Model();
	old.setKnob(1, 4, {min: 40});
	check(old.bankFromList(1, v1));
	check(old.knobs[1][4].name === "OLD" && old.knobs[1][4].style === core.DOT && old.knobs[1][4].bipolar === true);
	check(old.knobs[1][4].min === 0 && old.knobs[1][4].max === 100 && old.knobs[1][4].pushMax === 100);
	check(old.bankToList(1).length === spin.BANK_LIST_SIZE && old.bankToList(1)[0] === spin.BANK_LIST_VERSION);
	// A reset of a bank sets the default ranges.
	r.resetBank(0);
	check(r.knobs[0][0].min === 0 && r.knobs[0][0].max === 100 && r.knobs[0][0].pushMin === 0);

	// Mod: the knob adds to the value that the parameter has in Live.
	const md = new spin.Model();
	// A bipolar knob adds nothing at its centre, and the same amount down and up at its ends.
	md.setKnob(0, 1, {bipolar: true});
	md.setPosition(0, 1, 0.5, "panel");
	check(closeTo(md.modValue(0, 1), 0));
	md.setPosition(0, 1, 0, "panel");
	check(closeTo(md.modValue(0, 1), -1));
	md.setPosition(0, 1, 1, "panel");
	check(closeTo(md.modValue(0, 1), 1));
	md.setKnob(0, 1, {min: 0, max: 50});
	check(closeTo(md.modValue(0, 1), 0.5));
	md.setPosition(0, 1, 0.25, "panel");
	check(closeTo(md.modValue(0, 1), -0.25));
	// The other direction.
	md.setKnob(0, 1, {min: 100, max: 0});
	check(closeTo(md.modValue(0, 1), 0.5));
	md.setPosition(0, 1, 0.5, "panel");
	check(closeTo(md.modValue(0, 1), 0));
	// A unipolar knob adds from nothing (fully left) to the full travel (fully right).
	check(md.modValue(0, 0) === 0);
	md.setPosition(0, 0, 0.25, "panel");
	check(closeTo(md.modValue(0, 0), 0.25));
	md.setPosition(0, 0, 1, "panel");
	check(closeTo(md.modValue(0, 0), 1));
	md.setKnob(0, 0, {min: 10, max: 50});
	check(closeTo(md.modValue(0, 0), 0.5));
	md.setPosition(0, 0, 0, "panel");
	check(closeTo(md.modValue(0, 0), 0.1));
	// A list of version 3 (a test build: one more number for each knob) is read. The number is ignored.
	const v3 = [3];
	for (let k = 0; k < core.KNOBS; ++k)
		v3.push(1, 2, 3, 4, 5, 6, core.DOT, 0, core.PUSH_GATE, 79, 76, 68, 51, 0, 0, 0, 0, 20, 60, 5, 95, 1);
	check(v3.length === spin.BANK_LIST_SIZE_3);
	const old3 = new spin.Model();
	check(old3.bankFromList(2, v3));
	check(old3.knobs[2][7].name === "OLD3" && old3.knobs[2][7].min === 20 && old3.knobs[2][7].max === 60);
	check(old3.knobs[2][7].pushMin === 5 && old3.knobs[2][7].pushMax === 95 && old3.knobs[2][7].mod === undefined);
	check(old3.bankToList(2).length === spin.BANK_LIST_SIZE && old3.bankToList(2)[0] === 2);
	// A list with a wrong length is ignored.
	check(old3.bankFromList(2, v3.slice(0, -1)) === false);
	const good = old3.bankToList(2);
	check(old3.bankFromList(2, good.concat([0])) === false);

	// Reset of a bank: the defaults, with the colour of the bank. The positions stay.
	m.setPosition(1, 5, 0.4, "panel");
	check(m.resetBank(1));
	check(JSON.stringify(m.knobs[1]) === JSON.stringify(new spin.Model().knobs[1]));
	check(m.position[1][5] === 0.4);
	check(m.resetBank(1) === false);
}

testTwisterInput();
testTwisterOutput();
testBanks();
testSettings();
if (failures === 0)
	console.log("spin model: all tests passed (" + checks + " checks)");
else
	console.log("spin model: " + failures + " failure(s) of " + checks + " checks");
process.exit(failures === 0 ? 0 : 1);
