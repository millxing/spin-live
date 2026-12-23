// Spin for Live: decisions of the device that do not need Live or Max.
//
// spin_device.js makes the connection to Live and to the Twister. The rules that it follows there are
// in this file as plain functions: what a range must be so that a control does not jump, which answer
// is from a Twister, when a different Spin device can take the Twister, when a value goes to Live.
// tests/test_spin_logic.js checks them in Node, with times that the test gives.

"use strict";

function clamp(value, low, high) {
	return Math.min(high, Math.max(low, value));
}

// ---------------------------------------------------------------------------
// Ranges of maps
// ---------------------------------------------------------------------------

// Remote: the knob takes a control that is at `percent` (0 to 100) of its travel. The range of the map
// (min: knob fully left, max: knob fully right; min can be above max) must hold that value, or the
// control would jump to the nearest end. Gives the range to use and the place of the knob (0 to 1).
// position null: the range is one value and the control has that value, so each place is correct.
function remoteRangeFor(percent, min, max) {
	percent = clamp(percent, 0, 100);
	let low = min, high = max;
	if (low === high) {
		if (Math.abs(percent - low) < 0.5)
			return {min: low, max: high, position: null, widened: false};
		low = 0;
		high = 100;
	}
	else if (low < high) {
		low = Math.min(low, Math.floor(percent));
		high = Math.max(high, Math.ceil(percent));
	}
	else {
		high = Math.min(high, Math.floor(percent));
		low = Math.max(low, Math.ceil(percent));
	}
	return {min: low, max: high, position: clamp((percent - low) / (high - low), 0, 1), widened: low !== min || high !== max};
}

// Mod: the knob must add `value` (-1 to 1, a part of the travel of the control) after its polarity or
// its range changed. A bipolar knob adds from -modMax to +modMax (modMax is its depth). A unipolar knob
// adds from modMin (fully left) to modMax (fully right). If the range can not give the value, it becomes
// wider. Gives the range to use and the place of the knob. position null: each place gives the value.
function modRangeFor(value, bipolar, modMin, modMax) {
	const v = clamp(value, -1, 1) * 100;
	const tiny = 1e-7;
	let low = modMin, high = modMax;
	if (bipolar) {
		if (Math.abs(v) > Math.abs(high) + tiny)
			high = (high < 0 ? -1 : 1) * Math.ceil(Math.abs(v) - tiny);
		const position = high === 0 ? null : clamp((v / high + 1) / 2, 0, 1);
		return {modMin: low, modMax: high, position: position, widened: high !== modMax};
	}
	if (low <= high) {
		if (v < low - tiny)
			low = Math.floor(v + tiny);
		if (v > high + tiny)
			high = Math.ceil(v - tiny);
	}
	else {
		if (v > low + tiny)
			low = Math.ceil(v - tiny);
		if (v < high - tiny)
			high = Math.floor(v + tiny);
	}
	const position = low === high ? null : clamp((v - low) / (high - low), 0, 1);
	return {modMin: low, modMax: high, position: position, widened: low !== modMin || high !== modMax};
}

// ---------------------------------------------------------------------------
// The Twister
// ---------------------------------------------------------------------------

// The answer of a MIDI Fighter Twister to the identity request:
//   F0 7E <channel> 06 02  00 01 79  05 00  01 00  <yy yy mm dd as decimal digits>  F7
// maker DJ TechTools, family 5, model 1, then the date of the firmware. A different MIDI device on the
// same port can answer the request too, so each part must agree. Gives the date (20261217) or 0.
function twisterFirmwareDate(bytes) {
	if (!bytes || bytes.length !== 17 || bytes[0] !== 0xf0 || bytes[16] !== 0xf7)
		return 0;
	const fixed = [[1, 0x7e], [3, 0x06], [4, 0x02], [5, 0x00], [6, 0x01], [7, 0x79], [8, 0x05], [9, 0x00], [10, 0x01], [11, 0x00]];
	for (const pair of fixed)
		if (bytes[pair[0]] !== pair[1])
			return 0;
	const parts = [];
	for (let i = 12; i < 16; ++i) {
		const high = bytes[i] >> 4, low = bytes[i] & 0x0f;
		if (bytes[i] > 0x7f || high > 9 || low > 9)
			return 0;
		parts.push(high * 10 + low);
	}
	const year = parts[0] * 100 + parts[1], month = parts[2], day = parts[3];
	if (year < 2015 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31)
		return 0;
	return year * 10000 + month * 100 + day;
}

// Only one Spin device can use the Twister. The device that uses it writes its name and the time to a
// place that all Spin devices share, again and again. A different device can take the Twister when
// that time is old. But the time is also old when Live did not run for a moment: then the owner writes
// a new time at once. So a device takes an old claim only when it sees the same old claim two times.
class ClaimWatch {
	constructor(limit, secondLook) {
		this.limit = limit;            // ms: a claim older than this is old
		this.secondLook = secondLook;  // ms: the least time between the two looks
		this.seenOwner = "";
		this.seenTime = -1;
		this.seenAt = 0;
	}
	// true: the device `me` can take the Twister, or has it.
	mayTake(owner, time, me, now) {
		if (!owner || owner === me) {
			this.seenOwner = "";
			return true;
		}
		if (now - time < this.limit) {
			this.seenOwner = "";
			return false;
		}
		if (this.seenOwner === owner && this.seenTime === time)
			return now - this.seenAt >= this.secondLook;
		this.seenOwner = owner;
		this.seenTime = time;
		this.seenAt = now;
		return false;
	}
}

// ---------------------------------------------------------------------------
// Values to Live
// ---------------------------------------------------------------------------

// What the device does now with a knob that the user changed.
//   "commit": the knob is at rest. Its value goes to Live and the knob is done (one undo step).
//   "stream": Live records. The value goes to Live now and the knob stays in work (automation).
//   "wait":   nothing now.
// changedAt: the time of the last change. writtenAt: the time of the last write. differs: the value is
// not the value of the last write. held: the mouse holds the knob (no commit before it lets go).
function writeDecision(now, changedAt, writtenAt, differs, recording, held, commitDelay, streamInterval) {
	if (now - changedAt >= commitDelay && !held)
		return "commit";
	if (recording && differs && now - writtenAt >= streamInterval)
		return "stream";
	return "wait";
}

// "Follow": the strip shows the knob that the user touches on the Twister. Not while the user still
// turns the knob that the strip shows (two hands on two knobs would switch the strip all the time),
// and not a moment after the user changed a setting in the strip.
function followAllowed(now, shownTouchedAt, editedAt, stillTime, editTime) {
	return now - shownTouchedAt >= stillTime && now - editedAt >= editTime;
}

// The next knob (after `from`) of a bank that has no map, or -1. mapped: [16] true or false.
function nextFreeKnob(mapped, from) {
	for (let k = from + 1; k < mapped.length; ++k)
		if (!mapped[k])
			return k;
	return -1;
}

// "Map a device": which knob gets which parameter. The knobs from `first` to the end of the bank that
// have no map get the parameters in their order. Parameters that a knob of this device has are not
// used again. Gives a list of [knob, parameter].
function devicePlan(parameters, mapped, used, first) {
	const plan = [];
	let knob = first - 1;
	for (const parameter of parameters) {
		if (used.indexOf(parameter) >= 0)
			continue;
		knob = nextFreeKnob(mapped, knob);
		if (knob < 0)
			break;
		plan.push([knob, parameter]);
	}
	return plan;
}

// "Reset knob settings": the settings of a knob that stay as they are, because a control in Live would
// move or switch if they changed. A knob with a map keeps its polarity and its ranges. A push with a map
// keeps its action and its range: a Toggle that is on would go off as a Gate, and the device that it
// switches would go off with it.
function settingsKeptOnReset(turnMapped, pushMapped) {
	const keys = [];
	if (turnMapped)
		keys.push("bipolar", "min", "max", "modMin", "modMax");
	if (pushMapped)
		keys.push("action", "pushMin", "pushMax");
	return keys;
}

// The hand of the user (the Twister or the mouse) changed the gate of a knob. True: the new state goes
// to the push parameter in Live.
// A toggle is saved always. A push of the other actions (Gate, Reset, Fine) is on only while the knob
// is held, so it is written only when Live must know it: while Live records automation, and while
// automation of the push parameter plays (the write stops that automation, as a move of a control by
// the user does: the hand wins). A parameter that is on goes off with its gate in each case.
function gateWrite(toggle, recording, automationPlays, on, parameterOn) {
	return !!(toggle || recording || automationPlays || (!on && parameterOn));
}
// Live gave the push parameter a value (automation plays) while the user holds the knob down. True: the
// hand wins, and the state of the hand goes back to the parameter. A toggle has no hand that holds it:
// it follows Live.
function handKeepsGate(held, toggle, gateOn, liveOn) {
	return !!(held && !toggle && gateOn !== liveOn);
}

const exported = {
	clamp, remoteRangeFor, modRangeFor, twisterFirmwareDate, ClaimWatch, writeDecision, followAllowed,
	nextFreeKnob, devicePlan, settingsKeptOnReset, gateWrite, handKeepsGate,
};
if (typeof module !== "undefined" && module.exports)
	module.exports = exported;
