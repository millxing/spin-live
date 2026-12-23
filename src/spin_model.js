// Model of Spin for Live: four banks of 16 knobs, the settings of each knob, what a turn and a push do,
// and what goes to the Twister. No Max or Live code is necessary, so this file also runs in Node
// (see tests/test_spin_model.js).
//
// This is the logic of the module code of Spin in Rack (src/Spin.cpp: the hub and control()), for one
// device that has all four banks.
//
// Differences from Rack:
// - A knob has no voltage range. It is unipolar or bipolar. Bipolar gives the centre detent on the ring,
//   and a reset goes to the centre.
// - All four banks are always present, so the side buttons go through all four.
// - The gate of a knob is one value. A push with the toggle action changes it. With the other actions it
//   follows the push.
// - A knob and its gate have no output jack. Each can control one parameter in Live (the Map buttons).
//   The model holds the range of each mapping: the value of the parameter (0 to 100 % of its travel)
//   at the two ends of the knob, or for gate off and gate on.

"use strict";

let core;
try {
	core = require("spin_core.js");  // Max finds the file next to the device
}
catch (error) {
	core = require("./spin_core.js");  // Node
}

const KNOBS = core.KNOBS;
const BANKS = core.BANKS;

// Format of the lists that hold the settings (saved with the Live Set).
// Version 1 had no ranges of the mappings. Version 3 (one test build) had one more number for each
// knob, which is not used now. The model reads the three versions and writes version 2.
const BANK_LIST_VERSION = 2;
const KNOB_LIST_SIZE_1 = 9 + core.NAME_LENGTH;  // 2 colours, style, bipolar, action, name
const KNOB_LIST_SIZE = KNOB_LIST_SIZE_1 + 4;    // and the ranges of the two mappings
const KNOB_LIST_SIZE_3 = KNOB_LIST_SIZE + 1;
const BANK_LIST_SIZE_1 = 1 + KNOBS * KNOB_LIST_SIZE_1;
const BANK_LIST_SIZE = 1 + KNOBS * KNOB_LIST_SIZE;
const BANK_LIST_SIZE_3 = 1 + KNOBS * KNOB_LIST_SIZE_3;

// The two things of a knob that can control a parameter in Live.
const MAP_KNOB = 0;
const MAP_PUSH = 1;
const DEVICE_LIST_VERSION = 1;
const DEVICE_LIST_SIZE = 4;

const COPY_ALL = 0;
const COPY_ROW = 1;
const COPY_COLUMN = 2;

// The Twister gets not more than this number of messages in one step (10 ms), so it is not flooded.
const BUDGET = 12;

function grid(value) {
	const out = [];
	for (let b = 0; b < BANKS; ++b)
		out.push(new Array(KNOBS).fill(value));
	return out;
}

function copyColour(c) {
	return core.rgb(c.r & 0x7f, c.g & 0x7f, c.b & 0x7f);
}

// Settings of one knob.
function defaultKnob(bank) {
	return {
		colour: copyColour(core.BANK_COLOURS[bank]),
		pushColour: copyColour(core.COLOUR_WHITE),  // while the gate is on
		style: core.BAR,
		bipolar: false,
		action: core.PUSH_GATE,
		name: "",
		// Ranges of the mappings (percent of the travel of the parameter in Live).
		min: 0,        // the knob fully left
		max: 100,      // the knob fully right
		pushMin: 0,    // the gate off
		pushMax: 100,  // the gate on
	};
}

function percent(value) {
	return core.clampInt(Math.round(Number(value)) || 0, 0, 100);
}

function cleanName(text) {
	let name = text === null || text === undefined ? "" : String(text);
	// Only the characters that a list of numbers can hold: printable ASCII.
	name = name.replace(/[^\x20-\x7e]/g, "").toUpperCase().trim();
	return name.slice(0, core.NAME_LENGTH).trim();
}

// The value of a list parameter that was never saved: one 0.
function isEmptyList(list) {
	return Array.isArray(list) && list.length === 1 && Number(list[0]) === 0;
}

class Model {
	constructor() {
		this.activeBank = 0;
		this.resolution = 1;         // index in core.RESOLUTION_STEPS
		this.speedSensitive = true;  // a fast turn gives larger steps
		this.enabled = true;         // "Use the Twister"
		this.connected = false;      // the Twister answered
		this.firmwareDate = 0;
		this.channel = core.DEFAULT_CHANNEL;

		this.position = grid(0);     // 0 to 1
		this.gate = grid(false);
		this.pushed = grid(false);   // the knob of the Twister is down
		this.knobs = [];
		for (let b = 0; b < BANKS; ++b) {
			this.knobs.push([]);
			for (let k = 0; k < KNOBS; ++k)
				this.knobs[b].push(defaultKnob(b));
		}

		this.cache = new core.Cache();
		this.resend = true;
		this.resendDelay = 0;
		this.keepAliveTimer = 1;
		this.healTimer = 0;
		this.healKnob = 0;

		// The device sets these functions to hear about changes. `source` is "twister", "live" or "panel".
		this.onPosition = function (bank, knob, source) {};
		this.onGate = function (bank, knob, source) {};
		this.onBank = function (source) {};
		this.onFirmware = function () {};
	}

	// ---- knobs ----

	defaultPosition(bank, knob) {
		return this.knobs[bank][knob].bipolar ? 0.5 : 0;
	}

	setPosition(bank, knob, value, source) {
		value = core.clampFloat(Number(value) || 0, 0, 1);
		if (value === this.position[bank][knob])
			return false;
		this.position[bank][knob] = value;
		this.onPosition(bank, knob, source);
		return true;
	}

	setGate(bank, knob, on, source) {
		on = !!on;
		if (on === this.gate[bank][knob])
			return false;
		this.gate[bank][knob] = on;
		this.onGate(bank, knob, source);
		return true;
	}

	// Steps from the Twister (above 0: to the right).
	turn(bank, knob, steps) {
		if (!steps)
			return;
		let size = 1 / core.RESOLUTION_STEPS[core.clampInt(this.resolution, 0, core.RESOLUTION_COUNT - 1)];
		if (this.knobs[bank][knob].action === core.PUSH_FINE && this.pushed[bank][knob])
			size *= core.FINE_FACTOR;
		this.setPosition(bank, knob, this.position[bank][knob] + steps * size, "twister");
	}

	// The knob of the Twister goes down or up.
	push(bank, knob, down) {
		down = !!down;
		const was = this.pushed[bank][knob];
		this.pushed[bank][knob] = down;
		const action = this.knobs[bank][knob].action;
		if (down && !was) {
			if (action === core.PUSH_TOGGLE)
				this.setGate(bank, knob, !this.gate[bank][knob], "twister");
			else if (action === core.PUSH_RESET)
				this.setPosition(bank, knob, this.defaultPosition(bank, knob), "twister");
		}
		if (action !== core.PUSH_TOGGLE)
			this.setGate(bank, knob, down, "twister");
	}

	// Text of the value of a knob: "64 %" or, for a bipolar knob, "+28 %".
	valueText(bank, knob) {
		const p = this.position[bank][knob];
		if (!this.knobs[bank][knob].bipolar)
			return Math.round(p * 100) + " %";
		const v = Math.round((p - 0.5) * 200);
		return (v > 0 ? "+" : "") + v + " %";
	}

	// The value for the parameter in Live that a knob (MAP_KNOB) or its gate (MAP_PUSH) controls:
	// 0 to 1, where 0 and 1 are the ends of the travel of that parameter.
	mapValue(type, bank, knob) {
		const k = this.knobs[bank][knob];
		if (type === MAP_PUSH)
			return (this.gate[bank][knob] ? k.pushMax : k.pushMin) / 100;
		return (k.min + (k.max - k.min) * this.position[bank][knob]) / 100;
	}

	// The value for a parameter that the knob modulates (Mod): the part of the travel of the parameter
	// that the knob adds to the value in Live, -1 to 1. A bipolar knob (the usual setting for Mod) adds
	// nothing at its centre, and the distance between "min" and "max" sets how much it adds at its two
	// ends (0 and 100: the full travel down and up). A unipolar knob adds from "min" (fully left) to
	// "max" (fully right).
	modValue(bank, knob) {
		const k = this.knobs[bank][knob];
		const p = this.position[bank][knob];
		if (k.bipolar)
			return (k.max - k.min) * (2 * p - 1) / 100;
		return (k.min + (k.max - k.min) * p) / 100;
	}

	// ---- banks ----

	selectBank(bank, source) {
		const old = this.activeBank;
		if (!Number.isInteger(bank) || bank < 0 || bank >= BANKS || bank === old)
			return false;
		// A knob that is pushed during the change must not stay "pushed" in the old bank.
		for (let k = 0; k < KNOBS; ++k) {
			if (this.pushed[old][k]) {
				this.pushed[old][k] = false;
				if (this.knobs[old][k].action !== core.PUSH_TOGGLE)
					this.setGate(old, k, false, source);
			}
		}
		this.activeBank = bank;
		this.resend = true;
		this.onBank(source);
		return true;
	}

	stepBank(direction, source) {
		const present = new Array(BANKS).fill(true);
		return this.selectBank(core.nextBank(present, this.activeBank, direction), source);
	}

	// ---- messages from the Twister ----

	receive(bytes) {
		if (!this.enabled)
			return;
		if (bytes.length > 3) {
			const date = core.identityDate(bytes);
			if (date > 0 && date !== this.firmwareDate) {
				this.firmwareDate = date;
				this.onFirmware();
			}
			return;
		}
		const e = core.decode(bytes);
		if (e.type === core.EVENT_NONE)
			return;
		// The user can change the system channel of the Twister. Use the channel that the Twister uses.
		this.channel = e.channel;
		const bank = this.activeBank;
		if (e.type === core.EVENT_TURN) {
			this.turn(bank, e.index, e.value);
		}
		else if (e.type === core.EVENT_PUSH) {
			this.push(bank, e.index, e.value !== 0);
		}
		else if (e.type === core.EVENT_SIDE && e.value) {
			if (e.index === core.SIDE_PREVIOUS_BANK)
				this.stepBank(-1, "twister");
			else if (e.index === core.SIDE_NEXT_BANK)
				this.stepBank(1, "twister");
			else if (e.index === core.SIDE_BOTTOM_LEFT || e.index === core.SIDE_BOTTOM_RIGHT)
				// The two bottom buttons together set native mode off (or on), and the Twister then
				// forgets its LED settings. Send all again a short time after one of them is pushed.
				this.resendDelay = 1.5;
		}
	}

	firmwareIsOld() {
		return this.firmwareDate > 0 && this.firmwareDate < core.MINIMUM_FIRMWARE_DATE;
	}

	// ---- messages to the Twister ----

	// What the Twister must show for one knob of the bank in use.
	show(knob) {
		const bank = this.activeBank;
		const k = this.knobs[bank][knob];
		return {
			style: k.style,
			detent: k.bipolar ? 1 : 0,
			detentColour: 127,
			colour: this.gate[bank][knob] ? k.pushColour : k.colour,
			speed: this.speedSensitive ? 1 : 0,
			maxStep: 0,
			position: core.ringPosition(this.position[bank][knob]),
		};
	}

	active() {
		return this.connected && this.enabled;
	}

	// Sends the differences between the model and what the Twister shows. `send` gets each message.
	sync(send) {
		if (!this.active())
			return;
		if (this.resend) {
			this.resend = false;
			this.cache.forgetAll();
		}
		const budget = {left: BUDGET};
		for (let k = 0; k < KNOBS; ++k)
			if (!this.cache.sync(k, this.show(k), this.channel, send, budget))
				break;
	}

	// Call this each 10 ms with the time since the last call (seconds).
	tick(seconds, send) {
		if (this.resendDelay > 0) {
			this.resendDelay -= seconds;
			if (this.resendDelay <= 0)
				this.resend = true;
		}
		if (!this.active())
			return;
		// "Native mode on" each second. It does nothing if the mode is on. If the Twister lost the mode
		// (a new connection, or the two bottom buttons), this sets it on again.
		this.keepAliveTimer += seconds;
		if (this.keepAliveTimer >= 1) {
			this.keepAliveTimer = 0;
			send(core.nativeModeMessage(true));
		}
		// Send the settings of one knob again each half second, also if nothing changed. If the Twister
		// lost its settings and the device did not see it, the LEDs are correct again after 8 seconds.
		this.healTimer += seconds;
		if (this.healTimer >= 0.5) {
			this.healTimer = 0;
			this.cache.forget(this.healKnob);
			this.healKnob = (this.healKnob + 1) % KNOBS;
		}
		this.sync(send);
	}

	// The Twister answered (true), or the connection is lost (false).
	setConnected(on) {
		on = !!on;
		if (on === this.connected)
			return;
		this.connected = on;
		this.resend = true;
		this.keepAliveTimer = 1;  // "native mode on" goes out in the next step
		if (!on)
			this.releaseAll();
	}

	// "Use the Twister" on or off. Off gives the Twister back to other programs.
	setEnabled(on, send) {
		on = !!on;
		if (on === this.enabled)
			return;
		if (!on && this.connected)
			send(core.nativeModeMessage(false));
		this.enabled = on;
		this.resend = true;
		this.keepAliveTimer = 1;
		if (!on)
			this.releaseAll();
	}

	// The device goes away: give the Twister back.
	shutdown(send) {
		if (this.active())
			send(core.nativeModeMessage(false));
		this.connected = false;
	}

	releaseAll() {
		for (let b = 0; b < BANKS; ++b)
			for (let k = 0; k < KNOBS; ++k)
				if (this.pushed[b][k]) {
					this.pushed[b][k] = false;
					if (this.knobs[b][k].action !== core.PUSH_TOGGLE)
						this.setGate(b, k, false, "twister");
				}
	}

	// ---- settings ----

	// Changes settings of one knob. `changes` has one or more of: colour, pushColour, style, bipolar,
	// action, name, min, max, pushMin, pushMax. Returns true if something changed.
	setKnob(bank, knob, changes) {
		const k = this.knobs[bank][knob];
		let changed = false;
		if (changes.colour !== undefined && !core.sameColour(k.colour, copyColour(changes.colour))) {
			k.colour = copyColour(changes.colour);
			changed = true;
		}
		if (changes.pushColour !== undefined && !core.sameColour(k.pushColour, copyColour(changes.pushColour))) {
			k.pushColour = copyColour(changes.pushColour);
			changed = true;
		}
		if (changes.style !== undefined) {
			const style = core.clampInt(Math.round(Number(changes.style)) || 0, 0, core.STYLE_COUNT - 1);
			if (style !== k.style) {
				k.style = style;
				changed = true;
			}
		}
		if (changes.bipolar !== undefined && !!changes.bipolar !== k.bipolar) {
			k.bipolar = !!changes.bipolar;
			changed = true;
		}
		if (changes.action !== undefined) {
			const action = core.clampInt(Math.round(Number(changes.action)) || 0, 0, core.ACTION_COUNT - 1);
			if (action !== k.action) {
				k.action = action;
				changed = true;
				// A gate that a toggle left on must not stay on with a different action.
				if (action !== core.PUSH_TOGGLE)
					this.setGate(bank, knob, this.pushed[bank][knob], "panel");
			}
		}
		if (changes.name !== undefined) {
			const name = cleanName(changes.name);
			if (name !== k.name) {
				k.name = name;
				changed = true;
			}
		}
		for (const key of ["min", "max", "pushMin", "pushMax"]) {
			if (changes[key] !== undefined && percent(changes[key]) !== k[key]) {
				k[key] = percent(changes[key]);
				changed = true;
			}
		}
		return changed;
	}

	// Copies the settings of a knob to other knobs of its bank. The names and the ranges of the
	// mappings do not change.
	copyKnob(bank, knob, group) {
		let changed = false;
		const from = this.knobs[bank][knob];
		for (let i = 0; i < KNOBS; ++i) {
			if (i === knob || (group === COPY_ROW && Math.floor(i / 4) !== Math.floor(knob / 4))
					|| (group === COPY_COLUMN && i % 4 !== knob % 4))
				continue;
			if (this.setKnob(bank, i, {colour: from.colour, pushColour: from.pushColour, style: from.style,
					bipolar: from.bipolar, action: from.action}))
				changed = true;
		}
		return changed;
	}

	// The settings of the knobs of a bank go back to the defaults, with the colour of the bank.
	// The positions of the knobs do not change.
	resetBank(bank) {
		let changed = false;
		for (let k = 0; k < KNOBS; ++k) {
			const d = defaultKnob(bank);
			if (this.setKnob(bank, k, d))
				changed = true;
		}
		return changed;
	}

	// ---- lists for the Live Set ----

	// The settings of the knobs of one bank as a list of numbers.
	bankToList(bank) {
		const list = [BANK_LIST_VERSION];
		for (let k = 0; k < KNOBS; ++k) {
			const s = this.knobs[bank][k];
			list.push(s.colour.r, s.colour.g, s.colour.b, s.pushColour.r, s.pushColour.g, s.pushColour.b,
				s.style, s.bipolar ? 1 : 0, s.action);
			for (let i = 0; i < core.NAME_LENGTH; ++i)
				list.push(i < s.name.length ? s.name.charCodeAt(i) : 0);
			list.push(s.min, s.max, s.pushMin, s.pushMax);
		}
		return list;
	}

	// Reads a list from bankToList(). The single 0 of a list that was never saved gives the defaults
	// (Live sends it for a new device, and for an undo of the first change). Other lists that are not
	// correct are ignored. Returns true if a setting changed.
	bankFromList(bank, list) {
		if (isEmptyList(list))
			return this.resetBank(bank);
		if (!Array.isArray(list))
			return false;
		const version = Number(list[0]);
		const size = version === 1 ? KNOB_LIST_SIZE_1 : version === 3 ? KNOB_LIST_SIZE_3 : KNOB_LIST_SIZE;
		if (!(version === 1 && list.length === BANK_LIST_SIZE_1) && !(version === 2 && list.length === BANK_LIST_SIZE)
				&& !(version === 3 && list.length === BANK_LIST_SIZE_3))
			return false;
		let changed = false;
		for (let k = 0; k < KNOBS; ++k) {
			const a = list.slice(1 + k * size, 1 + (k + 1) * size).map(Number);
			if (version === 1)
				a.push(0, 100, 0, 100);
			let name = "";
			for (let i = 0; i < core.NAME_LENGTH; ++i)
				if (a[9 + i] >= 32 && a[9 + i] <= 126)
					name += String.fromCharCode(a[9 + i]);
			if (this.setKnob(bank, k, {
				colour: core.rgb(a[0], a[1], a[2]),
				pushColour: core.rgb(a[3], a[4], a[5]),
				style: a[6],
				bipolar: a[7] !== 0,
				action: a[8],
				name: name,
				min: a[17],
				max: a[18],
				pushMin: a[19],
				pushMax: a[20],
			}))
				changed = true;
		}
		return changed;
	}

	// The settings of the device as a list of numbers.
	deviceToList() {
		return [DEVICE_LIST_VERSION, this.resolution, this.speedSensitive ? 1 : 0, this.enabled ? 1 : 0];
	}

	// Reads a list from deviceToList(). A single 0 gives the defaults. `send` is necessary because "Use the Twister" can change.
	// Returns true if a setting changed.
	deviceFromList(list, send) {
		if (isEmptyList(list))
			list = [DEVICE_LIST_VERSION, 1, 1, 1];  // the defaults
		if (!Array.isArray(list) || list.length !== DEVICE_LIST_SIZE || Number(list[0]) !== DEVICE_LIST_VERSION)
			return false;
		let changed = false;
		const resolution = core.clampInt(Math.round(Number(list[1])) || 0, 0, core.RESOLUTION_COUNT - 1);
		if (resolution !== this.resolution) {
			this.resolution = resolution;
			changed = true;
		}
		const speed = Number(list[2]) !== 0;
		if (speed !== this.speedSensitive) {
			this.speedSensitive = speed;
			changed = true;
		}
		const enabled = Number(list[3]) !== 0;
		if (enabled !== this.enabled) {
			this.setEnabled(enabled, send);
			changed = true;
		}
		return changed;
	}
}

module.exports = {
	Model, defaultKnob, cleanName,
	COPY_ALL, COPY_ROW, COPY_COLUMN, BUDGET, MAP_KNOB, MAP_PUSH,
	BANK_LIST_VERSION, BANK_LIST_SIZE, BANK_LIST_SIZE_1, BANK_LIST_SIZE_3, KNOB_LIST_SIZE, DEVICE_LIST_VERSION, DEVICE_LIST_SIZE,
};
