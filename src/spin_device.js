// Spin for Live: the script of the device (a v8ui object).
//
// It draws the face (16 knobs of the bank in use) and the settings of the selected knob, and it connects
// three things:
//   - the model (spin_model.js): four banks, the settings, what a turn and a push do;
//   - Live: 64 knob parameters, 64 push parameters and the lists that hold the settings;
//   - the Twister, through Live's "MaxForLive" control surface;
//   - the maps: each knob and each push can control one parameter of Live (128 live.remote~ objects,
//     and 64 live.modulate~ objects for the knobs that add to a parameter: Mod).
//
// Inlet 0: live.thisdevice, the parameters, the controls of the settings, the maps, test commands.
// Inlet 1: the output of live.object (the control surface).
// Outlet 0: messages to live.object. Outlet 1: "id n" for live.object.
//
// Rule for Live's undo list (tested in Live 13): each change of a stored parameter is an undo step,
// but changes of the same parameter one after the other are one step. So a knob value goes to its
// Live parameter when the knob stops, not for each step of the turn.

autowatch = 1;
inlets = 2;
outlets = 2;

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

const core = require("spin_core.js");
const spin = require("spin_model.js");

const KNOBS = core.KNOBS;
const BANKS = core.BANKS;

// Test log. An empty path gives no log file. build.py sets an empty path in the release build.
const LOG_PATH = "/Users/robschoen/Dropbox/CC/Racks/spin-live/log.txt";

// ---------------------------------------------------------------------------
// Layout (pixels). build.py puts the Live controls at the same places.
// ---------------------------------------------------------------------------

const WIDTH = 560, HEIGHT = 169;
const GRID_X = 4, GRID_Y = 20, CELL_W = 76, CELL_H = 37;
const STRIP_X = 314;
const BANK_X = 46, BANK_W = 25, BANK_STEP = 27;           // bank buttons (Live controls) in the header
// Rows of the strip (top of each row).
const ROW_NAME = 19, ROW_RING = 38, ROW_MAP_KNOB = 56, ROW_PUSH = 74, ROW_MAP_PUSH = 92, ROW_COLOUR = 110, ROW_STEPS = 149;
// The two colour boxes ("Knob" and "Pushed"). A click opens the palette.
const TARGET_X = STRIP_X + 36, TARGET_W = 80, TARGET_H = 15, TARGET_STEP = 84;
// The palette. It opens on the face, left of the strip: the Live controls of the strip are always in
// front of this script's picture, so the palette can not open on the strip.
const SWATCH_COLUMNS = 12, SWATCH_ROWS = 3;
const SWATCH_W = 15, SWATCH_H = 14;
const PALETTE_W = SWATCH_COLUMNS * SWATCH_W + 12, PALETTE_H = 88;
const PALETTE_X = STRIP_X - 5 - PALETTE_W, PALETTE_Y = HEIGHT - 5 - PALETTE_H;
const SWATCH_X = PALETTE_X + 6, SWATCH_Y = PALETTE_Y + 19;
const BANK_SWATCH_Y = SWATCH_Y + SWATCH_ROWS * SWATCH_H + 5;

// The same colours as the swatches of Spin in Rack.
function swatchColour(row, column) {
	if (row === 0)
		return core.fromHsv(column / SWATCH_COLUMNS, 1, 1);      // strong colours
	if (row === 1)
		return core.fromHsv(column / SWATCH_COLUMNS, 0.55, 1);   // light colours
	if (column === 0)
		return core.COLOUR_WHITE;
	if (column === 1)
		return core.COLOUR_OFF;
	return core.fromHsv((column - 2) / 10, 1, 0.3);              // dim colours
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const model = new spin.Model();
let selected = 0;          // the knob whose settings the strip shows (in the bank in use)
let palette = -1;          // the open palette. -1: closed. 0: colour of the knob. 1: colour while the gate is on.
let status = "start";      // start, surface, waiting, ok, old, off, other
let helpOpen = false;      // the text that explains the status is open
let started = false;

let knobObjects = null;    // [bank][knob] live.numbox
let gateObjects = null;    // [bank][knob] live.toggle
let blobObjects = null;    // [bank] pattr, and [4] the pattr of the device settings
let ui = {};               // the controls of the settings

// The maps. A slot is one object that can hold a parameter of Live: type * 64 + bank * 16 + knob.
// Remote: the knob or the push sets the value of the parameter (live.remote~). Mod: the knob adds to the
// value that the parameter has in Live (live.modulate~). A knob has a slot of each type, and not more
// than one of the two holds a parameter.
const SLOT_KNOB = spin.MAP_KNOB, SLOT_PUSH = spin.MAP_PUSH, SLOT_MOD = 2;
const MAP_SLOTS = 3 * BANKS * KNOBS;
const mapId = new Array(MAP_SLOTS).fill(0);      // id of the Live parameter, or 0
const mapName = new Array(MAP_SLOTS).fill("");   // its name
let remoteObjects = null;  // [slot] live.remote~ or live.modulate~
let mapIdsObject = null;   // route: "<slot> id <n>" goes to the right inlet of the object of the slot
let pickerObject = null;   // live.map: waits for a click on a parameter in Live
let picking = -1;          // the slot that waits for a click, or -1

// Knob values that wait to go to their Live parameter: time of the last change, or 0.
const dirty = [];
for (let b = 0; b < BANKS; ++b)
	dirty.push(new Array(KNOBS).fill(0));
const COMMIT_DELAY = 300;  // ms with no change before the value goes to Live

// ---------------------------------------------------------------------------
// Log
// ---------------------------------------------------------------------------

let logLines = [];
const startTime = Date.now();
function log(text) {
	if (LOG_PATH)
		logLines.push(("       " + (Date.now() - startTime)).slice(-8) + " ms  " + text);
}
const logTask = new Task(function () {
	if (!logLines.length)
		return;
	try {
		const f = new File(LOG_PATH, "write", "TEXT");
		if (f.isopen) {
			f.position = f.eof;
			for (const line of logLines)
				f.writeline(line);
			f.close();
		}
	}
	catch (error) {
		post("Spin: log error " + error + "\n");
	}
	logLines = [];
}, this);
logTask.interval = 300;
if (LOG_PATH)
	logTask.repeat();
log("script loaded");

// ---------------------------------------------------------------------------
// The Twister
// ---------------------------------------------------------------------------

let surface = null;        // LiveAPI of the "MaxForLive" control surface
let watches = [];
let misses = 0;
let sentCount = 0;

function send(bytes) {
	++sentCount;
	outlet(0, ["call", "send_midi"].concat(bytes));
}

// Only one Spin device can use the Twister: two devices would each set the rings and the colours.
// All Max for Live devices in Live share this object. The device that uses the Twister writes its
// name and the time here, again and again. A different device waits until that time is old (the
// first device was deleted, or its "Use Twister" is off).
const shared = new Global("entangled_particles_spin_for_live");
const instanceName = Date.now().toString(36) + Math.random().toString(36).slice(2);
const CLAIM_TIME = 3000;   // ms
function claimTwister() {
	const now = Date.now();
	if (shared.owner && shared.owner !== instanceName && now - (shared.time || 0) < CLAIM_TIME)
		return false;
	shared.owner = instanceName;
	shared.time = now;
	return true;
}
function keepClaim() {
	if (shared.owner === instanceName)
		shared.time = Date.now();
}
function releaseClaim() {
	if (shared.owner === instanceName) {
		shared.owner = "";
		shared.time = 0;
	}
}

function findSurface() {
	for (let i = 0; i < 8; ++i) {
		const api = new LiveAPI("control_surfaces " + i);
		if (api && api.id != 0 && api.type == "MaxForLive")
			return i;
	}
	return -1;
}

function valueCallback() {
	// Nothing. The values come as "received_midi" from live.object. But Live sends the messages of a
	// control to the device only while something observes its value, so this function must exist.
}

// Finds the control surface and asks for the messages of the Twister. Returns true if it is found.
function connectSurface() {
	const slot = findSurface();
	if (slot < 0) {
		surface = null;
		return false;
	}
	surface = new LiveAPI(function () {}, "control_surfaces " + slot);
	outlet(1, "id", Number(surface.id));
	const names = String(surface.call("get_control_names"));
	const controls = [];
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_turn_" + i, core.CC_TURN + i]);
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_push_" + i, core.CC_PUSH + i]);
	for (let i = 0; i < core.SIDE_BUTTONS; ++i)
		controls.push(["spin_side_" + i, core.CC_SIDE + i]);
	const statusByte = 0xb0 | core.DEFAULT_CHANNEL;
	watches = [];
	let observed = 0;
	for (const c of controls) {
		try {
			if (names.indexOf(c[0]) < 0)
				surface.call("register_midi_control", c[0], statusByte, c[1]);
			const found = surface.call("get_control", c[0]);
			surface.call("grab_control", c[0]);
			const watch = new LiveAPI(valueCallback, "id " + found[1]);
			watch.property = "value";
			watches.push(watch);
			++observed;
		}
		catch (error) {
			log("control " + c[0] + ": " + error);
		}
	}
	outlet(0, "call", "release_midi");
	outlet(0, "call", "grab_midi");
	log("control surface in slot " + slot + ", " + observed + " of " + controls.length + " controls observed");
	return true;
}

function releaseSurface() {
	if (surface)
		outlet(0, "call", "release_midi");
	watches = [];
	surface = null;
}

// Asks the Twister "who are you" again and again. The answer shows that the Twister is there. Two
// questions with no answer: the connection is lost.
const askTask = new Task(function () {
	if (!model.enabled) {
		stopTwister("off");
		return;
	}
	if (!claimTwister()) {
		stopTwister("other");
		return;
	}
	if (!surface && !connectSurface()) {
		setStatus("surface");
		return;
	}
	outlet(0, ["call", "send_receive_sysex"].concat(core.identityRequestMessage(), ["timeout", 1.0]));
}, this);
askTask.interval = 2000;

function identityAnswer(bytes) {
	misses = 0;
	model.receive(bytes);
	if (!model.connected) {
		log("the Twister answered, firmware " + model.firmwareDate);
		model.setConnected(true);
	}
	setStatus(model.firmwareIsOld() ? "old" : "ok");
	askTask.interval = 5000;
}

function identityTimeout() {
	if (++misses < 2)
		return;
	if (model.connected) {
		log("no answer from the Twister");
		model.setConnected(false);
	}
	setStatus("waiting");
	askTask.interval = 2000;
	// The user can change the control surfaces in Live's settings. Look for the control surface again.
	if (misses % 5 === 0) {
		releaseSurface();
		connectSurface();
	}
}

// This device does not use the Twister now ("Use Twister" is off, or a different Spin device has it).
function stopTwister(why) {
	if (surface) {
		if (model.active())
			send(core.nativeModeMessage(false));
		releaseSurface();
	}
	if (model.connected)
		model.setConnected(false);
	if (why === "off")
		releaseClaim();
	misses = 0;
	askTask.interval = 2000;
	setStatus(why);
}

function setStatus(text) {
	if (text === status)
		return;
	status = text;
	log("status: " + text);
	// These conditions need an action of the user: the text that explains them opens by itself.
	helpOpen = text === "surface" || text === "old" || text === "other";
	if (helpOpen)
		palette = -1;
	mgraphics.redraw();
}

// From live.object (inlet 1).
function received_midi() {
	model.receive(arrayfromargs(arguments).map(Number));
	model.sync(send);
}
function send_receive_sysex() {
	const a = arrayfromargs(arguments);
	if (a.length && Number(a[0]) === 0xf0)
		identityAnswer(a.map(Number));
	else
		identityTimeout();
}

// ---------------------------------------------------------------------------
// The model and Live
// ---------------------------------------------------------------------------

model.onPosition = function (bank, knob, source) {
	// A value from Live is in its parameter already. A value from the Twister or from the panel goes
	// to the parameter when the knob stops.
	dirty[bank][knob] = source === "live" ? 0 : Date.now();
	sendMapValue(slotOf(SLOT_KNOB, bank, knob));
	sendMapValue(slotOf(SLOT_MOD, bank, knob));
	if (bank === model.activeBank)
		mgraphics.redraw();
};
model.onGate = function (bank, knob, source) {
	// Only a toggle is saved. The gate of the other actions is on only while the knob is pushed.
	if (source !== "live" && gateObjects && model.knobs[bank][knob].action === core.PUSH_TOGGLE)
		gateObjects[bank][knob].message("set", model.gate[bank][knob] ? 1 : 0);
	sendMapValue(slotOf(SLOT_PUSH, bank, knob));
	if (bank === model.activeBank)
		mgraphics.redraw();
};
model.onBank = function (source) {
	log("bank " + (model.activeBank + 1) + " (" + source + ")");
	cancelPick();
	palette = -1;
	refreshStrip();
	mgraphics.redraw();
};
model.onFirmware = function () {
	mgraphics.redraw();
};

function commit(bank, knob) {
	dirty[bank][knob] = 0;
	if (knobObjects)
		knobObjects[bank][knob].message("set", model.position[bank][knob] * 100);
}

let lastTick = Date.now();
const tickTask = new Task(function () {
	const now = Date.now();
	const seconds = Math.min(0.1, (now - lastTick) / 1000);
	lastTick = now;
	keepClaim();
	model.tick(seconds, send);
	for (let b = 0; b < BANKS; ++b)
		for (let k = 0; k < KNOBS; ++k)
			if (dirty[b][k] && now - dirty[b][k] >= COMMIT_DELAY && !(drag && drag.bank === b && drag.knob === k))
				commit(b, k);
}, this);
tickTask.interval = 10;

// From the knob parameters: "knob <0 to 63> <0 to 100>". Live sends this when a Live Set loads, for
// automation, and for undo.
function knob(index, value) {
	const b = Math.floor(index / KNOBS), k = index % KNOBS;
	if (b < 0 || b >= BANKS)
		return;
	model.setPosition(b, k, value / 100, "live");
	model.sync(send);
}
// From the push parameters: "gate <0 to 63> <0 or 1>".
function gate(index, value) {
	const b = Math.floor(index / KNOBS), k = index % KNOBS;
	if (b < 0 || b >= BANKS)
		return;
	model.setGate(b, k, value !== 0, "live");
	model.sync(send);
}
// From a bank button: "bankbutton <0 to 3>".
function bankbutton(bank) {
	model.selectBank(bank, "panel");
	model.sync(send);
}
// From the lists that hold the settings: "blob <0 to 3> <list>" for a bank, "blob 4 <list>" for the device.
function blob() {
	const a = arrayfromargs(arguments);
	const which = a[0];
	const list = a.slice(1).map(Number);
	let changed = false;
	if (which >= 0 && which < BANKS)
		changed = model.bankFromList(which, list);
	else if (which === BANKS) {
		changed = model.deviceFromList(list, send);
		if (changed && started)
			useChanged();
	}
	if (changed) {
		log("settings loaded: " + (which < BANKS ? "bank " + (which + 1) : "device"));
		// The ranges of the maps are settings. The parameters in Live must follow them.
		if (which < BANKS)
			sendBankMapValues(which);
		refreshStrip();
		mgraphics.redraw();
	}
}

function saveBank(bank) {
	if (blobObjects)
		blobObjects[bank].message(model.bankToList(bank));
}
function saveDevice() {
	if (blobObjects)
		blobObjects[BANKS].message(model.deviceToList());
}

// ---------------------------------------------------------------------------
// The settings strip
// ---------------------------------------------------------------------------

// Shows the settings of the selected knob in the controls. "set" changes a control with no output.
function refreshStrip() {
	if (!started)
		return;
	const bank = model.activeBank;
	const k = model.knobs[bank][selected];
	// The words go as separate items. One item with a space gets quotes in the text box.
	ui.name.message.apply(ui.name, ["set"].concat(k.name.length ? k.name.split(" ") : []));
	ui.style.message("set", k.style);
	ui.bipolar.message("set", k.bipolar ? 1 : 0);
	ui.action.message("set", k.action);
	ui.copy.message("set", 0);
	ui.resolution.message("set", model.resolution);
	ui.speed.message("set", model.speedSensitive ? 1 : 0);
	ui.use.message("set", model.enabled ? 1 : 0);
	// The maps: the button shows the name of the parameter.
	const parts = [["knob", knobSlot(bank, selected), k.min, k.max], ["push", slotOf(SLOT_PUSH, bank, selected), k.pushMin, k.pushMax]];
	for (const part of parts) {
		const slot = part[1];
		const mapped = mapId[slot] !== 0;
		const button = ui["map" + part[0]];
		button.message("text", mapped ? shortName(mapName[slot] || "Mapped", 14) : "Map");
		button.message("set", picking === slot ? 1 : 0);
		ui["unmap" + part[0]].message("hidden", mapped ? 0 : 1);
		ui["min" + part[0]].message("set", part[2]);
		ui["max" + part[0]].message("set", part[3]);
	}
	// Mod / Remote shows only for a knob with a map: a knob with no map has no mode.
	ui.modeknob.message("set", slotType(parts[0][1]) === SLOT_MOD ? 1 : 0);
	ui.modeknob.message("hidden", mapId[parts[0][1]] ? 0 : 1);
}

function shortName(name, length) {
	return name.length > length ? name.slice(0, length - 1) + "\u2026" : name;
}

// Selects the knob whose settings the strip shows.
function selectKnob(knob) {
	if (knob === selected)
		return;
	cancelPick();
	selected = knob;
	refreshStrip();
}

// From a control of the settings: "setting <name> <value...>".
function setting() {
	// Live sends the values of the controls when the device loads. They are not settings.
	if (!started)
		return;
	const a = arrayfromargs(arguments);
	const name = a[0];
	const bank = model.activeBank;
	let changed = false;
	if (name === "name") {
		// textedit sends "text" and then the words.
		const words = a.slice(1);
		if (words[0] === "text")
			words.shift();
		changed = model.setKnob(bank, selected, {name: words.join(" ")});
		refreshStrip();
	}
	else if (name === "style")
		changed = model.setKnob(bank, selected, {style: a[1]});
	else if (name === "bipolar")
		changed = model.setKnob(bank, selected, {bipolar: a[1] !== 0});
	else if (name === "action")
		changed = model.setKnob(bank, selected, {action: a[1]});
	else if (name === "copy") {
		if (a[1] === 1)
			changed = model.copyKnob(bank, selected, spin.COPY_ROW);
		else if (a[1] === 2)
			changed = model.copyKnob(bank, selected, spin.COPY_COLUMN);
		else if (a[1] === 3)
			changed = model.copyKnob(bank, selected, spin.COPY_ALL);
		ui.copy.message("set", 0);
	}
	else if (name === "resolution") {
		const value = core.clampInt(a[1], 0, core.RESOLUTION_COUNT - 1);
		if (value !== model.resolution) {
			model.resolution = value;
			saveDevice();
		}
	}
	else if (name === "speed") {
		if ((a[1] !== 0) !== model.speedSensitive) {
			model.speedSensitive = a[1] !== 0;
			saveDevice();
		}
	}
	else if (name === "mapknob" || name === "mappush") {
		// The Map button. On: wait for a click on a parameter in Live. Off: stop waiting.
		const slot = name === "mapknob" ? knobSlot(bank, selected) : slotOf(SLOT_PUSH, bank, selected);
		if (a[1] !== 0)
			startPick(slot);
		else if (picking === slot)
			cancelPick();
	}
	else if (name === "unmapknob") {
		setMap(slotOf(SLOT_KNOB, bank, selected), 0, true);
		setMap(slotOf(SLOT_MOD, bank, selected), 0, true);
		refreshStrip();
	}
	else if (name === "unmappush") {
		setMap(slotOf(SLOT_PUSH, bank, selected), 0, true);
		refreshStrip();
	}
	else if (name === "modeknob") {
		// Mod / Remote: the map of the knob goes to the object of the other type.
		const from = knobSlot(bank, selected);
		const to = slotOf(a[1] !== 0 ? SLOT_MOD : SLOT_KNOB, bank, selected);
		if (mapId[from] && from !== to) {
			if (picking === from)
				cancelPick();
			changed = userMap(to, mapId[from]);
		}
		refreshStrip();
	}
	else if (name === "use") {
		if ((a[1] !== 0) !== model.enabled) {
			model.setEnabled(a[1] !== 0, send);
			saveDevice();
			useChanged();
		}
	}
	else if (name === "minknob" || name === "maxknob" || name === "minpush" || name === "maxpush") {
		const change = {};
		change[{minknob: "min", maxknob: "max", minpush: "pushMin", maxpush: "pushMax"}[name]] = a[1];
		changed = model.setKnob(bank, selected, change);
		for (const type of name.slice(3) === "knob" ? [SLOT_KNOB, SLOT_MOD] : [SLOT_PUSH])
			sendMapValue(slotOf(type, bank, selected));
	}
	if (changed)
		saveBank(bank);
	model.sync(send);
	mgraphics.redraw();
}

function setColour(colour) {
	const bank = model.activeBank;
	const change = palette === 1 ? {pushColour: colour} : {colour: colour};
	if (model.setKnob(bank, selected, change))
		saveBank(bank);
	model.sync(send);
	mgraphics.redraw();
}

// "Use Twister" changed (the switch, a loaded Live Set, or an undo in Live).
function useChanged() {
	if (!model.enabled)
		stopTwister("off");
	else {
		// Ask for the Twister now, not at the next question.
		setStatus("waiting");
		askTask.cancel();
		askTask.interval = 2000;
		askTask.repeat();
	}
	refreshStrip();
}

// ---------------------------------------------------------------------------
// The maps
// ---------------------------------------------------------------------------

function slotOf(type, bank, knob) {
	return (type * BANKS + bank) * KNOBS + knob;
}
function slotType(slot) {
	return Math.floor(slot / (BANKS * KNOBS));
}
// The slot that a knob uses: the slot that holds a parameter. A knob with no parameter: the Mod slot,
// because a new map starts in Mod.
function knobSlot(bank, knob) {
	const remote = slotOf(SLOT_KNOB, bank, knob);
	return mapId[remote] ? remote : slotOf(SLOT_MOD, bank, knob);
}
function slotText(slot) {
	return ["knob ", "push ", "knob (Mod) "][slotType(slot)] + (Math.floor(slot / KNOBS) % BANKS + 1) + "/" + (slot % KNOBS + 1);
}

// Sends the value of a knob or a push to its parameter in Live. Remote: 0 to 1 is the full range of
// the parameter. Mod: -1 to 1 is the part of the range that the knob adds.
// nudge: sends a value that is a little different (see lateValueTask).
function sendMapValue(slot, nudge) {
	if (!remoteObjects || !mapId[slot])
		return;
	const type = slotType(slot), bank = Math.floor(slot / KNOBS) % BANKS, knob = slot % KNOBS;
	const value = type === SLOT_MOD ? model.modValue(bank, knob) : model.mapValue(type, bank, knob);
	if (nudge)
		remoteObjects[slot].message(value > 0.5 ? value - 0.01 : value + 0.01);
	else
		remoteObjects[slot].message(value);
}
function sendBankMapValues(bank) {
	for (let k = 0; k < KNOBS; ++k) {
		for (const type of [SLOT_KNOB, SLOT_PUSH, SLOT_MOD])
			sendMapValue(slotOf(type, bank, k));
	}
}

// When Live gives a map back (undo), the parameter does not have the value of its knob. But
// live.remote~ ignores a value that is the same as its last value (tested in Live 13). So a value that
// is a little different goes first, and the correct value goes a moment later.
const lateValues = new Set();
const lateFinal = new Set();
const lateValueTask = new Task(function () {
	for (const slot of lateFinal)
		sendMapValue(slot);
	lateFinal.clear();
	for (const slot of lateValues) {
		sendMapValue(slot, true);
		lateFinal.add(slot);
	}
	lateValues.clear();
	if (lateFinal.size)
		lateValueTask.schedule(40);
}, this);

// The name of a parameter of Live, with the name of its device: "Pitch" of the device "Pitch".
function parameterName(id) {
	if (!id)
		return "";
	try {
		const api = new LiveAPI("id " + id);
		if (!api || api.id == 0)
			return "";
		return [].concat(api.get("name")).join(" ");
	}
	catch (error) {
		return "";
	}
}

// Gives a slot its parameter (id 0: none). tell: the live.remote~ object does not know it yet.
function setMap(slot, id, tell) {
	id = Number(id) || 0;
	if (tell && id)
		// One parameter can have one map. A new map takes the parameter from the old map.
		for (let other = 0; other < MAP_SLOTS; ++other)
			if (other !== slot && mapId[other] === id)
				setMap(other, 0, true);
	const changed = id !== mapId[slot];
	mapId[slot] = id;
	if (changed)
		mapName[slot] = parameterName(id);
	if (tell && mapIdsObject)
		mapIdsObject.message(slot, "id", id);
	if (!changed)
		return;
	log("map " + slotText(slot) + ": " + (id ? "id " + id + " \"" + mapName[slot] + "\"" : "none"));
	sendMapValue(slot);
	// Live does not take the value while it reports a new map (after an undo). So the value goes again
	// a moment later.
	if (id) {
		lateValues.add(slot);
		lateValueTask.schedule(30);
	}
	refreshStrip();
	mgraphics.redraw();
}

// The place of a knob (0 to 1) that gives a parameter of Live the value that it has now. null: not known.
function positionOfParameter(id, settings) {
	try {
		const api = new LiveAPI("id " + id);
		const value = Number([].concat(api.get("value"))[0]);
		const low = Number([].concat(api.get("min"))[0]), high = Number([].concat(api.get("max"))[0]);
		if (!(high > low) || settings.max === settings.min || !isFinite(value))
			return null;
		const percent = 100 * (value - low) / (high - low);
		return Math.min(1, Math.max(0, (percent - settings.min) / (settings.max - settings.min)));
	}
	catch (error) {
		return null;
	}
}

// A map that the user makes (a click on a control in Live, or the switch Mod / Remote), for a knob or
// a push. For a knob, the ring follows the type of the map, and the control in Live does not jump:
//   Mod: the knob becomes bipolar and goes to its centre, where it adds nothing.
//   Remote: the knob becomes unipolar and goes to the value that the control has now.
// (The user can set Unipolar / Bipolar again after this, for example Bipolar for a pan control in Remote.)
// Returns true if a setting of the knob changed.
function userMap(slot, id) {
	const type = slotType(slot), bank = Math.floor(slot / KNOBS) % BANKS, knob = slot % KNOBS;
	if (type === SLOT_PUSH) {
		setMap(slot, id, true);
		return false;
	}
	const k = model.knobs[bank][knob];
	// With Mod, Live gives the value of the control with nothing added: that is the value to take.
	const position = type === SLOT_MOD ? 0.5 : positionOfParameter(id, k);
	// The old map of the knob goes away first, so the old control does not move when the knob moves.
	setMap(slotOf(SLOT_KNOB, bank, knob), 0, true);
	setMap(slotOf(SLOT_MOD, bank, knob), 0, true);
	const changed = model.setKnob(bank, knob, {bipolar: type === SLOT_MOD});
	if (position !== null) {
		model.setPosition(bank, knob, position, "panel");
		commit(bank, knob);
	}
	setMap(slot, id, true);
	model.sync(send);
	return changed;
}

// From a live.remote~ object: "mapreport <slot> id <n>" (its parameter, also after an undo in Live or
// when the parameter is deleted) and "mapreport <slot> mapped <0 or 1>".
function mapreport(slot, what, value) {
	if (slot < 0 || slot >= MAP_SLOTS)
		return;
	if (what !== "id" || (Number(value) || 0) !== mapId[slot])
		log("map " + slotText(slot) + ": report " + what + " " + value);
	if (what === "id")
		setMap(slot, value, false);
	else if (what === "mapped" && !value && mapId[slot]) {
		log("map " + slotText(slot) + ": Live did not accept id " + mapId[slot]);
		askMapTask.schedule(50);
	}
}

// Asks all live.remote~ objects for their parameter. The answers come to mapreport.
function askMaps() {
	if (remoteObjects)
		for (let slot = 0; slot < MAP_SLOTS; ++slot)
			remoteObjects[slot].message("getid");
}
const askMapTask = new Task(askMaps, this);

// The Map button: the next click on a parameter in Live makes the map.
function startPick(slot) {
	if (!pickerObject)
		return;
	if (picking >= 0 && picking !== slot)
		cancelPick();
	picking = slot;
	pickEndTask.cancel();
	log("map " + slotText(slot) + ": waiting for a click in Live");
	pickerObject.message("mapping", 1);
}
function cancelPick() {
	if (picking < 0)
		return;
	picking = -1;
	pickEndTask.cancel();
	if (pickerObject)
		pickerObject.message("mapping", 0);
	refreshStrip();
}
// live.map says "not waiting" and gives the parameter in the same moment, in an order that this
// script does not know. So the end of the wait comes a moment later.
const pickEndTask = new Task(function () {
	if (picking >= 0) {
		log("map " + slotText(picking) + ": no parameter");
		picking = -1;
		refreshStrip();
	}
}, this);
// live.map keeps the last parameter. It must forget it, or the next click on the same parameter gives nothing.
const pickClearTask = new Task(function () {
	if (pickerObject && picking < 0)
		pickerObject.message("unmap");
}, this);

// From live.map: "pick id id <n>", "pick name <name>", "pick mapping <0 or 1>".
function pick() {
	const a = arrayfromargs(arguments);
	log("live.map: " + a.join(" "));
	if (a[0] === "id") {
		const id = Number(a[a.length - 1]) || 0;
		if (picking >= 0 && id) {
			const slot = picking;
			picking = -1;
			pickEndTask.cancel();
			if (userMap(slot, id))
				saveBank(Math.floor(slot / KNOBS) % BANKS);
			refreshStrip();
			mgraphics.redraw();
			pickClearTask.schedule(100);
		}
	}
	else if (a[0] === "mapping") {
		if (!a[1] && picking >= 0)
			pickEndTask.schedule(150);
	}
}

// ---------------------------------------------------------------------------
// Start and end
// ---------------------------------------------------------------------------

// From live.thisdevice: the device is ready.
function bang() {
	if (started)
		return;
	const p = this.patcher;
	knobObjects = [];
	gateObjects = [];
	blobObjects = [];
	for (let b = 0; b < BANKS; ++b) {
		knobObjects.push([]);
		gateObjects.push([]);
		for (let k = 0; k < KNOBS; ++k) {
			knobObjects[b].push(p.getnamed("kv_" + b + "_" + k));
			gateObjects[b].push(p.getnamed("gt_" + b + "_" + k));
		}
		blobObjects.push(p.getnamed("sb_" + b));
	}
	blobObjects.push(p.getnamed("sd"));
	for (const name of ["name", "style", "bipolar", "action", "copy", "resolution", "speed", "use",
		"mapknob", "unmapknob", "modeknob", "minknob", "maxknob", "mappush", "unmappush", "minpush", "maxpush"])
		ui[name] = p.getnamed("ui_" + name);
	remoteObjects = [];
	for (let slot = 0; slot < MAP_SLOTS; ++slot)
		remoteObjects.push(p.getnamed("rm_" + slot));
	mapIdsObject = p.getnamed("map_ids");
	pickerObject = p.getnamed("picker");
	mapId.fill(0);
	mapName.fill("");
	picking = -1;
	started = true;
	log("device ready");
	// A Live Set keeps the maps in the live.remote~ objects.
	askMaps();
	refreshStrip();
	lastTick = Date.now();
	tickTask.repeat();
	askTask.repeat();
	mgraphics.redraw();
}

// The device goes away (deleted, or the Live Set closes).
//
// The script can not give the Twister back at this moment. Tested in Live 13: when Max frees the device
// (freebang, notifydeleted), Live has cut the device off already. LiveAPI gives 0 for each question and
// "send_midi" goes nowhere. An observer of the devices of the track does not tell the script before
// that. And native mode has no time limit in the Twister. So the Twister stays in native mode, with its
// last colours, until the next Spin takes it or the user pushes the two bottom side buttons. The manual
// says this. Before the user deletes the device, "Use Twister" off gives the Twister back.
function notifydeleted() {
	releaseClaim();
	logTask.execute();
	tickTask.cancel();
	askTask.cancel();
	askMapTask.cancel();
	lateValueTask.cancel();
	pickEndTask.cancel();
	pickClearTask.cancel();
	logTask.cancel();
}

// ---------------------------------------------------------------------------
// The face
// ---------------------------------------------------------------------------

function rgba(g, r, gr, b, a) {
	g.set_source_rgba(r / 255, gr / 255, b / 255, a === undefined ? 1 : a);
}
// A colour of the Twister (0 to 127 for each part).
function twisterColour(g, c, alpha) {
	g.set_source_rgba(c.r / 127, c.g / 127, c.b / 127, alpha === undefined ? 1 : alpha);
}
function text(g, string, x, y, size, bold) {
	g.select_font_face(bold ? "Arial Bold" : "Arial");
	g.set_font_size(size);
	g.move_to(x, y);
	g.show_text(string);
}
function centredText(g, string, cx, y, size, bold) {
	g.select_font_face(bold ? "Arial Bold" : "Arial");
	g.set_font_size(size);
	const w = g.text_measure(string)[0];
	g.move_to(cx - w / 2, y);
	g.show_text(string);
}

function cellX(knob) {
	return GRID_X + (knob % 4) * CELL_W;
}
function cellY(knob) {
	return GRID_Y + Math.floor(knob / 4) * CELL_H;
}

function paintKnob(g, knob) {
	const bank = model.activeBank;
	const k = model.knobs[bank][knob];
	const x = cellX(knob), y = cellY(knob);
	const isSelected = knob === selected;
	if (isSelected) {
		// A lighter plate with a bright line around it.
		rgba(g, 74, 76, 84);
		g.rectangle_rounded(x + 1, y + 1, CELL_W - 2, CELL_H - 2, 6, 6);
		g.fill();
		rgba(g, 255, 190, 60);
		g.set_line_width(1.5);
		g.rectangle_rounded(x + 1.75, y + 1.75, CELL_W - 3.5, CELL_H - 3.5, 5.5, 5.5);
		g.stroke();
	}
	// The ring: the same LEDs as on the Twister.
	const cx = x + 19, cy = y + 17, radius = 13;
	const ring = core.ringPattern(core.ringPosition(model.position[bank][knob]), k.style, k.bipolar, 127);
	for (let i = 0; i < core.RING_LEDS; ++i) {
		const angle = (135 + i * 27) * Math.PI / 180;
		const level = ring.led[i];
		const dark = isSelected ? 104 : 72;   // an LED that is off must show on the lighter plate
		let r = dark + (255 - dark) * level, gr = dark + (255 - dark) * level, b = dark + 6 + (249 - dark) * level;
		if (i === 5 && (ring.detentBlue > 0 || ring.detentRed > 0)) {
			// In the detent: the LED at the top is blue.
			r = 60 + 195 * ring.detentRed;
			gr = 90;
			b = 60 + 195 * ring.detentBlue;
		}
		rgba(g, r, gr, b);
		g.arc(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), 1.9, 0, 2 * Math.PI);
		g.fill();
	}
	// The knob, with its number.
	if (isSelected)
		rgba(g, 30, 30, 34);
	else
		rgba(g, 52, 52, 56);
	g.arc(cx, cy, 7.5, 0, 2 * Math.PI);
	g.fill();
	if (isSelected)
		rgba(g, 255, 255, 255);
	else
		rgba(g, 150, 150, 156);
	centredText(g, String(knob + 1), cx, cy + 3, 8, isSelected);
	// The colour bar below the knob. It has the push colour while the gate is on.
	const colour = model.gate[bank][knob] ? k.pushColour : k.colour;
	rgba(g, 30, 30, 32);
	g.rectangle(cx - 9, y + 30.5, 18, 4);
	g.fill();
	twisterColour(g, colour);
	g.rectangle(cx - 8, y + 31.5, 16, 2);
	g.fill();
	// Name and value.
	// A knob with no name shows the name of its parameter in Live.
	let name = k.name.length ? k.name : mapName[knobSlot(bank, knob)];
	if (name.length) {
		let size = 8.5;
		g.select_font_face("Arial Bold");
		g.set_font_size(size);
		while (size > 6.5 && g.text_measure(name)[0] > CELL_W - 38) {
			size -= 0.5;
			g.set_font_size(size);
		}
		while (name.length > 3 && g.text_measure(name)[0] > CELL_W - 38)
			name = name.slice(0, -2) + "\u2026";
		if (k.name.length)
			rgba(g, 235, 235, 235);
		else
			rgba(g, 150, 190, 235);
		text(g, name, x + 36, y + 15, size, true);
	}
	if (isSelected)
		rgba(g, 240, 240, 244);
	else
		rgba(g, 165, 165, 172);
	text(g, model.valueText(bank, knob), x + 36, y + 27, 9, false);
}

const STATUS_TEXT = {
	start: "",
	surface: "No control surface",
	waiting: "No Twister",
	ok: "Twister",
	old: "Old firmware",
	off: "Twister off",
	other: "In use by another Spin",
};
const STATUS_X = 156;      // a click right of this place, in the header, opens the text that explains the status

function firmwareText(date) {
	return Math.floor(date / 10000) + "-" + ("0" + Math.floor(date / 100) % 100).slice(-2) + "-" + ("0" + date % 100).slice(-2);
}

// The text that explains the status: a title and paragraphs.
function helpText() {
	const settings = "Open Live's Settings and select Link, Tempo & MIDI.";
	if (status === "surface")
		return ["Live has no control surface for Spin",
			settings + " Set one Control Surface to MaxForLive. Set its Input and its Output to Midi Fighter Twister.",
			"Spin finds the Twister some seconds later."];
	if (status === "waiting")
		return ["The Twister does not answer",
			"Check the USB cable.",
			settings + " The MaxForLive control surface must have Midi Fighter Twister as its Input and its Output.",
			"Spin in VCV Rack can not use the Twister at the same time. Close Rack, or switch Use the Twister off there."];
	if (status === "old")
		return ["The firmware of this Twister is too old",
			"It has the firmware of " + firmwareText(model.firmwareDate) + ". Spin needs the firmware of "
				+ firmwareText(core.MINIMUM_FIRMWARE_DATE) + " or later: older firmware does not have the native mode that Spin uses.",
			"Update the Twister with the Midi Fighter Utility of DJ TechTools."];
	if (status === "other")
		return ["Another Spin device uses the Twister",
			"Only one Spin device can use the Twister. This device takes it when you delete the other device, or switch Use Twister off there.",
			"The knobs on this panel and the maps of this device work as usual."];
	if (status === "off")
		return ["Use Twister is off",
			"The Twister is in its normal mode, so a different program can use it.",
			"The knobs on this panel and the maps work as usual. Switch Use Twister on to connect the Twister again."];
	if (status === "ok")
		return ["The Twister is connected",
			"Firmware of " + firmwareText(model.firmwareDate) + ".",
			"The middle side buttons of the Twister select the bank."];
	return ["Spin looks for the Twister"];
}

// Draws text in lines not wider than `width`. Returns the y of the next line.
function wrappedText(g, string, x, y, width, size, bold) {
	g.select_font_face(bold ? "Arial Bold" : "Arial");
	g.set_font_size(size);
	let line = "";
	for (const word of string.split(" ")) {
		const longer = line.length ? line + " " + word : word;
		if (line.length && g.text_measure(longer)[0] > width) {
			g.move_to(x, y);
			g.show_text(line);
			y += size + 2.5;
			line = word;
		}
		else
			line = longer;
	}
	if (line.length) {
		g.move_to(x, y);
		g.show_text(line);
		y += size + 2.5;
	}
	return y;
}

function paintHelp(g) {
	const x = GRID_X + 8, y = GRID_Y + 6, w = 4 * CELL_W - 16, h = 4 * CELL_H - 12;
	rgba(g, 0, 0, 0, 0.55);
	g.rectangle(0, GRID_Y - 2, STRIP_X - 2, HEIGHT - GRID_Y + 2);
	g.fill();
	rgba(g, 46, 46, 50);
	g.rectangle_rounded(x, y, w, h, 6, 6);
	g.fill();
	const warning = status === "old" || status === "surface" || status === "other" || status === "waiting";
	if (warning)
		rgba(g, 255, 150, 40);
	else
		rgba(g, 120, 120, 126);
	g.set_line_width(1);
	g.rectangle_rounded(x + 0.5, y + 0.5, w - 1, h - 1, 6, 6);
	g.stroke();
	const paragraphs = helpText();
	if (warning)
		rgba(g, 255, 170, 70);
	else
		rgba(g, 235, 235, 235);
	let ty = wrappedText(g, paragraphs[0], x + 10, y + 17, w - 20, 10, true) + 3;
	rgba(g, 215, 215, 220);
	for (let i = 1; i < paragraphs.length; ++i)
		ty = wrappedText(g, paragraphs[i], x + 10, ty, w - 20, 9, false) + 4;
	rgba(g, 130, 130, 136);
	text(g, "Click to close", x + w - 68, y + h - 7, 8, false);
}

function paint() {
	const g = mgraphics;
	// Plate of the face and background of the strip.
	rgba(g, 24, 24, 26);
	g.rectangle(0, 0, STRIP_X - 2, HEIGHT);
	g.fill();
	rgba(g, 38, 38, 42);
	g.rectangle(STRIP_X - 2, 0, WIDTH - STRIP_X + 2, HEIGHT);
	g.fill();

	// Header: title, a bar in the colour of each bank below its button, the connection.
	rgba(g, 235, 235, 235);
	text(g, "SPIN", 6, 13, 11, true);
	for (let b = 0; b < BANKS; ++b) {
		twisterColour(g, core.BANK_COLOURS[b], b === model.activeBank ? 1 : 0.3);
		g.rectangle(BANK_X + b * BANK_STEP, 16, BANK_W, b === model.activeBank ? 3 : 2);
		g.fill();
	}
	const label = STATUS_TEXT[status] || "";
	if (label.length) {
		if (status === "ok")
			rgba(g, 60, 210, 90);
		else if (status === "old")
			rgba(g, 255, 150, 40);
		else
			rgba(g, 110, 110, 116);
		g.arc(162, 9, 3, 0, 2 * Math.PI);
		g.fill();
		if (status === "old")
			rgba(g, 255, 150, 40);
		else
			rgba(g, 170, 170, 176);
		text(g, label, 169, 12.5, 9, false);
		// A small "?": a click on the status opens the text that explains it.
		g.select_font_face("Arial");
		g.set_font_size(9);
		const qx = 169 + g.text_measure(label)[0] + 9;
		rgba(g, 70, 70, 76);
		g.arc(qx, 9, 5, 0, 2 * Math.PI);
		g.fill();
		rgba(g, 215, 215, 220);
		centredText(g, "?", qx, 12, 8, true);
	}

	for (let k = 0; k < KNOBS; ++k)
		paintKnob(g, k);

	// The strip: labels (the controls are Live objects), and the colours.
	const k = model.knobs[model.activeBank][selected];
	rgba(g, 235, 235, 235);
	text(g, "BANK " + (model.activeBank + 1) + "   KNOB " + (selected + 1), STRIP_X + 2, 13, 9, true);
	rgba(g, 165, 165, 172);
	text(g, "Name", STRIP_X + 2, ROW_NAME + 12, 9, false);
	text(g, "Ring", STRIP_X + 2, ROW_RING + 11, 9, false);
	text(g, "Map", STRIP_X + 2, ROW_MAP_KNOB + 11, 9, false);
	text(g, "Push", STRIP_X + 2, ROW_PUSH + 11, 9, false);
	text(g, "Map", STRIP_X + 2, ROW_MAP_PUSH + 11, 9, false);
	text(g, "Colour", STRIP_X + 2, ROW_COLOUR + 11, 9, false);
	text(g, "Steps", STRIP_X + 2, ROW_STEPS + 11, 9, false);

	// Two boxes: the colour of the knob and the colour while the gate is on. A click opens the palette.
	const targets = [k.colour, k.pushColour];
	const names = ["Knob", "Pushed"];
	for (let t = 0; t < 2; ++t) {
		const x = TARGET_X + t * TARGET_STEP;
		rgba(g, 24, 24, 26);
		g.rectangle_rounded(x, ROW_COLOUR, TARGET_W, TARGET_H, 4, 4);
		g.fill();
		twisterColour(g, targets[t]);
		g.rectangle(x + 3, ROW_COLOUR + 3, 12, TARGET_H - 6);
		g.fill();
		rgba(g, 90, 90, 96);
		g.set_line_width(1);
		g.rectangle(x + 3.5, ROW_COLOUR + 3.5, 11, TARGET_H - 7);
		g.stroke();
		if (t === palette)
			rgba(g, 255, 255, 255);
		else
			rgba(g, 200, 200, 204);
		text(g, names[t], x + 19, ROW_COLOUR + 11, 9, false);
		// The small triangle of a menu.
		g.move_to(x + TARGET_W - 11, ROW_COLOUR + 6);
		g.line_to(x + TARGET_W - 5, ROW_COLOUR + 6);
		g.line_to(x + TARGET_W - 8, ROW_COLOUR + 10);
		g.close_path();
		g.fill();
		if (t === palette) {
			rgba(g, 235, 235, 235);
			g.rectangle_rounded(x + 0.5, ROW_COLOUR + 0.5, TARGET_W - 1, TARGET_H - 1, 4, 4);
			g.stroke();
		}
	}

	if (palette >= 0)
		paintPalette(g, targets[palette], names[palette]);
	if (helpOpen)
		paintHelp(g);
}

// The open palette: the same 36 colours as Spin in Rack, and the four bank colours.
function paintPalette(g, current, name) {
	rgba(g, 0, 0, 0, 0.45);
	g.rectangle(0, GRID_Y - 2, STRIP_X - 2, HEIGHT - GRID_Y + 2);
	g.fill();
	rgba(g, 46, 46, 50);
	g.rectangle_rounded(PALETTE_X, PALETTE_Y, PALETTE_W, PALETTE_H, 6, 6);
	g.fill();
	rgba(g, 120, 120, 126);
	g.set_line_width(1);
	g.rectangle_rounded(PALETTE_X + 0.5, PALETTE_Y + 0.5, PALETTE_W - 1, PALETTE_H - 1, 6, 6);
	g.stroke();
	rgba(g, 235, 235, 235);
	text(g, "KNOB " + (selected + 1) + (name === "Knob" ? "   COLOUR" : "   COLOUR WHILE PUSHED"), PALETTE_X + 7, PALETTE_Y + 13, 9, true);
	function swatch(c, x, y, w) {
		twisterColour(g, c);
		g.rectangle(x + 0.5, y + 0.5, w - 1, SWATCH_H - 1);
		g.fill();
		if (core.sameColour(c, current)) {
			rgba(g, 255, 255, 255);
			g.set_line_width(2);
			g.rectangle(x + 1, y + 1, w - 2, SWATCH_H - 2);
			g.stroke();
			rgba(g, 0, 0, 0);
			g.set_line_width(1);
			g.rectangle(x + 2.5, y + 2.5, w - 5, SWATCH_H - 5);
			g.stroke();
		}
	}
	for (let row = 0; row < SWATCH_ROWS; ++row)
		for (let column = 0; column < SWATCH_COLUMNS; ++column)
			swatch(swatchColour(row, column), SWATCH_X + column * SWATCH_W, SWATCH_Y + row * SWATCH_H, SWATCH_W);
	for (let b = 0; b < BANKS; ++b)
		swatch(core.BANK_COLOURS[b], SWATCH_X + b * 2 * SWATCH_W, BANK_SWATCH_Y, 2 * SWATCH_W);
	rgba(g, 165, 165, 172);
	text(g, "Bank colours", SWATCH_X + 8 * SWATCH_W + 6, BANK_SWATCH_Y + 10, 8.5, false);
}

// ---------------------------------------------------------------------------
// The mouse
// ---------------------------------------------------------------------------

let drag = null;           // {bank, knob, y, position}
let lastDown = {knob: -1, time: 0};

function knobAt(x, y) {
	if (x < GRID_X || y < GRID_Y || x >= GRID_X + 4 * CELL_W || y >= GRID_Y + 4 * CELL_H)
		return -1;
	return Math.floor((y - GRID_Y) / CELL_H) * 4 + Math.floor((x - GRID_X) / CELL_W);
}

// The colour of the palette at a point, or null.
function paletteColourAt(x, y) {
	if (x >= SWATCH_X && x < SWATCH_X + SWATCH_COLUMNS * SWATCH_W && y >= SWATCH_Y && y < SWATCH_Y + SWATCH_ROWS * SWATCH_H)
		return swatchColour(Math.floor((y - SWATCH_Y) / SWATCH_H), Math.floor((x - SWATCH_X) / SWATCH_W));
	if (x >= SWATCH_X && x < SWATCH_X + BANKS * 2 * SWATCH_W && y >= BANK_SWATCH_Y && y < BANK_SWATCH_Y + SWATCH_H)
		return core.BANK_COLOURS[Math.floor((x - SWATCH_X) / (2 * SWATCH_W))];
	return null;
}

function onpointerdown(e) {
	const x = e.clientX, y = e.clientY;
	// The text that explains the status: a click on the status opens it, the next click closes it.
	if (helpOpen || (y < GRID_Y - 2 && x >= STATUS_X && x < STRIP_X - 2 && status !== "start")) {
		helpOpen = !helpOpen;
		palette = -1;
		mgraphics.redraw();
		return;
	}
	// The colour boxes open and close the palette.
	if (y >= ROW_COLOUR && y < ROW_COLOUR + TARGET_H)
		for (let t = 0; t < 2; ++t) {
			const tx = TARGET_X + t * TARGET_STEP;
			if (x >= tx && x < tx + TARGET_W) {
				palette = palette === t ? -1 : t;
				mgraphics.redraw();
				return;
			}
		}
	// The open palette: a click on a colour selects it. A click at a different place closes the palette.
	if (palette >= 0) {
		const colour = paletteColourAt(x, y);
		if (colour)
			setColour(colour);
		palette = -1;
		mgraphics.redraw();
		return;
	}
	const knob = knobAt(x, y);
	if (knob >= 0) {
		const bank = model.activeBank;
		const now = Date.now();
		selectKnob(knob);
		if (lastDown.knob === knob && now - lastDown.time < 350) {
			// Double-click: the default.
			model.setPosition(bank, knob, model.defaultPosition(bank, knob), "panel");
			commit(bank, knob);
			model.sync(send);
			drag = null;
			lastDown = {knob: -1, time: 0};
		}
		else {
			drag = {bank: bank, knob: knob, y: y, position: model.position[bank][knob]};
			lastDown = {knob: knob, time: now};
		}
		mgraphics.redraw();
	}
}

function onpointermove(e) {
	if (!drag || !e.buttons)
		return;
	// Drag up: to the right. The full travel is 150 pixels. With Shift: 10 times finer.
	const travel = e.shiftKey ? 1500 : 150;
	model.setPosition(drag.bank, drag.knob, drag.position + (drag.y - e.clientY) / travel, "panel");
	model.sync(send);
}

function onpointerup(e) {
	if (drag) {
		if (dirty[drag.bank][drag.knob])
			commit(drag.bank, drag.knob);
		drag = null;
	}
}

// ---------------------------------------------------------------------------
// Other messages
// ---------------------------------------------------------------------------

function anything() {
	const a = arrayfromargs(arguments);
	const name = messagename.replace(/^\//, "");
	if (inlet === 1) {
		log("live.object: " + name + " " + a.join(" "));
		return;
	}
	// <dev>
	testCommand.call(this, name, a);
	// </dev>
}

// <dev>
// ---------------------------------------------------------------------------
// Test commands (from udpreceive). They let a test run with no hands on the Twister. build.py removes
// the parts between the "dev" marks from the release build.
// ---------------------------------------------------------------------------

function testCommand(name, a) {
	if (name === "to") {
		// A command for the device of one track: "to 3 poke use 0". All test devices get all commands.
		const path = new LiveAPI("this_device").unquotedpath.split(" ");
		if (Number(path[2]) === Number(a[0]))
			testCommand.call(this, String(a[1]), a.slice(2));
		return;
	}
	if (name === "dump") {
		const b = model.activeBank;
		log("dump: " + new LiveAPI("this_device").unquotedpath + ", owner " + (shared.owner === instanceName ? "this device" : "another device"));
		log("dump: status " + status + ", connected " + model.connected + ", enabled " + model.enabled + ", firmware " + model.firmwareDate
			+ ", bank " + (b + 1) + ", selected " + (selected + 1) + ", sent " + sentCount + ", size " + mgraphics.size.join("x"));
		log("dump: positions " + model.position[b].map(function (p) { return p.toFixed(3); }).join(" "));
		log("dump: gates " + model.gate[b].map(function (v) { return v ? 1 : 0; }).join(" "));
		log("dump: knob " + (selected + 1) + " " + JSON.stringify(model.knobs[b][selected]));
		log("dump: params " + knobObjects[b].map(function (o) { return Number(o.getvalueof()).toFixed(1); }).join(" "));
		const maps = [];
		for (let slot = 0; slot < MAP_SLOTS; ++slot)
			if (mapId[slot])
				maps.push(slotText(slot) + " = id " + mapId[slot] + " \"" + mapName[slot] + "\"");
		log("dump: maps " + (maps.length ? maps.join(", ") : "none") + ", picking " + picking + ", palette " + palette);
	}
	else if (name === "midi") {
		// A message as if it came from the Twister.
		model.receive(a.map(Number));
		model.sync(send);
	}
	else if (name === "select") {
		selectKnob(core.clampInt(a[0], 0, KNOBS - 1));
		mgraphics.redraw();
	}
	else if (name === "mappath") {
		// A map with no click: "mappath <slot> live_set tracks 2 devices 1 parameters 1".
		const api = new LiveAPI(a.slice(1).join(" "));
		log("mappath: " + a.slice(1).join(" ") + " is id " + api.id);
		setMap(a[0], Number(api.id), true);
	}
	else if (name === "mapid") {
		setMap(a[0], a[1], true);
	}
	else if (name === "exportsettings" || name === "importsettings") {
		// Carries the settings from one build of the device to the next: "exportsettings <file>" in the
		// old device, "importsettings <file>" in the new device. One number on each line.
		const names = ["sb_0", "sb_1", "sb_2", "sb_3", "sd"];
		const f = new File(String(a[0]), name === "exportsettings" ? "write" : "read", "TEXT");
		if (!f.isopen) {
			log(name + ": can not open " + a[0]);
			return;
		}
		if (name === "exportsettings") {
			f.eof = 0;
			for (const n of names) {
				const list = [].concat(this.patcher.getnamed(n).getvalueof());
				f.writeline(n + " " + list.length);
				for (const v of list)
					f.writeline(String(v));
				log("exportsettings: " + n + ", " + list.length + " numbers");
			}
			// The maps: each object gives its parameter (the answer comes to mapreport at once).
			for (let slot = 0; slot < MAP_SLOTS; ++slot) {
				const object = this.patcher.getnamed("rm_" + slot);
				if (object)
					object.message("getid");
				if (mapId[slot]) {
					f.writeline("map " + slot + " " + mapId[slot]);
					log("exportsettings: map " + slotText(slot) + " id " + mapId[slot]);
				}
			}
		}
		else {
			while (f.position < f.eof) {
				const head = f.readline().split(" ");
				if (head[0] === "map") {
					setMap(Number(head[1]), Number(head[2]), true);
					continue;
				}
				const list = [];
				for (let i = 0; i < Number(head[1]); ++i)
					list.push(Number(f.readline()));
				this.patcher.getnamed(head[0]).message(list);
				log("importsettings: " + head[0] + ", " + list.length + " numbers");
			}
		}
		f.close();
	}
	else if (name === "sendmaps") {
		for (let slot = 0; slot < MAP_SLOTS; ++slot)
			if (mapId[slot])
				lateValues.add(slot);
		lateValueTask.schedule(30);
	}
	else if (name === "showme") {
		// Makes Live show this device (for a picture of it).
		const device = new LiveAPI("this_device");
		const track = new LiveAPI(device.unquotedpath.split(" devices ")[0]);
		log("showme: device id " + device.id + ", track " + track.unquotedpath + " id " + track.id);
		new LiveAPI("live_set view").set("selected_track", "id", Number(track.id));
		new LiveAPI("live_set view").call("select_device", "id", Number(device.id));
	}
	else if (name === "pick") {
		// As if live.map sent it.
		pick.apply(this, a);
	}
	else if (name === "showtrack") {
		// Makes Live show the devices of a track (for a picture).
		const track = new LiveAPI("live_set tracks " + a[0]);
		new LiveAPI("live_set view").set("selected_track", "id", Number(track.id));
	}
	else if (name === "teststatus") {
		// Shows a status and its text, for a picture. The next answer of the Twister sets the real status.
		setStatus(String(a[0]));
		helpOpen = true;
		mgraphics.redraw();
	}
	else if (name === "pickpath") {
		// As if the user clicked a control in Live: "pickpath live_set tracks 3 devices 0 parameters 1".
		const api = new LiveAPI(a.join(" "));
		pick("mapping", 0);
		pick("id", "id", Number(api.id));
	}
	else if (name === "steal") {
		// Takes the Twister from a different Spin device (which then shows "In use by another Spin").
		shared.owner = instanceName;
		shared.time = Date.now();
	}
	else if (name === "askmaps") {
		askMaps();
	}
	else if (name === "click") {
		onpointerdown({clientX: a[0], clientY: a[1], buttons: 1, shiftKey: false});
		onpointerup({clientX: a[0], clientY: a[1], buttons: 0, shiftKey: false});
	}
	else if (name === "start") {
		// After the script was loaded again (autowatch), the device must start again.
		// The new script knows nothing: it reads the settings and the values from the objects of the device.
		started = false;
		bang();
		for (let which = 0; which <= BANKS; ++which)
			blob.apply(this, [which].concat(blobObjects[which].getvalueof()));
		for (let b = 0; b < BANKS; ++b)
			for (let k = 0; k < KNOBS; ++k) {
				model.setPosition(b, k, Number(knobObjects[b][k].getvalueof()) / 100, "live");
				model.setGate(b, k, Number(gateObjects[b][k].getvalueof()) !== 0, "live");
			}
		model.sync(send);
		refreshStrip();
	}
	else if (name === "poke") {
		// Operates a control of the settings as a click does: "poke style 2", "poke name set ABC" then "poke name bang".
		const control = ui[a[0]];
		control.message.apply(control, a.slice(1));
	}
	else if (name === "setting") {
		setting.apply(this, a);
	}
	else {
		log("unknown message: " + name + " " + a.join(" "));
	}
}
// </dev>
