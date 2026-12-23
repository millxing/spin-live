// Tests of the decisions of the device (src/spin_logic.js).
// Run with: node tests/test_spin_logic.js

"use strict";

const logic = require("../src/spin_logic.js");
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
function closeTo(a, b) {
	return Math.abs(a - b) <= 1e-9;
}
function same(a, b) {
	return JSON.stringify(a) === JSON.stringify(b);
}

function testRemoteRange() {
	console.log("remote ranges");
	// The value is in the range: no change, and the knob goes to its place.
	check(same(logic.remoteRangeFor(30, 20, 60), {min: 20, max: 60, position: 0.25, widened: false}));
	check(same(logic.remoteRangeFor(50, 0, 100), {min: 0, max: 100, position: 0.5, widened: false}));
	// The value is out of the range: the range holds it then, and only that end moved.
	let r = logic.remoteRangeFor(93.12, 0, 25);
	check(r.min === 0 && r.max === 94 && r.widened && closeTo(r.position, 93.12 / 94));
	r = logic.remoteRangeFor(5.5, 20, 60);
	check(r.min === 5 && r.max === 60 && r.widened && closeTo(r.position, 0.5 / 55));
	// A range that goes down (the knob works backwards) keeps its direction.
	r = logic.remoteRangeFor(30, 60, 20);
	check(r.min === 60 && r.max === 20 && !r.widened && closeTo(r.position, 0.75));
	r = logic.remoteRangeFor(90, 60, 20);
	check(r.min === 90 && r.max === 20 && r.widened && r.position === 0);
	r = logic.remoteRangeFor(10.2, 60, 20);
	check(r.min === 60 && r.max === 10 && r.widened && closeTo(r.position, 49.8 / 50));
	// A range of one value stays if the control has that value. If not, the full range.
	check(same(logic.remoteRangeFor(40, 40, 40), {min: 40, max: 40, position: null, widened: false}));
	check(same(logic.remoteRangeFor(40.3, 40, 40), {min: 40, max: 40, position: null, widened: false}));
	r = logic.remoteRangeFor(70, 40, 40);
	check(r.min === 0 && r.max === 100 && r.widened && closeTo(r.position, 0.7));
	// Values out of the travel are limited.
	check(logic.remoteRangeFor(130, 0, 100).position === 1 && logic.remoteRangeFor(-4, 0, 100).position === 0);
	// In each case the knob at that place gives the value again (the control does not jump).
	const m = new spin.Model();
	for (const c of [[30, 20, 60], [93.12, 0, 25], [5.5, 20, 60], [30, 60, 20], [90, 60, 20], [10.2, 60, 20], [70, 40, 40], [0, 100, 0], [100, 0, 1]]) {
		r = logic.remoteRangeFor(c[0], c[1], c[2]);
		m.setKnob(0, 0, {min: r.min, max: r.max});
		m.setPosition(0, 0, r.position, "panel");
		check(Math.abs(m.mapValue(spin.MAP_KNOB, 0, 0) * 100 - c[0]) < 1e-6, "remote " + c.join(" "));
	}
}

function testModRange() {
	console.log("mod ranges");
	// A bipolar knob (depth 100) left of its center adds -50 %. Unipolar with the usual range 0 to 100
	// can not add that: the range becomes -50 to 100 and the knob goes fully left.
	let r = logic.modRangeFor(-0.5, false, 0, 100);
	check(same(r, {modMin: -50, modMax: 100, position: 0, widened: true}));
	// A value that the range holds: no change.
	r = logic.modRangeFor(0.2239, false, 0, 100);
	check(!r.widened && closeTo(r.position, 0.2239));
	r = logic.modRangeFor(0.5, false, 0, 40);
	check(r.modMin === 0 && r.modMax === 50 && r.widened && r.position === 1);
	// A unipolar range that goes down.
	r = logic.modRangeFor(-0.2, false, 0, -40);
	check(!r.widened && closeTo(r.position, 0.5));
	r = logic.modRangeFor(0.1, false, 0, -40);
	check(r.modMin === 10 && r.modMax === -40 && r.widened && r.position === 0);
	r = logic.modRangeFor(-0.6, false, 0, -40);
	check(r.modMin === 0 && r.modMax === -60 && r.widened && r.position === 1);
	// To bipolar: the depth must be as large as the value. A depth below 0 keeps its direction.
	r = logic.modRangeFor(-0.2, true, -40, 0);
	check(r.modMax === 20 && r.widened && r.position === 0);
	r = logic.modRangeFor(0.3, true, 0, 100);
	check(!r.widened && closeTo(r.position, 0.65));
	r = logic.modRangeFor(0.3, true, 0, -20);
	check(r.modMax === -30 && r.widened && r.position === 0);
	r = logic.modRangeFor(0.305, true, 0, 25);
	check(r.modMax === 31 && r.widened && closeTo(r.position, (30.5 / 31 + 1) / 2));
	// Nothing to add: a depth of 0 can stay, and each place is correct.
	check(same(logic.modRangeFor(0, true, 0, 0), {modMin: 0, modMax: 0, position: null, widened: false}));
	check(same(logic.modRangeFor(0.05, false, 5, 5), {modMin: 5, modMax: 5, position: null, widened: false}));
	r = logic.modRangeFor(0.2, false, 5, 5);
	check(r.modMin === 5 && r.modMax === 20 && r.position === 1);
	// In each case the model gives the same value at that place: the control does not jump.
	const m = new spin.Model();
	const cases = [];
	for (const value of [-1, -0.5, -0.2239, -0.004, 0, 0.004, 0.1, 0.305, 0.5, 1])
		for (const range of [[0, 100], [0, 25], [-40, 0], [0, -40], [-100, 100], [100, -100], [5, 5], [0, 0], [-30, -73]])
			for (const bipolar of [false, true])
				cases.push([value, bipolar, range[0], range[1]]);
	for (const c of cases) {
		r = logic.modRangeFor(c[0], c[1], c[2], c[3]);
		m.setKnob(0, 0, {bipolar: c[1], modMin: r.modMin, modMax: r.modMax});
		if (r.position !== null)
			m.setPosition(0, 0, r.position, "panel");
		check(Math.abs(m.modValue(0, 0) - c[0]) < 1e-6, "mod " + c.join(" ") + " gives " + m.modValue(0, 0));
		check(Math.abs(r.modMin) <= 100 && Math.abs(r.modMax) <= 100);
		// A range that held the value does not change.
		const again = logic.modRangeFor(c[0], c[1], r.modMin, r.modMax);
		check(!again.widened, "again " + c.join(" "));
	}
}

function testIdentity() {
	console.log("identity of the Twister");
	const good = [0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x12, 0x17, 0xf7];
	check(logic.twisterFirmwareDate(good) === 20261217);
	// The same date as the function of the core, for an answer that is correct.
	check(core.identityDate(good) === 20261217);
	// The channel byte can have each value.
	const channel = good.slice();
	channel[2] = 0x03;
	check(logic.twisterFirmwareDate(channel) === 20261217);
	// Each part that is wrong: not a Twister.
	for (const index of [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16]) {
		const bad = good.slice();
		bad[index] ^= 0x10;
		check(logic.twisterFirmwareDate(bad) === 0, "byte " + index);
	}
	check(logic.twisterFirmwareDate(good.slice(0, 16)) === 0);
	check(logic.twisterFirmwareDate(good.concat([0])) === 0);
	check(logic.twisterFirmwareDate([]) === 0 && logic.twisterFirmwareDate(null) === 0);
	// Dates that can not be.
	for (const date of [[0x20, 0x26, 0x13, 0x01], [0x20, 0x26, 0x00, 0x10], [0x20, 0x26, 0x12, 0x32], [0x20, 0x26, 0x12, 0x00],
		[0x20, 0x2a, 0x12, 0x17], [0x19, 0x99, 0x12, 0x17], [0x20, 0x14, 0x12, 0x31], [0x21, 0x00, 0x01, 0x01]]) {
		const bad = good.slice();
		for (let i = 0; i < 4; ++i)
			bad[12 + i] = date[i];
		check(logic.twisterFirmwareDate(bad) === 0, "date " + date.join(" "));
	}
	// A different product of the same maker.
	const other = good.slice();
	other[8] = 0x04;
	check(core.identityDate(other) > 0 && logic.twisterFirmwareDate(other) === 0);
}

function testClaim() {
	console.log("who has the Twister");
	const w = new logic.ClaimWatch(3000, 500);
	// Nobody has it, or this device has it.
	check(w.mayTake("", 0, "me", 1000) && w.mayTake(undefined, undefined, "me", 1000) && w.mayTake("me", 0, "me", 99999));
	// A different device has it and writes its time.
	check(!w.mayTake("other", 1000, "me", 1500));
	check(!w.mayTake("other", 3000, "me", 5999));
	// Its time is old (the device was deleted): not at the first look, but at the second.
	check(!w.mayTake("other", 3000, "me", 6000));
	check(!w.mayTake("other", 3000, "me", 6400));
	check(w.mayTake("other", 3000, "me", 6500));
	// Live did not run for 4 seconds. The waiting device runs first and sees an old time. The owner
	// then writes a new time: the waiting device does not take the Twister.
	const stall = new logic.ClaimWatch(3000, 500);
	check(!stall.mayTake("owner", 1000, "me", 5000));
	check(!stall.mayTake("owner", 5010, "me", 7000));
	check(!stall.mayTake("owner", 7005, "me", 9000));
	// A second stall later is a new old claim: again two looks.
	check(!stall.mayTake("owner", 7005, "me", 12000));
	check(stall.mayTake("owner", 7005, "me", 14000));
	// The two looks must not be in the same moment.
	const fast = new logic.ClaimWatch(3000, 500);
	check(!fast.mayTake("owner", 0, "me", 4000) && !fast.mayTake("owner", 0, "me", 4001) && fast.mayTake("owner", 0, "me", 4500));
	// A different old owner starts the wait again.
	const two = new logic.ClaimWatch(3000, 500);
	check(!two.mayTake("a", 0, "me", 4000) && !two.mayTake("b", 100, "me", 4600) && two.mayTake("b", 100, "me", 5100));
}

function testWrites() {
	console.log("values to Live");
	const d = (now, changed, written, differs, recording, held) => logic.writeDecision(now, changed, written, differs, recording, held, 300, 30);
	// Not recording: one write, 300 ms after the last change.
	check(d(1000, 990, 0, true, false, false) === "wait");
	check(d(1289, 990, 0, true, false, false) === "wait");
	check(d(1290, 990, 0, true, false, false) === "commit");
	// The mouse holds the knob: no commit before it lets go.
	check(d(5000, 990, 0, true, false, true) === "wait");
	// Recording: a write each 30 ms while the value changes, and the commit at the end.
	check(d(1000, 990, 980, true, true, false) === "wait");
	check(d(1000, 990, 970, true, true, false) === "stream");
	check(d(1000, 990, 970, false, true, false) === "wait");
	check(d(1300, 990, 1000, false, true, false) === "commit");
	check(d(1300, 990, 1000, true, true, true) === "stream");
	// A turn of 2 seconds with a step each 10 ms, in ticks of 10 ms: the number of writes.
	for (const recording of [false, true]) {
		let changed = 0, written = -1000, lastValue = -1, value = 0, writes = 0, commits = 0, done = false;
		for (let now = 0; now <= 2600 && !done; now += 10) {
			if (now <= 2000) {
				value = now;
				changed = now;
			}
			const what = d(now, changed, written, value !== lastValue, recording, false);
			if (what !== "wait") {
				written = now;
				lastValue = value;
				++writes;
				if (what === "commit") {
					++commits;
					done = true;
				}
			}
		}
		check(commits === 1 && lastValue === 2000, "the last value is written");
		check(recording ? (writes >= 60 && writes <= 70) : writes === 1, "writes " + writes);
	}
}

function testFollowAndMaps() {
	console.log("follow, the next free knob, a whole device");
	const f = (now, touched, edited) => logic.followAllowed(now, touched, edited, 300, 2000);
	check(f(10000, 0, 0));
	check(!f(10000, 9800, 0) && f(10000, 9700, 0));     // the shown knob moved 200 ms ago
	check(!f(10000, 0, 8500) && f(10000, 0, 8000));     // a setting changed 1.5 s ago
	const none = new Array(16).fill(false);
	check(logic.nextFreeKnob(none, -1) === 0 && logic.nextFreeKnob(none, 3) === 4 && logic.nextFreeKnob(none, 15) === -1);
	const some = none.slice();
	some[4] = some[5] = some[15] = true;
	check(logic.nextFreeKnob(some, 3) === 6 && logic.nextFreeKnob(some, 14) === -1);
	// A device with 20 parameters into an empty bank from knob 1: 16 knobs.
	const parameters = [];
	for (let i = 0; i < 20; ++i)
		parameters.push(100 + i);
	let plan = logic.devicePlan(parameters, none, [], 0);
	check(plan.length === 16 && same(plan[0], [0, 100]) && same(plan[15], [15, 115]));
	// From knob 4, with knobs 5, 6 and 16 in use, and two parameters that this device has already.
	plan = logic.devicePlan(parameters, some, [101, 103], 3);
	check(same(plan.map((p) => p[0]), [3, 6, 7, 8, 9, 10, 11, 12, 13, 14]));
	check(same(plan.map((p) => p[1]), [100, 102, 104, 105, 106, 107, 108, 109, 110, 111]));
	// A device with 3 parameters.
	plan = logic.devicePlan([7, 8, 9], none, [], 14);
	check(same(plan, [[14, 7], [15, 8]]));
	check(logic.devicePlan([], none, [], 0).length === 0);
	// "Reset knob settings": what a control in Live depends on stays.
	check(logic.settingsKeptOnReset(false, false).length === 0);
	check(same(logic.settingsKeptOnReset(true, false), ["bipolar", "min", "max", "modMin", "modMax"]));
	// A push with a map keeps its action: a Toggle that is on must not go off (and its device with it).
	check(same(logic.settingsKeptOnReset(false, true), ["action", "pushMin", "pushMax"]));
	check(logic.settingsKeptOnReset(true, true).length === 8);
	// A push by hand and the push parameter in Live. A toggle is written always.
	check(logic.gateWrite(true, false, false, true, false) && logic.gateWrite(true, false, false, false, true));
	// A Gate push is not written outside recording (no undo step for each push)...
	check(!logic.gateWrite(false, false, false, true, false) && !logic.gateWrite(false, false, false, false, false));
	// ...but it is written while Live records, and while automation of the push plays (the hand wins).
	check(logic.gateWrite(false, true, false, true, false) && logic.gateWrite(false, true, false, false, false));
	check(logic.gateWrite(false, false, true, true, false) && logic.gateWrite(false, false, true, false, false));
	// A parameter that is on goes off with its gate.
	check(logic.gateWrite(false, false, false, false, true));
	// Automation gives a value while the user holds the knob: the hand wins when the two differ.
	check(logic.handKeepsGate(true, false, true, false));
	check(!logic.handKeepsGate(true, false, true, true));
	check(!logic.handKeepsGate(false, false, false, true) && !logic.handKeepsGate(false, false, true, false));
	check(!logic.handKeepsGate(true, true, true, false));
}

testRemoteRange();
testModRange();
testIdentity();
testClaim();
testWrites();
testFollowAndMaps();
console.log(failures ? "spin logic: " + failures + " failure(s) of " + checks + " checks" : "spin logic: all tests passed (" + checks + " checks)");
process.exit(failures ? 1 : 0);
