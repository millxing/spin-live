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
// Live parameter when the knob stops, not for each step of the turn. While Live records automation,
// the value goes to the parameter all the time, so the turn becomes a curve (see "recording").

autowatch = 1;
inlets = 2;
outlets = 2;

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

const core = require("spin_core.js");
const spin = require("spin_model.js");
const logic = require("spin_logic.js");

const KNOBS = core.KNOBS;
const BANKS = core.BANKS;

// Test log. An empty path gives no log file. build.py writes the path of "log.txt" in this folder into
// the test build, and keeps the empty path in the release build.
const LOG_PATH = "";

// ---------------------------------------------------------------------------
// Layout (pixels). build.py puts the Live controls at the same places.
// ---------------------------------------------------------------------------

const WIDTH = 816, HEIGHT = 169;
// The texts of a knob start beside its ring, and the labels of the panels start at the left edge of
// their panel: each text has a clear place. The titles, the display, the buttons and the menus have
// their text in the center.
// The face: at its left the rail with the bank buttons, then the 16 knobs. No header: the four rows of
// knobs have the full height.
const RAIL_W = 32;
const BANK_X = 3, BANK_Y = 8.8, BANK_W = 27, BANK_H = 32, BANK_STEP = 40;   // bank buttons (Live controls, no color: the face draws them)
const GRID_X = 34, GRID_Y = 4.8, CELL_W = 100, CELL_H = 40;
const FACE_W = 436;        // the face ends here
// A knob in its cell (from the top left of the cell): the center of the ring, the left edge of the
// text, the lines of the name and the value. A knob with no name has its value at the height of the knob.
const KNOB_X = 20, KNOB_Y = 20, RING_RADIUS = 14.5, LED_SIZE = 4, CAP_RADIUS = 10;
const TEXT_X = 41, NAME_LINE = 13, VALUE_LINE = 25, LONE_VALUE_LINE = 23.5;
// Right of the face: three panels, as in a device of Live. Each starts with a thin dark line (SEAM).
// "Knob": what the selected knob is. "Maps": what it controls in Live. "Twister": the hardware and
// the settings of all knobs. In the names and comments of this script the three panels together are
// "the strip" (refreshStrip): they show the settings of the selected knob.
const KNOB_PANEL = 436, MAPS_PANEL = 556, ALL_PANEL = 728;
const SEAM = 1.6;
// The rows of the panels (the top of a control, 15 high). Three groups: 4 between two rows of a
// group, 10 between two groups.
const ROW_1 = 41, ROW_2 = 66, ROW_3 = 85, ROW_4 = 110, ROW_5 = 129, ROW_6 = 148;
// The rows of the Twister panel, below the status: the two switches, a thin line, then Steps and
// Even / Fast in the same rows as the controls of the panels beside them. (Help is in ROW_6.) The
// status has two lines at most, so the switches can be higher than ROW_2.
const ALL_1 = 53, ALL_2 = 72, ALL_3 = 110, ALL_4 = 129;
const ALL_LINE = 98;
// In each panel: the left edge (labels and wide controls), the column of the controls beside a label,
// the right edge.
const KNOB_L = 444, KNOB_C = 480, KNOB_R = 550;
const MAPS_L = 564, MAPS_C = 594, MAPS_R = 722;
const ALL_L = 736, ALL_C = 772, ALL_R = 810;
// The Maps panel: the display at its top. In a row with a map: the button that removes the map at the
// end. Below it Remote / Mod and the two numbers of the range.
const DISPLAY_Y = 6, DISPLAY_H = 52;
const UNMAP_W = 15, MODE_W = 80, RANGE_W = 36;
// The two color boxes ("Color" and "Pushed"). A click opens the palette.
const TARGET_H = 15;
// The palette. It opens on the face, left of the panels: the Live controls of the panels are always in
// front of this script's picture, so the palette can not open on them.
const SWATCH_COLUMNS = 12, SWATCH_ROWS = 3;
// The palette has the height of two rows of knobs and covers the two lower rows: its edge is not in a row of text.
const SWATCH_W = 16, SWATCH_H = 12;
const PALETTE_W = SWATCH_COLUMNS * SWATCH_W + 14, PALETTE_H = 2 * CELL_H;
const PALETTE_X = FACE_W - 6 - PALETTE_W, PALETTE_Y = GRID_Y + 2 * CELL_H;
const SWATCH_X = PALETTE_X + 8, SWATCH_Y = PALETTE_Y + 21;
const BANK_SWATCH_Y = SWATCH_Y + SWATCH_ROWS * SWATCH_H + 5;

// The same colors as the swatches of Spin in Rack.
function swatchColor(row, column) {
	if (row === 0)
		return core.fromHsv(column / SWATCH_COLUMNS, 1, 1);      // strong colors
	if (row === 1)
		return core.fromHsv(column / SWATCH_COLUMNS, 0.55, 1);   // light colors
	if (column === 0)
		return core.COLOR_WHITE;
	if (column === 1)
		return core.COLOR_OFF;
	return core.fromHsv((column - 2) / 10, 1, 0.3);              // dim colors
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const model = new spin.Model();
let selected = 0;          // the knob whose settings the panels show (in the bank in use)
let palette = -1;          // the open palette. -1: closed. 0: color of the knob. 1: color while the gate is on.
let status = "start";      // start, surface, controls, waiting, ok, old, off, deviceoff, other
let useSwitch = true;      // "Use Twister". It is not saved: a Live Set opens with it on.
let deviceOn = true;       // the on / off button of the device in Live. Off: Spin does not use the Twister.
let lastActivity = Date.now();  // the last time that something happened (see tickTask)
let helpOpen = false;      // the text that explains the status is open
let started = false;
let noticeText = "";       // a short message for the user, in the display of the Maps panel
let noticeUntil = 0;       // the time when the message goes away, or 0

let knobObjects = null;    // [bank][knob] live.numbox
let gateObjects = null;    // [bank][knob] live.toggle
let blobObjects = null;    // [bank] pattr, and [4] the pattr of the device settings
let ui = {};               // the controls of the settings
let shownBank = 0, shownKnob = 0;  // the knob that the strip shows (a name that the user types is for this knob)
const touchedAt = new Array(KNOBS).fill(0);  // [knob] the last time that the user touched it on the Twister
let editedAt = 0;          // the last time that the user changed a setting in the strip
let stripDirty = false;    // the strip must be made again in the next step
let hoverPad = -1;         // the knob whose push pad has the mouse over it
let pickMode = "one";      // "one"; "row": after a map, the next free knob waits; "device": a whole device
let grabbed = [];          // the names of the controls that this device has on the control surface
let paintCount = 0, paintTime = 0;  // for a measurement of the time of paint()
let bankObjects = null;    // [bank] the bank buttons

// The maps. A slot is one object that can hold a parameter of Live: type * 64 + bank * 16 + knob.
// Remote: the knob or the push sets the value of the parameter (live.remote~). Mod: the knob adds to the
// value that the parameter has in Live (live.modulate~). A knob has a slot of each type, and not more
// than one of the two holds a parameter.
const SLOT_KNOB = spin.MAP_KNOB, SLOT_PUSH = spin.MAP_PUSH, SLOT_MOD = 2;
const MAP_SLOTS = 3 * BANKS * KNOBS;
const mapId = new Array(MAP_SLOTS).fill(0);      // id of the Live parameter, or 0
const mapName = new Array(MAP_SLOTS).fill("");   // its name
const mapPath = new Array(MAP_SLOTS).fill("");   // where it is: "Track > Device > Name"
const mapApi = new Array(MAP_SLOTS).fill(null);  // the LiveAPI object of the parameter
const mapLow = new Array(MAP_SLOTS).fill(0);     // the ends of its travel
const mapHigh = new Array(MAP_SLOTS).fill(1);
const lastSent = new Array(MAP_SLOTS).fill(0);   // the last value that went to the object of the slot
let remoteObjects = null;  // [slot] live.remote~ or live.modulate~
let mapIdsObject = null;   // route: "<slot> id <n>" goes to the right inlet of the object of the slot
let pickerObject = null;   // live.map: waits for a click on a parameter in Live
let picking = -1;          // the slot that waits for a click, or -1

// Knob values that wait to go to their Live parameter: time of the last change, or 0.
const dirty = [];
const lastWrite = [];      // [bank][knob] time of the last write to the Live parameter
const lastWritten = [];    // [bank][knob] the value of that write
const gateParam = [];      // [bank][knob] the value of the push parameter in Live
const textCache = [];      // [bank][knob] {key, text}: the value of the knob as the face shows it
for (let b = 0; b < BANKS; ++b) {
	dirty.push(new Array(KNOBS).fill(0));
	lastWrite.push(new Array(KNOBS).fill(0));
	lastWritten.push(new Array(KNOBS).fill(-1));
	gateParam.push(new Array(KNOBS).fill(false));
	textCache.push(new Array(KNOBS).fill(null));
}
const pending = new Set(); // bank * KNOBS + knob of each knob with a value that waits
const COMMIT_DELAY = 300;  // ms with no change before the value goes to Live
const STREAM_INTERVAL = 30; // ms between two writes while Live records automation

// A short message in the display of the Maps panel. It goes away after some seconds.
function say(text) {
	// A second message in the same moment does not push the first one away.
	if (noticeUntil > Date.now() && noticeText.length && noticeText !== text && noticeText.indexOf(" \u00b7 ") < 0)
		text = noticeText + " \u00b7 " + text;
	else if (noticeUntil > Date.now() && noticeText.indexOf(" \u00b7 ") >= 0 && noticeText.split(" \u00b7 ")[1] !== text)
		text = noticeText.split(" \u00b7 ")[1] + " \u00b7 " + text;
	noticeText = text;
	noticeUntil = Date.now() + 4500;
	log("notice: " + text);
	redraw();
}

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
// The time of the oldest question that has no reply yet (0: no open question). A reply is the answer of
// the Twister or the word "timeout" from Live.
let askedAt = 0;
// Live gives "timeout" 1 second after a question. No reply of any kind after this time: Live's control
// surface does not work (it has no MIDI output, or it stopped).
const SILENCE_MS = 1600;
// Live's control surface gave no reply to the last question (the status is "Surface stuck" then).
let surfaceSilent = false;
let sentCount = 0;
let surfaceTurn = 0;       // which of the "MaxForLive" control surfaces to try
let controlsRefused = false;  // the control surface did not accept all controls of Spin

function send(bytes) {
	++sentCount;
	outlet(0, ["call", "send_midi"].concat(bytes));
}

// Only one Spin device can use the Twister: two devices would each set the rings and the colors.
// All Max for Live devices in Live share this object. The device that uses the Twister writes its
// name and the time here, again and again. A different device waits until that time is old (the
// first device was deleted, or its "Use Twister" is off).
const shared = new Global("entangled_particles_spin_for_live");
const instanceName = Date.now().toString(36) + Math.random().toString(36).slice(2);
const CLAIM_TIME = 3000;   // ms
const claimWatch = new logic.ClaimWatch(CLAIM_TIME, 500);
function claimTwister() {
	const now = Date.now();
	if (!claimWatch.mayTake(shared.owner, shared.time || 0, instanceName, now))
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

// The slots of Live's settings that have the "MaxForLive" control surface. The user can have more than
// one (a different controller on the first one, for example).
function findSurfaces() {
	const slots = [];
	for (let i = 0; i < 8; ++i) {
		try {
			const api = new LiveAPI("control_surfaces " + i);
			if (api && api.id != 0 && api.type == "MaxForLive")
				slots.push(i);
		}
		catch (error) {
			// The user changes the control surfaces in Live's settings at this moment. The next try sees them.
		}
	}
	return slots;
}

// The messages of the Twister come through the value observers of the controls: one observer for each
// knob turn, knob push and side button. Tested in Live 13 beta 31 with a real Twister: the observers give
// every message, also many equal values one after the other (431 of 431 messages of a turned knob).
//
// Spin does not use "grab_midi" of the control surface. With "grab_midi", a deleted device keeps the MIDI
// connection of Live's control surface for all time, and no other Spin gets a reply (tested).
function controlWatch(number) {
	return function () {
		// The observer gives ["value", number]. At its start it gives ["value", "bang"] and ["id", n].
		const a = [].concat.apply([], arrayfromargs(arguments));
		if (a[0] !== "value" || typeof a[1] !== "number")
			return;
		twisterInput([0xb0 | core.DEFAULT_CHANNEL, number, a[1]]);
	};
}

// Finds the control surface and asks for the messages of the Twister. Returns true if it is found.
function connectSurface() {
	try {
		return connectSurfaceNow();
	}
	catch (error) {
		// Live changed the control surface during the connection. The next question tries again.
		log("control surface: " + error);
		dropWatches();
		surface = null;
		++surfaceTurn;
		return false;
	}
}
function connectSurfaceNow() {
	const slots = findSurfaces();
	controlsRefused = false;
	if (!slots.length) {
		surface = null;
		return false;
	}
	// If the Twister does not answer on one control surface, the next try uses the next one.
	const slot = slots[surfaceTurn % slots.length];
	surface = new LiveAPI(function () {}, "control_surfaces " + slot);
	outlet(1, "id", Number(surface.id));
	// The names that the control surface has now, as whole words ("spin_turn_1" is not "spin_turn_10").
	const names = new Set([].concat(surface.call("get_control_names")).join(" ").split(/[\s,]+/));
	const controls = [];
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_turn_" + i, core.CC_TURN + i]);
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_push_" + i, core.CC_PUSH + i]);
	for (let i = 0; i < core.SIDE_BUTTONS; ++i)
		controls.push(["spin_side_" + i, core.CC_SIDE + i]);
	const statusByte = 0xb0 | core.DEFAULT_CHANNEL;
	watches = [];
	grabbed = [];
	let observed = 0;
	for (const c of controls) {
		try {
			if (!names.has(c[0]))
				surface.call("register_midi_control", c[0], statusByte, c[1]);
			const found = surface.call("get_control", c[0]);
			// The objects of a control surface have ids below zero. No object: id 0.
			if (!found || !Number(found[1]))
				throw new Error("the control surface did not give the control");
			surface.call("grab_control", c[0]);
			grabbed.push(c[0]);
			const watch = new LiveAPI(controlWatch(c[1]), "id " + found[1]);
			watch.property = "value";
			watches.push(watch);
			++observed;
		}
		catch (error) {
			log("control " + c[0] + ": " + error);
		}
	}
	log("control surface in slot " + slot + ", " + observed + " of " + controls.length + " controls observed");
	if (observed < controls.length) {
		// With a part of the controls, some knobs would do nothing and the status would be green.
		// Show the problem. The next question tries again.
		controlsRefused = true;
		releaseControls();
		dropWatches();
		surface = null;
		return false;
	}
	return true;
}

// The observers of the controls stop. An observer that is only forgotten can stay active in Live.
function dropWatches() {
	for (const watch of watches) {
		try {
			watch.property = "";
		}
		catch (error) {
		}
	}
	watches = [];
}

// Gives the controls back to the control surface (a different device, or Live, can use them then).
function releaseControls() {
	if (surface)
		for (const name of grabbed) {
			try {
				surface.call("release_control", name);
			}
			catch (error) {
			}
		}
	grabbed = [];
}
function releaseSurface() {
	if (surface)
		releaseControls();
	dropWatches();
	surface = null;
}

// Asks the Twister "who are you" again and again. The answer shows that the Twister is there. Two
// questions with no answer: the connection is lost.
const askTask = new Task(function () {
	if (!model.enabled) {
		stopTwister(deviceOn ? "off" : "deviceoff");
		return;
	}
	if (!claimTwister()) {
		stopTwister("other");
		return;
	}
	if (!surface && !connectSurface()) {
		setStatus(controlsRefused ? "controls" : "surface");
		// A "MaxForLive" control surface that does not take the controls: the next question tries the
		// next one, if Live has more than one.
		if (controlsRefused)
			++surfaceTurn;
		return;
	}
	if (askedAt && Date.now() - askedAt >= SILENCE_MS) {
		// Live's control surface gave no reply at all. Without this, the status would stay as it was (for
		// example "Connected") for all time.
		askedAt = 0;
		if (!surfaceSilent)
			log("no reply from the control surface");
		surfaceSilent = true;
		// No quick second question here: this question is the second one.
		misses = Math.max(misses, 1);
		identityTimeout();
		if (!surface)
			return;
	}
	if (!askedAt)
		askedAt = Date.now();
	outlet(0, ["call", "send_receive_sysex"].concat(core.identityRequestMessage(), ["timeout", 1.0]));
}, this);
askTask.interval = 2000;

// The time to the next question. While a knob is held down, the questions come faster: if the cable
// comes out at that moment, the gate of the knob must not stay on for long.
function askInterval() {
	return model.anyPushed() ? 1000 : 5000;
}

function identityAnswer(bytes) {
	// An answer that comes late, after "Use Twister" went off or a different Spin took the Twister.
	if (!model.enabled || shared.owner !== instanceName || !surface)
		return;
	// A different MIDI device can answer the question too. Only an answer with the maker and a
	// firmware date of the Twister counts.
	if (logic.twisterFirmwareDate(bytes) <= 0) {
		log("an answer that is not from a Twister: " + bytes.join(" "));
		identityTimeout();
		return;
	}
	misses = 0;
	model.receive(bytes);
	if (model.firmwareIsOld()) {
		// Firmware that does not have the native mode of Spin. The device shows that and sends nothing
		// more to this Twister: it would not understand the messages.
		if (model.connected)
			model.setConnected(false);
		setStatus("old");
		askTask.interval = 5000;
		return;
	}
	if (!model.connected) {
		log("the Twister answered, firmware " + model.firmwareDate);
		model.setConnected(true);
	}
	setStatus("ok");
	askTask.interval = askInterval();
}

const askAgainTask = new Task(function () {
	askTask.execute();
}, this);
function identityTimeout() {
	// An answer that comes late, after "Use Twister" went off or a different Spin took the Twister.
	if (!model.enabled || shared.owner !== instanceName)
		return;
	++misses;
	// One question with no answer can be a busy moment of Live: the device asks again at once. Two
	// questions with no answer: the connection is lost. The knobs that are held down let go then (a
	// gate must not stay on when the cable is out).
	if (misses === 1) {
		askAgainTask.schedule(50);
		return;
	}
	if (misses === 2)
		model.releaseAll();
	if (model.connected) {
		log("no answer from the Twister");
		model.setConnected(false);
		model.firmwareDate = 0;
	}
	setStatus(surfaceSilent ? "silent" : "waiting");
	askTask.interval = 2000;
	// The user can change the control surfaces in Live's settings. Look for the control surface again,
	// and try the next "MaxForLive" control surface if there is more than one.
	if (misses % 5 === 0) {
		++surfaceTurn;
		releaseSurface();
		connectSurface();
	}
}

// This device does not use the Twister now ("Use Twister" is off, or a different Spin device has it).
function stopTwister(why) {
	if (surface) {
		// Only "Use Twister" off gives the Twister back. If a different Spin took the Twister, this
		// device must not set native mode off: that would stop the Twister for the other device.
		if (model.active() && why !== "other")
			send(core.nativeModeMessage(false));
		releaseSurface();
	}
	if (model.connected)
		model.setConnected(false);
	if (why !== "other")
		releaseClaim();
	misses = 0;
	askedAt = 0;
	surfaceSilent = false;
	askTask.interval = 2000;
	setStatus(why);
}

// Opens or closes the text that explains the status. The Help button shows that it is open.
function showHelp(open) {
	helpOpen = open;
	if (started && ui.help)
		ui.help.message("set", open ? 1 : 0);
}
// <dev>
// For a picture: the status that the panel shows, whatever the Twister does (test command "holdstatus").
let heldStatus = "";
// </dev>
function setStatus(text) {
	// <dev>
	if (heldStatus.length)
		text = heldStatus;
	// </dev>
	if (text === status)
		return;
	status = text;
	log("status: " + text);
	// These conditions need an action of the user: the text that explains them opens by itself.
	// "In use by another Spin" is not one of them: a Set with a Spin on each of three tracks is usual, and
	// the text would cover the knobs of two of them. A click on the status opens it.
	showHelp(text === "surface" || text === "old" || text === "controls" || text === "silent");
	if (helpOpen)
		palette = -1;
	redraw();
}

// A message of the Twister (from the observers of the controls).
function twisterInput(bytes) {
	// Only from the Twister that answered, and only while this device has it. A different controller
	// on the same control surface can send the same controller numbers.
	if (!model.connected || shared.owner !== instanceName)
		return;
	misses = 0;
	wake();
	model.receive(bytes);
	model.sync(send);
	if (askTask.interval > 1000 && model.anyPushed())
		askTask.interval = 1000;
}
function send_receive_sysex() {
	const a = arrayfromargs(arguments);
	askedAt = 0;
	surfaceSilent = false;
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
	// to the parameter when the knob stops (and all the time while Live records automation).
	if (source === "live") {
		dirty[bank][knob] = 0;
		pending.delete(bank * KNOBS + knob);
	}
	else {
		dirty[bank][knob] = Date.now();
		pending.add(bank * KNOBS + knob);
	}
	sendMapValue(slotOf(SLOT_KNOB, bank, knob));
	sendMapValue(slotOf(SLOT_MOD, bank, knob));
	if (bank === model.activeBank)
		redraw();
};
model.onGate = function (bank, knob, source) {
	if (source !== "live") {
		// The hand of the user changed the gate. When this goes to the push parameter in Live: see
		// gateWrite in spin_logic.js. While Live records, the pushes become automation of the push
		// parameter. While such automation plays, the write stops it: the hand wins, as with a knob.
		const on = model.gate[bank][knob];
		const toggle = model.knobs[bank][knob].action === core.PUSH_TOGGLE;
		// The question to Live is only necessary when nothing else decides.
		const plays = !toggle && !recording && !(!on && gateParam[bank][knob]) && gateAutomationPlays(bank, knob);
		if (logic.gateWrite(toggle, recording, plays, on, gateParam[bank][knob]))
			writeGate(bank, knob, on);
	}
	sendMapValue(slotOf(SLOT_PUSH, bank, knob));
	if (bank === model.activeBank)
		redraw();
};
model.onTouch = function (bank, knob) {
	// "Follow": the strip shows the knob that the user touches on the Twister. Not while the user
	// selects a control in Live or a color for the knob that the strip shows.
	const now = Date.now();
	if (bank !== model.activeBank)
		return;
	const still = logic.followAllowed(now, touchedAt[selected], editedAt, 300, 2000);
	touchedAt[knob] = now;
	if (model.follow && started && picking < 0 && palette < 0 && !drag && !mousePush && knob !== selected && still) {
		selectKnob(knob);
		redraw();
	}
};

function writeGate(bank, knob, on) {
	if (gateParam[bank][knob] === on)
		return;
	gateParam[bank][knob] = on;
	if (gateObjects)
		gateObjects[bank][knob].message("set", on ? 1 : 0);
}
// True if automation of the push parameter of a knob plays now (Live's automation_state 1; 2 is
// automation that the user stopped with a change by hand).
let gateParameterIds = null;   // [bank][knob] the id of the push parameter in Live (see watchAutomation)
let gateProbe = null;
function gateAutomationPlays(bank, knob) {
	const id = gateParameterIds ? gateParameterIds[bank][knob] : 0;
	if (!id)
		return false;
	try {
		if (!gateProbe)
			gateProbe = new LiveAPI("id " + id);
		else
			gateProbe.id = id;
		return Number([].concat(gateProbe.get("automation_state"))[0]) === 1;
	}
	catch (error) {
		return false;
	}
}
// A push parameter of a knob that is not a toggle must not stay on (after the action of the knob changed).
function tidyGates(bank) {
	for (let k = 0; k < KNOBS; ++k)
		if (model.knobs[bank][k].action !== core.PUSH_TOGGLE && !model.gate[bank][k])
			writeGate(bank, k, false);
}

// ---- recording ----
// Live records automation of a parameter when the parameter changes while Live records and
// "Automation Arm" is on (tested in Live 13: a value that this script writes is recorded, and a write
// to a parameter with automation stops that automation, as a move of the control by the user does).
let recording = false;
const songState = {record_mode: 0, session_record: 0, session_automation_record: 0};
let songWatches = [];
function songCallback() {
	let a = arrayfromargs(arguments);
	if (a.length === 1 && Array.isArray(a[0]))
		a = a[0];
	if (a.length < 2 || songState[a[0]] === undefined)
		return;
	songState[a[0]] = Number(a[1]) ? 1 : 0;
	const now = !!((songState.record_mode || songState.session_record) && songState.session_automation_record);
	if (now !== recording) {
		// The values that wait go to Live now: the end of a move must not stay out of the recording
		// for longer than necessary.
		flushPending();
		recording = now;
		log("recording " + (recording ? "on" : "off"));
	}
}
// All values that wait for their write go to Live now.
function flushPending() {
	for (const key of Array.from(pending))
		commit(Math.floor(key / KNOBS), key % KNOBS);
}
function watchSong() {
	songWatches = [];
	for (const property of Object.keys(songState)) {
		try {
			const api = new LiveAPI(songCallback, "live_set");
			api.property = property;
			songWatches.push(api);
		}
		catch (error) {
			// With no observer the device does not know that Live records. It works as when Live does not record.
			log("observer of " + property + ": " + error);
		}
	}
}
// The face draws the bank buttons (see paintRail): only the number boxes of the knobs follow the bank here.
function showBank() {
	showValueBoxes();
}
// Each knob parameter of the bank in use has a number box of Live on the face, in the place of the
// value text. It has no color: the face draws the value. It gives the knob what each control of Live
// has: a right-click (Show Automation, Edit MIDI Map, Map to Macro), the mark of automation, a value
// that the user types. The boxes of the other banks are hidden, and all are hidden while the palette or
// the help text is open (they are in front of the face and would take the clicks).
// The box is at the line of the value, which is higher for a knob with no name.
let valueBoxKey = "";
function valueBoxState() {
	let named = "";
	for (let k = 0; k < KNOBS; ++k)
		named += knobName(model.activeBank, k).length ? "n" : "-";
	return model.activeBank + " " + (palette >= 0 || helpOpen) + " " + named;
}
function showValueBoxes() {
	if (!knobObjects)
		return;
	const open = palette >= 0 || helpOpen;
	valueBoxKey = valueBoxState();
	for (let b = 0; b < BANKS; ++b)
		for (let k = 0; k < KNOBS; ++k) {
			const shown = b === model.activeBank && !open;
			if (shown) {
				const line = knobName(b, k).length ? VALUE_LINE : LONE_VALUE_LINE;
				attribute(knobObjects[b][k], "presentation_rect", [cellX(k) + TEXT_X, cellY(k) + line - 6.5, 44, 11]);
			}
			attribute(knobObjects[b][k], "hidden", [shown ? 0 : 1]);
		}
}
const valueBoxTask = new Task(showValueBoxes, this);
// A reset of a knob with a Remote map goes to the default of its control (a volume to 0 dB, not to silence).
model.remoteDefault = function (bank, knob) {
	const slot = slotOf(SLOT_KNOB, bank, knob);
	return mapId[slot] ? mapDefault[slot] : null;
};
model.onBank = function (source) {
	log("bank " + (model.activeBank + 1) + " (" + source + ")");
	cancelPick();
	palette = -1;
	// A name that the user typed and did not confirm is for the knob of the old bank.
	commitName();
	touchedAt.fill(0);
	wake();
	watchAutomation();
	showBank();
	refreshStrip();
	redraw();
};
model.onFirmware = function () {
	redraw();
};

// Writes the value of a knob to its Live parameter. "set" changes the parameter with no output.
function writeKnob(bank, knob) {
	lastWrite[bank][knob] = Date.now();
	lastWritten[bank][knob] = model.position[bank][knob];
	if (knobObjects)
		knobObjects[bank][knob].message("set", model.position[bank][knob] * 100);
}
// The knob came to rest: its value goes to the Live parameter.
function commit(bank, knob) {
	dirty[bank][knob] = 0;
	pending.delete(bank * KNOBS + knob);
	writeKnob(bank, knob);
}

// Something happened: the steps come each 10 ms again (see the end of tickTask).
function wake() {
	lastActivity = Date.now();
	if (tickTask.interval !== 10 && started) {
		// The slow step that waits now can be 100 ms away. Start the fast steps at once.
		tickTask.cancel();
		tickTask.interval = 10;
		tickTask.repeat(-1, 10);
	}
}

let lastTick = Date.now();
const tickTask = new Task(function () {
	const now = Date.now();
	const seconds = Math.min(0.5, (now - lastTick) / 1000);
	lastTick = now;
	// A different Spin device took the Twister (this device did not run for some seconds, so its
	// claim was old). Stop at once: two devices must not send to the Twister.
	if (surface && shared.owner !== instanceName)
		stopTwister("other");
	keepClaim();
	model.tick(seconds, send);
	for (const key of pending) {
		const b = Math.floor(key / KNOBS), k = key % KNOBS;
		const held = !!(drag && drag.bank === b && drag.knob === k);
		const what = logic.writeDecision(now, dirty[b][k], lastWrite[b][k], lastWritten[b][k] !== model.position[b][k],
			recording, held, COMMIT_DELAY, STREAM_INTERVAL);
		if (what === "commit")
			commit(b, k);
		else if (what === "stream")
			writeKnob(b, k);
	}
	// Many things can ask for a new strip in one moment (128 maps when a Live Set loads). One is sufficient.
	if (stripDirty) {
		refreshStrip();
		redraw();
	}
	if (noticeUntil && now >= noticeUntil) {
		noticeUntil = 0;
		noticeText = "";
		redraw();
	}
	// With nothing to do, a step each 100 ms is sufficient (the claim on the Twister, "native mode on"
	// each second, the settings of one knob each half second). A device that does nothing must not
	// run 100 times each second: a Live Set can have more than one Spin.
	const busy = now - lastActivity < 1000 || pending.size > 0 || model.resendDelay > 0 || model.anyPushed()
		|| (model.active() && (model.resend || model.syncPending)) || noticeUntil > 0 || stripDirty;
	const interval = busy ? 10 : 100;
	if (tickTask.interval !== interval)
		tickTask.interval = interval;
}, this);
tickTask.interval = 10;

// From the knob parameters: "knob <0 to 63> <0 to 100>". Live sends this when a Live Set loads, for
// automation, and for undo.
function knob(index, value) {
	const b = Math.floor(index / KNOBS), k = index % KNOBS;
	if (b < 0 || b >= BANKS)
		return;
	if (dirty[b][k]) {
		// The user moves this knob at this moment, and Live moves its parameter too (automation plays).
		// The hand wins: its value goes to the parameter now. Live then stops the automation of this
		// parameter, as it does when the user moves an automated control (tested in Live 13).
		if (Math.abs(value / 100 - model.position[b][k]) > 1e-4)
			writeKnob(b, k);
		return;
	}
	model.setPosition(b, k, value / 100, "live");
	// Live has this value now, also if the last write of the script was a different one.
	lastWritten[b][k] = model.position[b][k];
	// The Twister shows only the bank in use.
	if (b === model.activeBank) {
		wake();
		model.sync(send);
	}
}
// From the push parameters: "gate <0 to 63> <0 or 1>".
function gate(index, value) {
	const b = Math.floor(index / KNOBS), k = index % KNOBS;
	if (b < 0 || b >= BANKS)
		return;
	gateParam[b][k] = value !== 0;
	if (logic.handKeepsGate(model.pushed[b][k], model.knobs[b][k].action === core.PUSH_TOGGLE, model.gate[b][k], value !== 0)) {
		// The user holds this knob down, and Live gives its push parameter a different value (automation
		// plays). The hand wins: its state goes back to the parameter. Live then stops the automation of
		// this parameter, as it does when the user moves an automated control.
		writeGate(b, k, model.gate[b][k]);
		return;
	}
	model.setGate(b, k, value !== 0, "live");
	if (b === model.activeBank) {
		wake();
		model.sync(send);
	}
}
// From a bank button: "bankbutton <0 to 3>".
function bankbutton(bank) {
	wake();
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
	else if (which === BANKS)
		changed = model.deviceFromList(list);
	if (changed) {
		log("settings loaded: " + (which < BANKS ? "bank " + (which + 1) : "device"));
		// The ranges of the maps are settings. The parameters in Live must follow them.
		if (which < BANKS)
			sendBankMapValues(which);
		refreshStrip();
		redraw();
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
// The settings panels
// ---------------------------------------------------------------------------

// Shows the settings of the selected knob in the controls of the panels. "set" changes a control with no output.
function refreshStrip() {
	if (!started)
		return;
	const bank = model.activeBank;
	const k = model.knobs[bank][selected];
	stripDirty = false;
	shownBank = bank;
	shownKnob = selected;
	// The words go as separate items. One item with a space gets quotes in the text box.
	ui.name.message.apply(ui.name, ["set"].concat(k.name.length ? k.name.split(" ") : []));
	ui.style.message("set", k.style);
	ui.bipolar.message("set", k.bipolar ? 1 : 0);
	ui.action.message("set", k.action);
	ui.copy.message("set", 0);
	ui.resolution.message("set", model.resolution);
	ui.speed.message("set", model.speedSensitive ? 1 : 0);
	ui.use.message("set", useSwitch ? 1 : 0);
	ui.follow.message("set", model.follow ? 1 : 0);
	// The maps: the button shows the name of the parameter.
	// The two boxes of the knob map show the range of the map that the knob has. Remote: the two ends
	// of the control (0 to 100 %). Mod: what the knob adds (-100 to 100 %); a bipolar knob has one
	// number, its depth.
	const turnSlot = knobSlot(bank, selected);
	const mod = slotType(turnSlot) === SLOT_MOD;
	// A knob with no map shows what a new map gets: Mod, with a depth (a new Mod map makes the knob bipolar).
	const depthOnly = mod && (k.bipolar || !mapId[turnSlot]);
	const limits = mod ? [-100, 100] : [0, 100];
	for (const end of ["min", "max"])
		attribute(ui[end + "knob"], "_parameter_range", limits);
	attribute(ui.minknob, "annotation", [mod ? RANGE_INFO.modMin : RANGE_INFO.min]);
	attribute(ui.maxknob, "annotation", [depthOnly ? RANGE_INFO.depth : mod ? RANGE_INFO.modMax : RANGE_INFO.max]);
	attribute(ui.maxknob, "annotation_name", [depthOnly ? "Depth" : "Max"]);
	const parts = [["knob", turnSlot, mod ? k.modMin : k.min, mod ? k.modMax : k.max], ["push", slotOf(SLOT_PUSH, bank, selected), k.pushMin, k.pushMax]];
	for (const part of parts) {
		const slot = part[1];
		const mapped = mapId[slot] !== 0;
		// The user can change the name of the control in Live (a macro, a device). Read it again, but
		// not each time: with "Follow" the strip changes often.
		if (mapped && Date.now() - describedAt[slot] > 2000)
			describeMap(slot);
		const button = ui["map" + part[0]];
		button.message("text", mapped ? shortName(mapName[slot] || "Mapped", 16) : "Map");
		button.message("set", picking === slot ? 1 : 0);
		// Info View of Live: where the control is.
		button.message("annotation", MAP_INFO[part[0]] + (mapped && mapPath[slot].length ? " Now: " + mapPath[slot] + "." : ""));
		// The button that removes the map is a switch of Live that goes off again at once (a button of
		// Live is round, a switch has the shape of the Map button).
		ui["unmap" + part[0]].message("set", 0);
		ui["unmap" + part[0]].message("hidden", mapped ? 0 : 1);
		// With no map there is no button that removes it: the Map button then goes to the edge of the panel.
		attribute(button, "presentation_rect", [MAPS_C, part[0] === "knob" ? ROW_2 : ROW_4,
			MAPS_R - MAPS_C - (mapped ? UNMAP_W + 2 : 0), 15]);
		// The range means nothing with no map: it is gray then, as a control of Live that has no use
		// at the moment.
		for (const end of ["min", "max"]) {
			ui[end + part[0]].message("set", part[end === "min" ? 2 : 3]);
			attribute(ui[end + part[0]], "active", [mapped ? 1 : 0]);
			// Live leaves the number of a box that is not active white (tested): the script makes it gray.
			attribute(ui[end + part[0]], "textcolor", rangeTextColor(mapped));
			ui[end + part[0]].message("hidden", part[0] === "knob" && end === "min" && depthOnly ? 1 : 0);
		}
	}
	// Mod / Remote is gray for a knob with no map: a new map starts in Mod.
	ui.modeknob.message("set", slotType(parts[0][1]) === SLOT_MOD ? 1 : 0);
	attribute(ui.modeknob, "active", [mapId[parts[0][1]] ? 1 : 0]);
	ui.help.message("set", helpOpen ? 1 : 0);
}

// The color of the number in a box of a range: the text color of Live, or gray for a knob with no map.
function rangeTextColor(mapped) {
	if (!theme)
		readTheme();
	const part = mapped ? 1 : 0.42;
	return [0, 1, 2].map(function (i) {
		return (theme.field[i] + (theme.text[i] - theme.field[i]) * part) / 255;
	}).concat([1]);
}

// Gives an attribute to a control, only when the value is new (a message for each redraw is not necessary).
const attributeCache = new Map();
function attribute(object, name, values) {
	const key = object.varname + " " + name, text = values.join("\u0001");
	if (attributeCache.get(key) === text)
		return;
	attributeCache.set(key, text);
	object.message.apply(object, [name].concat(values));
}
const RANGE_INFO = {
	min: "Remote: the value of the control in Live when the knob is fully left. 0 % is the bottom of its range, 100 % the top. Min can be above Max: the knob then works backwards.",
	max: "Remote: the value of the control in Live when the knob is fully right. 0 % is the bottom of its range, 100 % the top. Max can be below Min: the knob then works backwards.",
	modMin: "Mod, unipolar knob: what the knob adds to the control when it is fully left, in percent of the range of the control. A number below 0 takes away.",
	modMax: "Mod, unipolar knob: what the knob adds to the control when it is fully right, in percent of the range of the control. A number below 0 takes away.",
	depth: "Mod depth: how far the knob moves the control each way from its center, in percent of the range of the control. At the center the knob adds nothing. A number below 0 turns the direction.",
};
const MAP_INFO = {
	knob: "Click Map, then click a control in Live. The selected knob then controls it. The button shows the name of the control.",
	push: "Click Map, then click a control in Live. The push of the selected knob then controls it. The button shows the name of the control.",
};

function shortName(name, length) {
	return name.length > length ? name.slice(0, length - 1) + "\u2026" : name;
}

// Selects the knob whose settings the strip shows.
// A name that the user typed and did not confirm with Return: the text box gives it now, so it is not
// lost (the text box gives its text for a bang). The name is for the knob that the strip shows.
function commitName() {
	if (started && ui.name)
		ui.name.message("bang");
}
function selectKnob(knob) {
	if (knob === selected)
		return;
	cancelPick();
	commitName();
	selected = knob;
	// A message about the old knob is not for the new one.
	noticeUntil = 0;
	noticeText = "";
	refreshStrip();
}

// From a control of the settings: "setting <name> <value...>".
function setting() {
	// Live sends the values of the controls when the device loads. They are not settings.
	if (!started)
		return;
	wake();
	const a = arrayfromargs(arguments);
	const name = a[0];
	const bank = model.activeBank;
	let changed = false;
	if (name === "name") {
		// textedit sends "text" and then the words. The name is for the knob that the strip shows: the
		// text box also gives its text when a different knob or bank is selected (see commitName).
		const words = a.slice(1);
		if (words[0] === "text")
			words.shift();
		if (model.setKnob(shownBank, shownKnob, {name: words.join(" ")})) {
			editedAt = Date.now();
			saveBank(shownBank);
			if (shownBank === bank && shownKnob === selected)
				refreshStrip();
			redraw();
		}
		return;
	}
	editedAt = Date.now();
	if (name === "bipolar") {
		const keep = modValues(bank);
		const change = {bipolar: a[1] !== 0};
		// A default that the user set is a place of the knob. With the other polarity that place means a
		// different thing, so the knob has its usual default again.
		const old = model.knobs[bank][selected];
		if (old.home >= 0 && change.bipolar !== old.bipolar) {
			change.home = -1;
			say("Knob " + (selected + 1) + " has its usual default again");
		}
		changed = model.setKnob(bank, selected, change);
		changed = keepModValues(bank, keep) || changed;
		refreshStrip();  // a Mod map shows one box (bipolar: the depth) or two (unipolar)
	}
	else if (name === "style")
		changed = model.setKnob(bank, selected, {style: a[1]});

	else if (name === "action") {
		changed = model.setKnob(bank, selected, {action: a[1]});
		tidyGates(bank);
	}
	else if (name === "copy") {
		// The menu "More...".
		const keep = modValues(bank);
		// A knob whose push has a map keeps what its push does: a Toggle that is on must not go off, and
		// the control that it switches in Live with it.
		const pushMapped = [];
		for (let k = 0; k < KNOBS; ++k)
			pushMapped.push(!!mapId[slotOf(SLOT_PUSH, bank, k)]);
		if (a[1] === 1)
			changed = model.copyKnob(bank, selected, spin.COPY_ROW, false, pushMapped);
		else if (a[1] === 2)
			changed = model.copyKnob(bank, selected, spin.COPY_COLUMN, false, pushMapped);
		else if (a[1] === 3)
			changed = model.copyKnob(bank, selected, spin.COPY_ALL, false, pushMapped);
		else if (a[1] === 4)
			changed = model.copyKnob(bank, selected, spin.COPY_ALL, true);
		else if (a[1] === 5) {
			// The place of the knob now is its default: a reset and a double-click go there.
			changed = model.setKnob(bank, selected, {home: model.position[bank][selected]});
			say("Default of knob " + (selected + 1) + ": " + knobText(bank, selected));
		}
		else if (a[1] === 6) {
			changed = model.setKnob(bank, selected, {home: -1});
			say("Default of knob " + (selected + 1) + ": the usual one");
		}
		else if (a[1] === 7) {
			changed = resetKnobSettings(bank, selected);
			tidyGates(bank);
			say("Knob " + (selected + 1) + " has its first settings again");
			refreshStrip();
		}
		else if (a[1] === 8 || a[1] === 9) {
			// "Map knobs in a row": after each map, the next knob with no map waits for a click.
			// "Map a device": one click on a control of a device gives its controls to the knobs.
			pickMode = a[1] === 8 ? "row" : "device";
			startPick(knobSlot(bank, selected), true);
			say(a[1] === 8 ? "Click a control in Live for each knob. Click Map to stop." : "Click one control of the device in Live");
			refreshStrip();
		}
		else if (a[1] === 10) {
			for (let k = 0; k < KNOBS; ++k)
				changed = resetKnobSettings(bank, k) || changed;
			tidyGates(bank);
			say("The knobs of bank " + (bank + 1) + " have their first settings again");
			refreshStrip();
		}
		if (a[1] >= 1 && a[1] <= 4) {
			changed = keepModValues(bank, keep) || changed;
			tidyGates(bank);
			say(changed ? "Copied" : "Nothing to copy: the knobs are the same");
		}
		ui.copy.message("set", 0);
	}
	else if (name === "follow") {
		if ((a[1] !== 0) !== model.follow) {
			model.follow = a[1] !== 0;
			saveDevice();
		}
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
		// A Map button that waits for a click must not make a new map after this.
		cancelPick();
		setMap(slotOf(SLOT_KNOB, bank, selected), 0, true);
		setMap(slotOf(SLOT_MOD, bank, selected), 0, true);
		refreshStrip();
	}
	else if (name === "unmappush") {
		cancelPick();
		setMap(slotOf(SLOT_PUSH, bank, selected), 0, true);
		refreshStrip();
	}
	else if (name === "modeknob") {
		// Mod / Remote: the map of the knob goes to the object of the other type.
		const from = knobSlot(bank, selected);
		const to = slotOf(a[1] !== 0 ? SLOT_MOD : SLOT_KNOB, bank, selected);
		if (mapId[from] && from !== to && slotType(to) === SLOT_MOD && parameterHasSteps(mapId[from]))
			// Live can not modulate a control with steps. The map stays as it is.
			say("A control with steps can not have Mod");
		else if (mapId[from] && from !== to) {
			if (picking === from)
				cancelPick();
			changed = userMap(to, mapId[from]);
		}
		refreshStrip();
	}
	else if (name === "use") {
		useSwitch = a[1] !== 0;
		applyUse();
	}
	else if (name === "help") {
		// The Help button: the text that explains the status opens on the face.
		showHelp(a[1] !== 0);
		palette = -1;
	}
	else if (name === "minknob" || name === "maxknob" || name === "minpush" || name === "maxpush") {
		const change = {};
		// The boxes of the knob map hold the range of a Mod map while the knob has a Mod map.
		const mod = mapId[slotOf(SLOT_MOD, bank, selected)] !== 0;
		const keys = mod ? {minknob: "modMin", maxknob: "modMax"} : {minknob: "min", maxknob: "max"};
		change[keys[name] || {minpush: "pushMin", maxpush: "pushMax"}[name]] = a[1];
		changed = model.setKnob(bank, selected, change);
		for (const type of name.slice(3) === "knob" ? [SLOT_KNOB, SLOT_MOD] : [SLOT_PUSH])
			sendMapValue(slotOf(type, bank, selected));
	}
	if (changed)
		saveBank(bank);
	model.sync(send);
	redraw();
}

// The settings of a knob as in a new device. Its value and its maps stay. The things that give a mapped
// control its value stay too, so the control does not move: the polarity and the range of a map that
// the knob has. Returns true if a setting changed.
function resetKnobSettings(bank, knob) {
	const fresh = spin.defaultKnob(bank), now = model.knobs[bank][knob];
	// What a control in Live depends on stays (see spin_logic.js): the control must not move or switch.
	const turnMapped = !!(mapId[slotOf(SLOT_KNOB, bank, knob)] || mapId[slotOf(SLOT_MOD, bank, knob)]);
	for (const key of logic.settingsKeptOnReset(turnMapped, !!mapId[slotOf(SLOT_PUSH, bank, knob)]))
		fresh[key] = now[key];
	return model.setKnob(bank, knob, fresh);
}

// What each knob of a bank with a Mod map adds to its control now (null: no Mod map).
function modValues(bank) {
	const values = [];
	for (let k = 0; k < KNOBS; ++k)
		values.push(mapId[slotOf(SLOT_MOD, bank, k)] ? model.modValue(bank, k) : null);
	return values;
}
// After a change of settings (Unipolar / Bipolar, a copy): a knob with a Mod map goes to the place where
// it adds the same as before, so the control in Live does not jump. Then all maps of the bank get their
// values again, because the same place of a knob can mean a different value now.
// A range that can not give that value becomes wider (a bipolar knob that takes away can not do that as
// a unipolar knob with the range 0 to 100). Returns true if a range changed.
function keepModValues(bank, before) {
	let changed = false;
	for (let k = 0; k < KNOBS; ++k) {
		if (before[k] === null || Math.abs(model.modValue(bank, k) - before[k]) < 1e-9)
			continue;
		const s = model.knobs[bank][k];
		const r = logic.modRangeFor(before[k], s.bipolar, s.modMin, s.modMax);
		if (r.widened) {
			model.setKnob(bank, k, {modMin: r.modMin, modMax: r.modMax});
			changed = true;
			say("Knob " + (k + 1) + (s.bipolar ? ": depth now " + r.modMax + " %" : ": Mod range now " + r.modMin + " to " + r.modMax + " %")
				+ ", so it adds the same");
		}
		if (r.position !== null && model.setPosition(bank, k, r.position, "panel"))
			commit(bank, k);
	}
	sendBankMapValues(bank);
	return changed;
}

function setColor(color) {
	const bank = model.activeBank;
	const change = palette === 1 ? {pushColor: color} : {color: color};
	if (model.setKnob(bank, selected, change))
		saveBank(bank);
	model.sync(send);
	redraw();
}

// "Use Twister" or the on / off button of the device changed. Spin uses the Twister only with the two on.
function applyUse() {
	const want = useSwitch && deviceOn;
	if (want === model.enabled) {
		if (!want)
			setStatus(deviceOn ? "off" : "deviceoff");
		return;
	}
	model.setEnabled(want, send);
	useChanged();
}
// The on / off button of the device in Live (its first parameter, "Device On").
let deviceOnWatch = null;
function deviceOnCallback(args) {
	if (args[0] !== "value")
		return;
	const on = Number(args[1]) !== 0;
	if (on === deviceOn)
		return;
	deviceOn = on;
	log("device " + (on ? "on" : "off"));
	// Live stops a device that is off. A value that waits goes to Live before that.
	if (!on)
		flushPending();
	if (started)
		applyUse();
}
// Live draws its mark of automation (a dot) at the left of the number box of a knob. The text of the
// value moves to the right for a knob that has automation, so the dot is not on the text.
// One observer for each of the 16 knobs of the bank in use: no work while nothing changes.
let knobParameterIds = null;                      // [bank][knob] the id of the parameter of the knob in Live
const automationWatches = [];                     // [knob]
const automated = new Array(KNOBS).fill(false);   // [knob] the knob of the bank in use has automation
function automationCallback(knob) {
	return function (args) {
		if (args[0] !== "automation_state")
			return;
		const state = Number(args[1]) !== 0;
		if (automated[knob] !== state) {
			automated[knob] = state;
			redraw();
		}
	};
}
let automationTries = 0;
const automationTask = new Task(function () { watchAutomation(); }, this);
function watchAutomation() {
	try {
		if (!knobParameterIds) {
			const ids = [], pushIds = [];
			for (let b = 0; b < BANKS; ++b) {
				ids.push(new Array(KNOBS).fill(0));
				pushIds.push(new Array(KNOBS).fill(0));
			}
			const probe = new LiveAPI("this_device");
			const list = [].concat(probe.get("parameters")).filter(function (item) { return item !== "id"; }).map(Number);
			for (const id of list) {
				probe.id = id;
				const found = /^Bank (\d) (Knob|Push) (\d+)$/.exec([].concat(probe.get("name")).join(" "));
				if (found)
					(found[2] === "Knob" ? ids : pushIds)[Number(found[1]) - 1][Number(found[3]) - 1] = id;
			}
			// In the first moment of a device Live does not have its parameters yet: ask again later.
			let found = 0;
			for (let b = 0; b < BANKS; ++b)
				for (let k = 0; k < KNOBS; ++k)
					found += ids[b][k] ? 1 : 0;
			if (found < BANKS * KNOBS) {
				if (++automationTries <= 20)
					automationTask.schedule(500);
				else
					log("observers of automation: Live gave " + found + " of the " + BANKS * KNOBS + " knob parameters");
				return;
			}
			knobParameterIds = ids;
			gateParameterIds = pushIds;
			// Live can attach the automation to a new device a moment after it gives the parameters, and
			// then it sends no message. So read the states one more time.
			automationTask.schedule(2000);
		}
		for (let k = 0; k < KNOBS; ++k) {
			const id = knobParameterIds[model.activeBank][k];
			if (!id)
				continue;
			if (!automationWatches[k])
				automationWatches[k] = new LiveAPI(automationCallback(k), "id " + id);
			else {
				automationWatches[k].property = "";
				automationWatches[k].id = id;
			}
			automated[k] = Number([].concat(automationWatches[k].get("automation_state"))[0]) !== 0;
			automationWatches[k].property = "automation_state";
		}
	}
	catch (error) {
		log("observers of automation: " + error);
	}
}

function watchDeviceOn() {
	try {
		deviceOnWatch = new LiveAPI(deviceOnCallback, "this_device parameters 0");
		deviceOnWatch.property = "value";
	}
	catch (error) {
		log("observer of the on / off button: " + error);
	}
}

function useChanged() {
	if (!model.enabled)
		stopTwister(deviceOn ? "off" : "deviceoff");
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
	lastSent[slot] = value;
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

// The name of an object of Live (a track, a device), or "".
function liveName(path) {
	try {
		const api = new LiveAPI(path);
		if (!api || api.id == 0)
			return "";
		return [].concat(api.get("name")).join(" ");
	}
	catch (error) {
		return "";
	}
}

// Where a parameter of Live is: "Track > Device > Name". Many controls have the same name
// ("Frequency", "Dry/Wet"), so the name alone does not tell the user which one a knob controls.
function targetPath(api, name) {
	const words = String(api.unquotedpath).split(" ");
	let track = "";
	if (words[1] === "tracks" || words[1] === "return_tracks")
		track = liveName(words.slice(0, 3).join(" "));
	else if (words[1] === "master_track")
		track = "Main";
	let device = "";
	const at = words.lastIndexOf("parameters");
	if (at > 0)
		device = liveName(words.slice(0, at).join(" "));
	else if (words.indexOf("mixer_device") >= 0)
		device = "Mixer";
	return [track, device, name].filter(function (x) { return x.length > 0; }).join(" \u203a ");
}

// Reads what the script must know about the parameter of a slot: name, place, ends of its travel.
const describedAt = new Array(MAP_SLOTS).fill(0);
const mapDefault = new Array(MAP_SLOTS).fill(null);  // the default of the control, 0 to 1 of its travel
function describeMap(slot) {
	const id = mapId[slot];
	describedAt[slot] = Date.now();
	mapDefault[slot] = null;
	mapApi[slot] = null;
	mapName[slot] = "";
	mapPath[slot] = "";
	mapLow[slot] = 0;
	mapHigh[slot] = 1;
	textCache[Math.floor(slot / KNOBS) % BANKS][slot % KNOBS] = null;
	if (!id)
		return;
	try {
		const api = new LiveAPI("id " + id);
		if (!api || api.id == 0)
			return;
		mapName[slot] = [].concat(api.get("name")).join(" ");
		mapPath[slot] = targetPath(api, mapName[slot]);
		const low = Number([].concat(api.get("min"))[0]), high = Number([].concat(api.get("max"))[0]);
		if (high > low) {
			mapLow[slot] = low;
			mapHigh[slot] = high;
			const usual = Number([].concat(api.get("default_value"))[0]);
			if (isFinite(usual))
				mapDefault[slot] = Math.min(1, Math.max(0, (usual - low) / (high - low)));
		}
		mapApi[slot] = api;
	}
	catch (error) {
		log("map " + slotText(slot) + ": " + error);
	}
}

// The value that the control of a Mod map has with what its knob adds, in the words of Live ("1.4 kHz").
// Live gives the value of the control with nothing added. Other things can modulate the control too, so
// this is the value from this knob only. "": not known.
// base: the value in Live, 0 to 1 of the travel of the control (-1: not known).
let modResultCache = {key: "", time: 0, text: "", base: -1};
function modInfo(bank, knob) {
	const slot = slotOf(SLOT_MOD, bank, knob);
	if (!mapId[slot] || !mapApi[slot])
		return {text: "", base: -1};
	const key = mapId[slot] + " " + model.modValue(bank, knob);
	const now = Date.now();
	// The value in Live can change with no message to this device: read it again after a moment.
	if (modResultCache.key === key && now - modResultCache.time < 250)
		return modResultCache;
	let result = "", place = -1;
	try {
		const base = Number([].concat(mapApi[slot].get("value"))[0]);
		const low = mapLow[slot], high = mapHigh[slot];
		const value = Math.min(high, Math.max(low, base + model.modValue(bank, knob) * (high - low)));
		result = [].concat(mapApi[slot].call("str_for_value", value)).join(" ");
		if (high > low && isFinite(base))
			place = Math.min(1, Math.max(0, (base - low) / (high - low)));
	}
	catch (error) {
		result = "";
	}
	modResultCache = {key: key, time: now, text: result, base: place};
	return modResultCache;
}
function modResult(bank, knob) {
	return modInfo(bank, knob).text;
}

// The value of the control of a map at a place of its travel (0 to 1), in the words of Live. "": not known.
const controlTextCache = new Map();
function controlText(slot, place) {
	if (!mapId[slot] || !mapApi[slot])
		return "";
	const key = mapId[slot] + " " + place;
	let result = controlTextCache.get(key);
	if (result === undefined) {
		try {
			result = [].concat(mapApi[slot].call("str_for_value", mapLow[slot] + (mapHigh[slot] - mapLow[slot]) * place)).join(" ");
		}
		catch (error) {
			result = "";
		}
		if (controlTextCache.size > 200)
			controlTextCache.clear();
		controlTextCache.set(key, result);
	}
	return result;
}

// The value of a knob as the face shows it. A knob with a Remote map shows the value of its control
// in the words of Live ("1.2 kHz", "-12 dB"). Other knobs show a percent.
function knobText(bank, knob) {
	// A knob with a Mod map shows what it adds, in percent of the range of the control.
	if (mapId[slotOf(SLOT_MOD, bank, knob)]) {
		const added = Math.round(model.modValue(bank, knob) * 1000) / 10;
		return (added > 0 ? "+" : "") + added + " %";
	}
	const slot = slotOf(SLOT_KNOB, bank, knob);
	if (!mapId[slot] || !mapApi[slot])
		return model.valueText(bank, knob);
	const k = model.knobs[bank][knob];
	const key = mapId[slot] + " " + model.position[bank][knob] + " " + k.min + " " + k.max;
	const cached = textCache[bank][knob];
	if (cached && cached.key === key)
		return cached.text;
	let text = "";
	try {
		const value = mapLow[slot] + (mapHigh[slot] - mapLow[slot]) * model.mapValue(SLOT_KNOB, bank, knob);
		text = [].concat(mapApi[slot].call("str_for_value", value)).join(" ");
	}
	catch (error) {
		text = "";
	}
	if (!text.length)
		text = model.valueText(bank, knob);
	textCache[bank][knob] = {key: key, text: text};
	return text;
}

// Gives a slot its parameter (id 0: none). tell: the live.remote~ object does not know it yet.
// exact: the knob is at the place that agrees with the value of the control (a map that the user makes).
function setMap(slot, id, tell, exact) {
	id = Number(id) || 0;
	if (tell && id)
		// One parameter can have one map. A new map takes the parameter from the old map.
		for (let other = 0; other < MAP_SLOTS; ++other)
			if (other !== slot && mapId[other] === id) {
				// Tell the user, if the old map was on a different knob (it can be in a bank that is not shown).
				if (other % (BANKS * KNOBS) !== slot % (BANKS * KNOBS))
					say("Moved from bank " + (Math.floor(other / KNOBS) % BANKS + 1) + " knob " + (other % KNOBS + 1)
						+ (slotType(other) === SLOT_PUSH ? " push" : ""));
				else if ((slotType(other) === SLOT_PUSH) !== (slotType(slot) === SLOT_PUSH))
					say("Moved from the " + (slotType(other) === SLOT_PUSH ? "push" : "turn") + " of this knob");
				setMap(other, 0, true);
			}
	const changed = id !== mapId[slot];
	if (changed) {
		// Values that wait for the old control of this slot must not go to the new one.
		lateValues.delete(slot);
		lateFinal.delete(slot);
	}
	// The user (or the script) gives this knob a map now: an older "Live did not accept" for the same
	// knob is not of interest.
	if (tell && refusedSlot >= 0 && refusedSlot % (BANKS * KNOBS) === slot % (BANKS * KNOBS))
		refusedSlot = -1;
	mapId[slot] = id;
	if (changed)
		describeMap(slot);
	if (tell && mapIdsObject)
		mapIdsObject.message(slot, "id", id);
	if (!changed)
		return;
	log("map " + slotText(slot) + ": " + (id ? "id " + id + " \"" + mapPath[slot] + "\"" : "none"));
	sendMapValue(slot);
	// Live does not take the value while it reports a new map. So the value goes again a moment later.
	// When Live gives a map back (undo, a loaded Live Set), the control does not have the value of its
	// knob, and the object ignores a value that is the same as its last value: a value that is a little
	// different must go first (see lateValueTask). A map that the user makes does not need that: the
	// knob is at the place of the control. So the control does not move at all, not for a moment.
	if (id) {
		if (exact)
			lateFinal.add(slot);
		else
			lateValues.add(slot);
		lateValueTask.schedule(30);
	}
	stripDirty = true;
	wake();
}

// The value that a parameter of Live has now, as a percent of its travel. null: not known.
function parameterPercent(id) {
	try {
		const api = new LiveAPI("id " + id);
		const value = Number([].concat(api.get("value"))[0]);
		const low = Number([].concat(api.get("min"))[0]), high = Number([].concat(api.get("max"))[0]);
		if (!(high > low) || !isFinite(value))
			return null;
		return 100 * (value - low) / (high - low);
	}
	catch (error) {
		return null;
	}
}
// A parameter with steps (a switch, a list of choices).
function parameterHasSteps(id) {
	try {
		return Number([].concat(new LiveAPI("id " + id).get("is_quantized"))[0]) !== 0;
	}
	catch (error) {
		return false;
	}
}

// A map that the user makes (a click on a control in Live, or the switch Mod / Remote), for a knob or
// a push. For a knob, the ring follows the type of the map, and the control in Live does not jump:
//   Mod: the knob becomes bipolar and goes to its center, where it adds nothing.
//   Remote: the knob becomes unipolar and goes to the value that the control has now.
// (The user can set Unipolar / Bipolar again after this, for example Bipolar for a pan control in Remote.)
// Returns true if a setting of the knob changed.
function userMap(slot, id) {
	let type = slotType(slot);
	const bank = Math.floor(slot / KNOBS) % BANKS, knob = slot % KNOBS;
	if (type === SLOT_PUSH) {
		// A toggle takes the state that the control has now (on: nearer to the "on" value of the map),
		// so the control does not change when the map is made. A gate can not do that: it is off while
		// the knob is not pushed.
		const k = model.knobs[bank][knob];
		// The control that the push has now goes away first: it must not get the state of the new control.
		if (mapId[slot] && mapId[slot] !== id)
			setMap(slot, 0, true);
		const now = parameterPercent(id);
		if (now !== null && k.action === core.PUSH_TOGGLE && k.pushMin !== k.pushMax && !model.pushed[bank][knob]) {
			if (model.setGate(bank, knob, Math.abs(now - k.pushMax) < Math.abs(now - k.pushMin), "panel"))
				model.sync(send);
		}
		userMapSlot = slot;
		userMapId = id;
		userMapTime = Date.now();
		// If the push has the state of the control, the control must not move at all (see setMap).
		setMap(slot, id, true, now !== null && Math.abs(now / 100 - model.mapValue(SLOT_PUSH, bank, knob)) < 0.005);
		return false;
	}
	// Live can not modulate a control with steps (tested in Live 13: it refuses the map, and the map was
	// gone with no message). Such a control gets a Remote map.
	if (type === SLOT_MOD && parameterHasSteps(id)) {
		type = SLOT_KNOB;
		slot = slotOf(SLOT_KNOB, bank, knob);
		say("A control with steps: mapped as Remote, not Mod");
	}
	const k = model.knobs[bank][knob];
	const changes = {bipolar: type === SLOT_MOD};
	// A default that the user set is a place of the knob. It means a different thing after the polarity
	// or the type of the map changed, so the knob has its usual default again.
	if (k.home >= 0 && (changes.bipolar !== k.bipolar || mapId[slotOf(SLOT_KNOB, bank, knob)] || mapId[slotOf(SLOT_MOD, bank, knob)]))
		changes.home = -1;
	// Mod: the center of the knob, where it adds nothing.
	let position = 0.5;
	let exact = true;
	if (type === SLOT_KNOB) {
		// Remote: the place of the knob that gives the control the value that it has now. Live gives the
		// value with nothing added. If this knob modulates the control now (the switch from Mod to
		// Remote), what the knob adds is a part of the value that the user hears.
		let percent = parameterPercent(id);
		if (percent === null) {
			position = null;
			exact = false;
		}
		else {
			if (mapId[slotOf(SLOT_MOD, bank, knob)] === id)
				percent += 100 * model.modValue(bank, knob);
			// The range of the map must hold that value. If not, the control would jump to the nearest
			// end of the range. So the range becomes wider (see spin_logic.js).
			const r = logic.remoteRangeFor(percent, k.min, k.max);
			if (r.widened)
				say("Range now " + r.min + " to " + r.max + " %: the control keeps its value");
			changes.min = r.min;
			changes.max = r.max;
			position = r.position;
		}
	}
	// The old map of the knob goes away first, so the old control does not move when the knob moves.
	setMap(slotOf(SLOT_KNOB, bank, knob), 0, true);
	setMap(slotOf(SLOT_MOD, bank, knob), 0, true);
	const changed = model.setKnob(bank, knob, changes);
	if (position !== null) {
		model.setPosition(bank, knob, position, "panel");
		commit(bank, knob);
	}
	userMapSlot = slot;
	userMapId = id;
	userMapTime = Date.now();
	setMap(slot, id, true, exact);
	model.sync(send);
	return changed;
}

// Live refused a map that the user made a moment ago ("mapped 0"). Mod: try Remote. Remote: tell the user.
let userMapSlot = -1, userMapId = 0, userMapTime = 0;
let refusedSlot = -1, refusedId = 0;
const refusedTask = new Task(function () {
	const slot = refusedSlot, id = refusedId;
	refusedSlot = -1;
	if (slot < 0 || mapId[slot])
		return;
	// The user gave the knob a different map in the mean time.
	const bank = Math.floor(slot / KNOBS) % BANKS, knob = slot % KNOBS;
	if (slotType(slot) !== SLOT_PUSH && (mapId[slotOf(SLOT_KNOB, bank, knob)] || mapId[slotOf(SLOT_MOD, bank, knob)]))
		return;
	if (slotType(slot) === SLOT_MOD) {
		say("Live refused Mod here: mapped as Remote");
		if (userMap(slotOf(SLOT_KNOB, Math.floor(slot / KNOBS) % BANKS, slot % KNOBS), id))
			saveBank(Math.floor(slot / KNOBS) % BANKS);
	}
	else
		say("Live did not accept this control");
	refreshStrip();
	redraw();
}, this);

// From a live.remote~ object: "mapreport <slot> id <n>" (its parameter, also after an undo in Live or
// when the parameter is deleted) and "mapreport <slot> mapped <0 or 1>".
function mapreport(slot, what, value) {
	if (slot < 0 || slot >= MAP_SLOTS)
		return;
	if (what !== "id" || (Number(value) || 0) !== mapId[slot])
		log("map " + slotText(slot) + ": report " + what + " " + value);
	if (what === "id")
		setMap(slot, value, false);
	else if (what === "mapped" && !value) {
		// Only for a map that the user made a moment ago. An undo in Live can give the same report.
		// The object can say "id 0" before it says "not mapped": then the slot is empty already.
		const fresh = slot === userMapSlot && Date.now() - userMapTime < 300;
		const id = mapId[slot] || (fresh ? userMapId : 0);
		if (!id)
			return;
		log("map " + slotText(slot) + ": Live did not accept id " + id);
		if (fresh) {
			refusedSlot = slot;
			refusedId = id;
			refusedTask.schedule(90);
		}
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
let pickStart = 0;         // the time when the wait for a click started
function startPick(slot, keepMode) {
	if (!pickerObject)
		return;
	const mode = keepMode ? pickMode : "one";
	if (picking >= 0 && picking !== slot)
		cancelPick();
	pickMode = mode;
	picking = slot;
	pickStart = Date.now();
	pickEndTask.cancel();
	log("map " + slotText(slot) + ": waiting for a click in Live");
	pickerObject.message("mapping", 1);
}
function cancelPick() {
	if (picking < 0)
		return;
	picking = -1;
	pickMode = "one";
	rowTask.cancel();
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
		pickMode = "one";
		refreshStrip();
	}
}, this);
// "Map knobs in a row": the next knob with no map waits for a click.
let rowNext = -1;
const rowTask = new Task(function () {
	if (pickMode !== "row" || rowNext < 0 || picking >= 0)
		return;
	selectKnob(rowNext);
	startPick(knobSlot(model.activeBank, rowNext), true);
	refreshStrip();
	redraw();
}, this);
// [knob] true: the knob of the bank has a map (Mod or Remote).
function turnMapped(bank) {
	const mapped = [];
	for (let k = 0; k < KNOBS; ++k)
		mapped.push(!!(mapId[slotOf(SLOT_KNOB, bank, k)] || mapId[slotOf(SLOT_MOD, bank, k)]));
	return mapped;
}
// "Map a device": the user clicked one control of a device. The knobs from `first` that have no map get
// the controls of that device, in the order of Live (the order of its pages on a Push).
function mapDevice(bank, first, id) {
	let ids = [], name = "";
	try {
		const words = String(new LiveAPI("id " + id).unquotedpath).split(" ");
		const at = words.lastIndexOf("parameters");
		if (at < 0) {
			say("This control is not a part of a device");
			return;
		}
		const device = new LiveAPI(words.slice(0, at).join(" "));
		name = [].concat(device.get("name")).join(" ");
		for (const item of [].concat(device.get("parameters")))
			if (item !== "id" && Number(item) > 0)
				ids.push(Number(item));
	}
	catch (error) {
		log("map a device: " + error);
		say("Live did not give the controls of this device");
		return;
	}
	// The first control of each device is its on / off switch. That is a thing for a push, not for a knob.
	const plan = logic.devicePlan(ids.slice(1), turnMapped(bank), mapId.filter(Boolean), first);
	for (const item of plan)
		userMap(knobSlot(bank, item[0]), item[1]);
	if (plan.length)
		saveBank(bank);
	log("map a device: " + plan.length + " of " + (ids.length - 1) + " controls of \"" + name + "\"");
	noticeText = "";
	say(plan.length ? plan.length + " controls of " + name + " on knobs " + (plan[0][0] + 1) + " to " + (plan[plan.length - 1][0] + 1)
		: "No knob without a map, or no more controls");
}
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
			const slot = picking, mode = pickMode;
			const bank = Math.floor(slot / KNOBS) % BANKS, knob = slot % KNOBS;
			picking = -1;
			pickEndTask.cancel();
			if (mode === "device") {
				pickMode = "one";
				mapDevice(bank, knob, id);
			}
			else {
				if (userMap(slot, id))
					saveBank(bank);
				if (mode === "row" && slotType(slot) !== SLOT_PUSH) {
					rowNext = logic.nextFreeKnob(turnMapped(bank), knob);
					if (rowNext >= 0)
						rowTask.schedule(250);
					else {
						pickMode = "one";
						say("Each knob after this one has a map");
					}
				}
			}
			refreshStrip();
			redraw();
			pickClearTask.schedule(100);
		}
	}
	else if (a[0] === "mapping") {
		// "Not waiting" in the first moment of a wait is the end of the wait before it (the user clicked
		// one Map button and then the other one).
		if (!a[1] && picking >= 0 && Date.now() - pickStart > 60)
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
	for (const name of ["name", "style", "bipolar", "action", "copy", "resolution", "speed", "use", "follow",
		"mapknob", "unmapknob", "modeknob", "minknob", "maxknob", "mappush", "unmappush", "minpush", "maxpush", "help"])
		ui[name] = p.getnamed("ui_" + name);
	bankObjects = [];
	for (let b = 0; b < BANKS; ++b)
		bankObjects.push(p.getnamed("bank_" + b));
	styleControls();
	remoteObjects = [];
	for (let slot = 0; slot < MAP_SLOTS; ++slot)
		remoteObjects.push(p.getnamed("rm_" + slot));
	mapIdsObject = p.getnamed("map_ids");
	pickerObject = p.getnamed("picker");
	mapId.fill(0);
	for (let slot = 0; slot < MAP_SLOTS; ++slot)
		describeMap(slot);
	picking = -1;
	pending.clear();
	attributeCache.clear();
	started = true;
	log("device ready");
	watchSong();
	watchDeviceOn();
	watchAutomation();
	showBank();
	applyUse();
	// A Live Set keeps the maps in the live.remote~ objects.
	askMaps();
	refreshStrip();
	lastTick = Date.now();
	tickTask.repeat();
	askTask.repeat();
	redraw();
}

// The device goes away (deleted, or the Live Set closes).
//
// Tested in Live 13 beta 31. Max does not call "notifydeleted" of a v8ui script in a device; freebang in
// the patcher sends "freed". When the track is deleted or the Set closes, the script can still talk to
// Live at that moment. When only the device is deleted, Live has cut the device off already: LiveAPI
// gives 0 and messages to live.object go nowhere. So the script can not send "native mode off" then,
// and the Twister stays in native mode, with its last colors, until the next Spin takes it or the user
// pushes the two bottom side buttons. The manual says this. Before the user deletes the device, "Use
// Twister" off gives the Twister back.
//
// For the same reason Spin keeps nothing in Live's control surface that only the device can give back
// (see controlWatch): a deleted device must not block the next Spin.
// Live deletes the device (also: the Set closes, the track is deleted). From freebang in the patcher.
function freed() {
	notifydeleted();
}
// Max does not call this by itself for a v8ui script in a device (tested): "freed" calls it.
function notifydeleted() {
	// <dev>
	log("the device is deleted" + (surface ? ": gives the controls back" : ""));
	// </dev>
	// Gives the controls back and stops the observers (this works when the track is deleted; when only
	// the device is deleted, Live has cut the device off already and this does nothing).
	if (surface) {
		try {
			releaseSurface();
		}
		catch (error) {
		}
	}
	releaseClaim();
	// The observers stop. An observer that is only forgotten can stay active in Live.
	dropWatches();
	for (const watch of songWatches.concat(deviceOnWatch ? [deviceOnWatch] : [], automationWatches.filter(Boolean))) {
		try {
			watch.property = "";
		}
		catch (error) {
		}
	}
	askAgainTask.cancel();
	rowTask.cancel();
	paintTask.cancel();
	automationTask.cancel();
	valueBoxTask.cancel();
	logTask.execute();
	tickTask.cancel();
	askTask.cancel();
	askMapTask.cancel();
	lateValueTask.cancel();
	pickEndTask.cancel();
	pickClearTask.cancel();
	refusedTask.cancel();
	logTask.cancel();
}

// ---------------------------------------------------------------------------
// The face
// ---------------------------------------------------------------------------

// The colors of Live's theme. The panels have them, so they look like the panels of one of Live's own
// devices in each theme. The face is a picture of the hardware: it is dark in each theme.
// Each line: the name of the color in Live, and the color of Live's usual dark theme.
const THEME = {
	surface: ["live_surface_bg", 79, 79, 79],       // a panel of a device
	frame: ["live_surface_frame", 40, 40, 40],      // between two panels
	text: ["live_control_fg", 223, 223, 223],
	field: ["live_control_text_bg", 49, 49, 49],    // a menu, a box with text
	on: ["live_control_selection", 255, 156, 57],   // a switch that is on
	lcd: ["live_lcd_bg", 31, 31, 31],               // a display
	lcdText: ["live_lcd_title", 224, 224, 224],
	accent: ["live_lcd_control_fg", 255, 156, 57],  // a thing that is on, in a display
};
let theme = null;
function readTheme() {
	theme = {};
	for (const key in THEME) {
		let c = null;
		try {
			c = max.getcolor(THEME[key][0]);
		}
		catch (error) {
		}
		theme[key] = c && c.length >= 3 ? [c[0] * 255, c[1] * 255, c[2] * 255] : THEME[key].slice(1);
	}
}
// A setting of all knobs that is on (Even / Fast, Use Twister, Follow) is light gray: this much of
// the way from the color of a panel to the color of its text. The color of Live for "on" is for the
// settings of the selected knob.
const QUIET_ON = 0.66;
// The text box of the name gets the colors of the theme (the other controls of Live have them by
// themselves).
function styleControls() {
	if (!ui.name)
		return;
	if (!theme)
		readTheme();
	const unit = function (c) {
		return [c[0] / 255, c[1] / 255, c[2] / 255, 1];
	};
	// The face draws the box of the name, with its edge: the text box itself has no color.
	ui.name.message.apply(ui.name, ["bgcolor"].concat(unit(theme.field).slice(0, 3), [0]));
	ui.name.message.apply(ui.name, ["bordercolor"].concat(unit(theme.field).slice(0, 3), [0]));
	ui.name.message.apply(ui.name, ["textcolor"].concat(unit(theme.text)));
	const mix = function (a, b, part) {
		return [(a[0] + (b[0] - a[0]) * part) / 255, (a[1] + (b[1] - a[1]) * part) / 255, (a[2] + (b[2] - a[2]) * part) / 255, 1];
	};
	const color = function (control, name, value) {
		if (control)
			control.message.apply(control, [name].concat(value));
	};
	// Even / Fast is a setting of all knobs: its choice in use is light, not in the color of "on". That
	// color is for the settings of the selected knob.
	color(ui.speed, "activebgoncolor", mix(theme.surface, theme.text, QUIET_ON));
	// The controls of a map that the knob does not have are gray. Live makes the choice in use of such
	// a selector light: here it is quiet. (The numbers of the range: see refreshStrip.)
	color(ui.modeknob, "bgoncolor", mix(theme.surface, theme.text, 0.12));
	color(ui.modeknob, "inactivetextoncolor", mix(theme.surface, theme.text, 0.45));
}
// From live.colors: the user selected a different theme in Live.
function themechanged() {
	readTheme();
	styleControls();
	refreshStrip();
	redraw();
}

// The font of Live. A Max with no such font (the device open in the Max editor, with no Live) gets Arial.
let fontFace = null;
function font(bold) {
	if (!fontFace) {
		let ableton = false;
		try {
			ableton = mgraphics.getfontlist().indexOf("Ableton Sans Medium") >= 0;
		}
		catch (error) {
		}
		fontFace = ableton ? ["Ableton Sans Medium", "Ableton Sans Bold"] : ["Arial", "Arial Bold"];
	}
	return fontFace[bold ? 1 : 0];
}

function rgba(g, r, gr, b, a) {
	g.set_source_rgba(r / 255, gr / 255, b / 255, a === undefined ? 1 : a);
}
// A color of the theme.
function tint(g, c, alpha) {
	g.set_source_rgba(c[0] / 255, c[1] / 255, c[2] / 255, alpha === undefined ? 1 : alpha);
}
// A color of the Twister (0 to 127 for each part), as the screen shows it. The pure colors of the
// LEDs are harsh on a screen, and the dark blue is hard to see: each color gets a little white.
const SCREEN_WHITE = 0.12;
function twisterColor(g, c, alpha) {
	const m = 1 - SCREEN_WHITE;
	g.set_source_rgba(c.r / 127 * m + SCREEN_WHITE, c.g / 127 * m + SCREEN_WHITE, c.b / 127 * m + SCREEN_WHITE, alpha === undefined ? 1 : alpha);
}
// The font and the size of the text. The picture keeps them: a change only when they are different
// (paint() draws some 80 texts, most of them in one font and size).
let fontNow = "", sizeNow = 0;
function setFont(g, size, bold) {
	const face = font(bold);
	if (face !== fontNow) {
		g.select_font_face(face);
		fontNow = face;
	}
	if (size !== sizeNow) {
		g.set_font_size(size);
		sizeNow = size;
	}
}
function text(g, string, x, y, size, bold) {
	setFont(g, size, bold);
	g.move_to(x, y);
	g.show_text(string);
}
// The width of a text. The measurements are kept: most texts are the same in each picture.
const widthCache = new Map();
function textWidth(g, string, size, bold) {
	const key = (bold ? "b" : "r") + size + " " + string;
	let width = widthCache.get(key);
	if (width === undefined) {
		setFont(g, size, bold);
		width = g.text_measure(string)[0];
		if (widthCache.size > 800)
			widthCache.clear();
		widthCache.set(key, width);
	}
	return width;
}
function centeredText(g, string, cx, y, size, bold) {
	text(g, string, cx - textWidth(g, string, size, bold) / 2, y, size, bold);
}
function rightText(g, string, right, y, size, bold) {
	text(g, string, right - textWidth(g, string, size, bold), y, size, bold);
}
// A box with round corners. `radius` is the radius of a corner.
function roundBox(g, x, y, w, h, radius) {
	g.rectangle_rounded(x, y, w, h, 2 * radius, 2 * radius);
}

function cellX(knob) {
	return GRID_X + (knob % 4) * CELL_W;
}
function cellY(knob) {
	return GRID_Y + Math.floor(knob / 4) * CELL_H;
}

// The color of the face, and of the rail of the banks.
const FACE = [29, 29, 31], RAIL = [39, 39, 42];
// The line of the text in a row of a panel: the same as the text in the controls of Live. The size
// of that text.
const LABEL_LINE = 10.4, LABEL_SIZE = 9.5;
// The name on the face: the name that the user gave, or the name of the control that the knob turns. A
// knob with a map for its push only shows the name of that control.
function knobName(bank, knob) {
	const name = model.knobs[bank][knob].name;
	return name.length ? name : mapName[knobSlot(bank, knob)] || mapName[slotOf(SLOT_PUSH, bank, knob)];
}
// A knob that the user did nothing with: no name, no map, the color and the value of a new knob. The
// face draws it quietly, so a new device and an empty bank look calm and the knobs in use stand out.
const freshColor = [];
for (let b = 0; b < BANKS; ++b)
	freshColor.push(spin.defaultKnob(b).color);
function isFresh(bank, knob) {
	const k = model.knobs[bank][knob];
	return !k.name.length && !mapId[knobSlot(bank, knob)] && !mapId[slotOf(SLOT_PUSH, bank, knob)]
		&& core.sameColor(k.color, freshColor[bank]) && !model.gate[bank][knob] && !model.pushed[bank][knob]
		&& Math.abs(model.position[bank][knob] - model.defaultPosition(bank, knob)) < 1e-6;
}

// The top of the color bar in its cell.
const BAR_Y = 32.5;
// The places of the LEDs of a ring, from the center of the knob.
const LED_X = [], LED_Y = [];
for (let i = 0; i < core.RING_LEDS; ++i) {
	LED_X.push(RING_RADIUS * Math.cos((135 + i * 27) * Math.PI / 180));
	LED_Y.push(RING_RADIUS * Math.sin((135 + i * 27) * Math.PI / 180));
}
// The cap of a knob is lighter at its top, as a round part in the light of a room. Three caps: a
// usual knob, the selected knob, a knob that the user did nothing with. Each: the color at the top
// and at the bottom.
const CAP_SHADES = [[90, 92, 101, 46, 47, 52], [108, 110, 119, 62, 64, 70], [72, 74, 82, 42, 43, 48]];
// The color of an LED that is off, for the same three knobs. It must show on the lighter plate of
// the selected knob.
const LED_DARK = [86, 102, 80];
// The 16 knobs of the bank in use. The parts that have one color are one shape for all knobs: one
// shape with 100 dots is much quicker to draw than 100 shapes.
function paintKnobs(g) {
	const bank = model.activeBank;
	const half = LED_SIZE / 2, glow = half + 1.2;
	const knobs = [];
	for (let n = 0; n < KNOBS; ++n) {
		const k = model.knobs[bank][n];
		const isSelected = n === selected;
		const fresh = isFresh(bank, n);
		const quiet = !isSelected && fresh;
		const ring = core.ringPattern(core.ringPosition(model.position[bank][n]), k.style, k.bipolar, 127);
		knobs.push({n: n, k: k, x: cellX(n), y: cellY(n), cx: cellX(n) + KNOB_X, cy: cellY(n) + KNOB_Y,
			shade: isSelected ? 1 : quiet ? 2 : 0, fresh: fresh, ring: ring, detent: ring.detentBlue > 0 || ring.detentRed > 0});
	}
	{
		// The selected knob: a lighter plate with a thin light line around it. The line has no color of
		// its own: each color that the user gives to a knob looks right in it.
		const q = knobs[selected];
		rgba(g, 52, 54, 60);
		roundBox(g, q.x, q.y, CELL_W, CELL_H, 4);
		g.fill();
		rgba(g, 190, 193, 202);
		g.set_line_width(1);
		roundBox(g, q.x + 0.5, q.y + 0.5, CELL_W - 1, CELL_H - 1, 3.5);
		g.stroke();
	}
	// The rings: the same LEDs as on the Twister. First the LEDs that are off.
	for (let shade = 0; shade < 3; ++shade) {
		let count = 0;
		for (const q of knobs)
			if (q.shade === shade)
				for (let i = 0; i < core.RING_LEDS; ++i)
					if (q.ring.led[i] === 0 && !(i === 5 && q.detent)) {
						g.ellipse(q.cx + LED_X[i] - half, q.cy + LED_Y[i] - half, LED_SIZE, LED_SIZE);
						++count;
					}
		if (count) {
			rgba(g, LED_DARK[shade], LED_DARK[shade] + 1, LED_DARK[shade] + 7);
			g.fill();
		}
	}
	// A weak light around the LEDs that are fully on.
	let count = 0;
	for (const q of knobs)
		for (let i = 0; i < core.RING_LEDS; ++i)
			if (q.ring.led[i] > 0.6 && !(i === 5 && q.detent)) {
				g.ellipse(q.cx + LED_X[i] - glow, q.cy + LED_Y[i] - glow, 2 * glow, 2 * glow);
				++count;
			}
	if (count) {
		rgba(g, 240, 244, 255, 0.17);
		g.fill();
	}
	// The LEDs that are fully on.
	count = 0;
	for (const q of knobs)
		for (let i = 0; i < core.RING_LEDS; ++i)
			if (q.ring.led[i] >= 0.999 && !(i === 5 && q.detent)) {
				g.ellipse(q.cx + LED_X[i] - half, q.cy + LED_Y[i] - half, LED_SIZE, LED_SIZE);
				++count;
			}
	if (count) {
		rgba(g, 246, 247, 243);
		g.fill();
	}
	// The LEDs that are partly on, and the LED at the top of a knob in its detent.
	for (const q of knobs) {
		const dark = LED_DARK[q.shade];
		for (let i = 0; i < core.RING_LEDS; ++i) {
			const level = q.ring.led[i];
			const top = i === 5 && q.detent;
			if (!top && (level === 0 || level >= 0.999))
				continue;
			let r = dark + (246 - dark) * level, gr = dark + 1 + (246 - dark) * level, b = dark + 7 + (236 - dark) * level;
			if (top) {
				// In the detent: the LED at the top is blue, with a blue light around it.
				r = 130 + 125 * q.ring.detentRed;
				gr = 186;
				b = 130 + 125 * q.ring.detentBlue;
				rgba(g, r, gr, b, 0.32);
				g.ellipse(q.cx + LED_X[i] - glow, q.cy + LED_Y[i] - glow, 2 * glow, 2 * glow);
				g.fill();
			}
			rgba(g, r, gr, b);
			g.ellipse(q.cx + LED_X[i] - half, q.cy + LED_Y[i] - half, LED_SIZE, LED_SIZE);
			g.fill();
		}
	}
	// The caps. The color of a cap goes from light to dark, from its top to its bottom. One pattern
	// has that for the four rows, so the caps of one kind are one shape. A dark edge around each cap:
	// it stands clear of the plate.
	const r = CAP_RADIUS - 1, travel = 4 * CELL_H;
	for (let shade = 0; shade < 3; ++shade) {
		count = 0;
		for (const q of knobs)
			if (q.shade === shade) {
				g.ellipse(q.cx - r - 0.5, q.cy - r - 0.5, 2 * r + 1, 2 * r + 1);
				++count;
			}
		if (!count)
			continue;
		const c = CAP_SHADES[shade];
		const pattern = g.pattern_create_linear(0, GRID_Y, 0, GRID_Y + travel);
		for (let row = 0; row < 4; ++row) {
			pattern.add_color_stop_rgba((row * CELL_H + KNOB_Y - r) / travel, c[0] / 255, c[1] / 255, c[2] / 255, 1);
			pattern.add_color_stop_rgba((row * CELL_H + KNOB_Y + r) / travel, c[3] / 255, c[4] / 255, c[5] / 255, 1);
		}
		g.set_source(pattern);
		g.fill_preserve();
		rgba(g, 13, 13, 15);
		g.set_line_width(1);
		g.stroke();
	}
	// A weak light on the top edge of each cap.
	g.set_line_width(0.8);
	for (let strong = 0; strong < 2; ++strong) {
		count = 0;
		for (const q of knobs)
			if ((q.shade === 1) === (strong === 1)) {
				g.move_to(q.cx + (r - 0.6) * Math.cos(-150 * Math.PI / 180), q.cy + (r - 0.6) * Math.sin(-150 * Math.PI / 180));
				g.arc(q.cx, q.cy, r - 0.6, -150 * Math.PI / 180, -30 * Math.PI / 180);
				++count;
			}
		if (count) {
			rgba(g, 255, 255, 255, strong ? 0.22 : 0.15);
			g.stroke();
		}
	}
	// The color bar below each knob, in the open part of the ring. It is also the push of the knob
	// for the mouse (see onpointerdown): a light edge shows that when the mouse is over it. First the
	// dark place of each bar.
	for (let kind = 0; kind < 4; ++kind) {
		// 0: usual, 1: the selected knob, 2: the mouse is over it, 3: the knob is held down.
		count = 0;
		for (const q of knobs) {
			const held = model.pushed[bank][q.n];
			if ((held ? 3 : hoverPad === q.n ? 2 : q.shade === 1 ? 1 : 0) === kind) {
				// A knob that the user did nothing with has a short bar in a short place.
				const w = q.fresh ? 12 : 16;
				roundBox(g, q.cx - w / 2, q.y + BAR_Y - 1, w, 6, 3);
				++count;
			}
		}
		if (count) {
			rgba(g, [13, 30, 150, 235][kind], [13, 30, 150, 235][kind], [15, 32, 158, 240][kind]);
			g.fill();
		}
	}
	// The bars: each color is one shape. A bar has the push color while the gate is on. A knob
	// that the user did nothing with has a short bar, in its full color.
	const bars = new Map();
	for (const q of knobs) {
		const c = model.gate[bank][q.n] ? q.k.pushColor : q.k.color;
		const key = c.r * 16384 + c.g * 128 + c.b;
		if (!bars.has(key))
			bars.set(key, {color: c, knobs: []});
		bars.get(key).knobs.push(q);
	}
	for (const bar of bars.values()) {
		for (const q of bar.knobs) {
			const w = q.fresh ? 10 : 14;
			roundBox(g, q.cx - w / 2, q.y + BAR_Y, w, 4, 2);
		}
		twisterColor(g, bar.color);
		g.fill();
	}
	// The marks below the value: what the knob has in Live. M: a Mod map. R: a Remote map. P: a map
	// of its push. A dark mark with a colored letter: the strong colors are for the colors of the
	// knob, which the user selects.
	const marks = [];
	const room = CELL_W - TEXT_X - 4;
	for (const q of knobs) {
		let x = q.x + TEXT_X;
		const turnSlot = knobSlot(bank, q.n);
		if (mapId[turnSlot]) {
			marks.push({q: q, x: x, letter: slotType(turnSlot) === SLOT_MOD ? 0 : 1});
			x += 16;
		}
		if (mapId[slotOf(SLOT_PUSH, bank, q.n)])
			marks.push({q: q, x: x, letter: 2});
	}
	for (let strong = 0; strong < 2; ++strong) {
		count = 0;
		for (const mark of marks)
			if ((mark.q.shade === 1) === (strong === 1)) {
				roundBox(g, mark.x, mark.q.y + BAR_Y - 4, 14, 9, 2);
				++count;
			}
		if (count) {
			rgba(g, strong ? 28 : 48, strong ? 29 : 50, strong ? 33 : 56);
			g.fill();
		}
	}
	for (let letter = 0; letter < 3; ++letter) {
		rgba(g, [124, 255, 196][letter], [178, 184, 198][letter], [255, 92, 206][letter]);
		for (const mark of marks)
			if (mark.letter === letter)
				centeredText(g, "MRP"[letter], mark.x + 7, mark.q.y + BAR_Y + 3.3, 8, true);
	}
	// The texts, each color in one go: the number on the cap, the name, the value.
	for (let shade = 0; shade < 3; ++shade) {
		rgba(g, [204, 255, 164][shade], [206, 255, 166][shade], [214, 255, 174][shade]);
		for (const q of knobs)
			if (q.shade === shade)
				centeredText(g, String(q.n + 1), q.cx, q.cy + 3.1, 8.5, shade === 1);
	}
	// A knob with no name shows the name of its parameter in Live. A name that the user gave is bold
	// and white. The name of the control in Live is gray and not bold. All names have one size: a
	// long name is cut (the display has the full name).
	// A long name can be a little wider than the room, and one step smaller, before it is cut. A long
	// name from Live gets shorter words first (fitName).
	for (let own = 0; own < 2; ++own) {
		rgba(g, 240, 240, 242);
		for (const q of knobs) {
			q.name = knobName(bank, q.n);
			if (q.name.length && (q.k.name.length > 0) === (own === 1)) {
				if (!own) {
					// The name is always lighter than the value below it.
					if (q.shade === 1)
						rgba(g, 240, 242, 246);
					else
						rgba(g, 216, 219, 227);
				}
				const fit = own ? fitText(g, q.name, true, 9.5, 9, room + 3) : fitName(g, q.name, room + 3);
				text(g, fit.text, q.x + TEXT_X, q.y + NAME_LINE, fit.size, own === 1);
			}
		}
	}
	// A knob that the user did nothing with shows no value until it is selected: a new device and an
	// empty bank show the rings, not 16 times "0 %".
	for (let shade = 0; shade < 2; ++shade) {
		rgba(g, [164, 214][shade], [168, 217][shade], [178, 224][shade]);
		for (const q of knobs)
			if (q.shade === shade) {
				// Live draws its dot of automation at the start of this line (see watchAutomation).
				const shift = automated[q.n] ? 7.5 : 0;
				const value = fitText(g, knobText(bank, q.n), false, 9.5, 8, room - shift);
				text(g, value.text, q.x + TEXT_X + shift, q.y + (q.name.length ? VALUE_LINE : LONE_VALUE_LINE), value.size, false);
			}
	}
}

// The start of a word, for a long name. Two forms. The first: to the first consonant after its first
// vowels, at least three letters ("Stereo" gives "Ster.", "Envelope" gives "Env."). The second, for a
// word that starts with two consonants or more: only those ("Stereo" gives "St."). A form that would
// not make the word shorter is not in the list.
function shortWords(word) {
	const forms = [];
	const match = /^[^aeiou]*[aeiou]+[^aeiou]/i.exec(word);
	if (match) {
		let start = match[0];
		if (start.length < 3 && /[^aeiou]/i.test(word.charAt(start.length)))
			start += word.charAt(start.length);
		if (start.length + 1 < word.length)
			forms.push(start + ".");
	}
	const lead = /^[a-z][^aeiou\W\d]+(?=[aeiou])/i.exec(word);
	if (lead && /^[^aeiou]/i.test(word) && lead[0].length + 1 < word.length && (!forms.length || lead[0].length + 1 < forms[0].length))
		forms.push(lead[0] + ".");
	return forms;
}
// The name of a control in Live on the face, in a width. A name that is too long gets shorter words,
// the longest word first ("LFO Stereo Mode" gives "LFO St. Mode"), and smaller text. Only then is
// it cut. The display of the Maps panel has the full name.
const nameCache = new Map();
function fitName(g, string, width) {
	const key = width + " " + string;
	let fit = nameCache.get(key);
	if (fit)
		return fit;
	const fits = function (candidate, sizes) {
		for (const size of sizes)
			if (textWidth(g, candidate, size, false) <= width)
				return {text: candidate, size: size};
		return null;
	};
	fit = fits(string, [9.5, 9]);
	if (!fit) {
		const words = string.split(" ");
		const order = words.map(function (word, index) {
			return index;
		}).sort(function (a, b) {
			return words[b].length - words[a].length;
		});
		for (const index of order) {
			for (const short of shortWords(words[index])) {
				words[index] = short;
				fit = fits(words.join(" "), [9.5, 9, 8.5]);
				if (fit)
					break;
			}
			if (fit)
				break;
		}
	}
	if (!fit)
		fit = fitText(g, string, false, 9, 9, width);
	if (nameCache.size > 300)
		nameCache.clear();
	nameCache.set(key, fit);
	return fit;
}

// A text that fits in a width: the size goes down to `least`, then the text is cut. The measurements
// are kept: paint() draws 16 knobs each time, and most texts are the same as the last time.
const fitCache = new Map();
function fitText(g, string, bold, size, least, width) {
	const key = (bold ? "b" : "r") + size + " " + least + " " + width + " " + string;
	let fit = fitCache.get(key);
	if (fit)
		return fit;
	setFont(g, size, bold);
	while (size > least && g.text_measure(string)[0] > width) {
		size -= 0.5;
		setFont(g, size, bold);
	}
	if (g.text_measure(string)[0] > width) {
		while (string.length > 1 && g.text_measure(string + "\u2026")[0] > width)
			string = string.slice(0, -1);
		string = string.replace(/\s+$/, "") + "\u2026";
	}
	fit = {text: string, size: size};
	if (fitCache.size > 600)
		fitCache.clear();
	fitCache.set(key, fit);
	return fit;
}

// The words below "Twister" in the panel at the right.
const STATUS_TEXT = {
	start: "Searching",
	surface: "No control surface",
	waiting: "Not found",
	silent: "Surface stuck",
	ok: "Connected",
	old: "Old firmware",
	controls: "Surface problem",
	off: "Not in use",
	deviceoff: "Device off",
	other: "In use by another Spin",
};
// A click on the status (the lamp and its words) opens the text that explains it.
function statusHit(x, y) {
	return x >= ALL_L - 4 && x < ALL_R + 4 && y >= 4 && y < ALL_1 - 3;
}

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
	if (status === "controls")
		return ["Live's control surface did not accept Spin",
			"The MaxForLive control surface did not take all the controls of Spin, so some knobs would do nothing.",
			settings + " Set the Control Surface from MaxForLive to None and back to MaxForLive. Spin tries again some seconds later."];
	if (status === "waiting")
		return ["The Twister does not answer",
			"Check the USB cable.",
			settings + " The MaxForLive control surface must have Midi Fighter Twister as its Input and its Output. After you connect the Twister again, they can show None, and the name can have a number (Midi Fighter Twister #2).",
			"Spin in VCV Rack can not use the Twister at the same time. The Twister must use MIDI channel 4 as its system channel (the setting it has when new)."];
	if (status === "silent")
		return ["Live's control surface does not answer",
			"The MaxForLive control surface gives no reply to Spin. A deleted Max for Live device that kept its MIDI connection can leave it in this state (Spin before version 1.2 did that).",
			settings + " Set the Control Surface from MaxForLive to None and back to MaxForLive. Then set its Input and its Output to Midi Fighter Twister again.",
			"Spin finds the Twister some seconds later."];
	if (status === "old")
		return ["The firmware of this Twister is too old",
			"It has the firmware of " + firmwareText(model.firmwareDate) + ". Spin needs the firmware of "
				+ firmwareText(core.MINIMUM_FIRMWARE_DATE) + " or later: older firmware does not have the native mode that Spin uses.",
			"Update the Twister with the Midi Fighter Utility of DJ TechTools."];
	if (status === "other")
		return ["Another Spin device uses the Twister",
			"Only one Spin device can use the Twister. This device takes it when you delete the other device, switch Use Twister off there, or switch that device off.",
			"The knobs on this panel and the maps of this device work as usual."];
	if (status === "deviceoff")
		return ["The device is off",
			"Spin is switched off with its on / off button in Live, so it does not use the Twister. The Twister is in its normal mode.",
			"Live saves this button with the Live Set. Use it for a Live Set where Spin must leave the Twister alone."];
	if (status === "off")
		return ["Use Twister is off",
			"The Twister is in its normal mode, so a different program can use it.",
			"The knobs on this panel and the maps work as usual. Switch Use Twister on to connect the Twister again. Live does not save this switch: a Live Set opens with it on."];
	if (status === "ok")
		return ["The Twister is connected",
			"Firmware of " + firmwareText(model.firmwareDate) + ".",
			"Side buttons of the Twister: the middle ones select the bank. Hold the top left one for fine steps. Hold the top right one and push a knob for its default."];
	return ["Spin looks for the Twister"];
}

// Draws text in lines not wider than `width`. Returns the y of the next line. With `measure`, it draws
// nothing: the answer tells how high the text is.
function wrappedText(g, string, x, y, width, size, bold, measure, center) {
	setFont(g, size, bold);
	const show = function (line) {
		if (!measure) {
			g.move_to(center ? x + (width - g.text_measure(line)[0]) / 2 : x, y);
			g.show_text(line);
		}
		y += size + 2.5;
	};
	let line = "";
	for (const word of string.split(" ")) {
		const longer = line.length ? line + " " + word : word;
		if (line.length && g.text_measure(longer)[0] > width) {
			show(line);
			line = word;
		}
		else
			line = longer;
	}
	if (line.length)
		show(line);
	return y;
}
// The lines of a text in a width.
function textLines(g, string, width, size, bold) {
	const lines = [];
	let line = "";
	for (const word of string.split(" ")) {
		const longer = line.length ? line + " " + word : word;
		if (line.length && textWidth(g, longer, size, bold) > width) {
			lines.push(line);
			line = word;
		}
		else
			line = longer;
	}
	if (line.length)
		lines.push(line);
	return lines;
}

// A box on the face (the palette, the text of the status), with the knobs darker behind it.
function paintPopup(g, x, y, w, h, warning) {
	rgba(g, 0, 0, 0, 0.8);
	roundBox(g, 0, 0, FACE_W, HEIGHT, 4);
	g.fill();
	// A soft shadow: the box is above the face.
	rgba(g, 0, 0, 0, 0.3);
	roundBox(g, x - 3, y - 1, w + 6, h + 7, 7);
	g.fill();
	rgba(g, 0, 0, 0, 0.35);
	roundBox(g, x - 1, y + 1, w + 2, h + 3, 5);
	g.fill();
	rgba(g, 46, 47, 52);
	roundBox(g, x, y, w, h, 4);
	g.fill();
	if (warning)
		rgba(g, 255, 150, 40);
	else
		rgba(g, 92, 94, 102);
	g.set_line_width(1);
	roundBox(g, x + 0.5, y + 0.5, w - 1, h - 1, 3.5);
	g.stroke();
}

function paintHelp(g) {
	const paragraphs = helpText();
	const pad = 11, w = 4 * CELL_W - 8, x = GRID_X + 4;
	// "Click to close" is at the end of the first line: the title has less room.
	function body(top, measure) {
		let ty = wrappedText(g, paragraphs[0], x + pad, top, w - 2 * pad - 70, 10.5, true, measure) + 3;
		if (!measure)
			rgba(g, 216, 217, 223);
		for (let i = 1; i < paragraphs.length; ++i)
			ty = wrappedText(g, paragraphs[i], x + pad, ty, w - 2 * pad, 9.5, false, measure) + 4;
		return ty;
	}
	// The box covers the two middle rows of knobs, or all four for a long text: its edge is not in a
	// row of text. The text is in the middle of its height.
	const needed = body(0, true) + 2 * pad - 4;
	const tall = needed > 2 * CELL_H;
	const h = tall ? 4 * CELL_H : 2 * CELL_H, y = GRID_Y + (tall ? 0 : CELL_H);
	const first = y + Math.max(0, (h - needed) / 2) + pad + 8;
	const warning = status === "old" || status === "surface" || status === "other" || status === "waiting" || status === "silent" || status === "controls";
	paintPopup(g, x, y, w, h, warning);
	if (warning)
		rgba(g, 255, 170, 70);
	else
		rgba(g, 240, 240, 242);
	body(first, false);
	rgba(g, 176, 178, 186);
	rightText(g, "Click to close", x + w - pad, first, 9, false);
}

// The face is drawn again at most 25 times each second. More than one change in that time (16 knobs
// with automation, a fast turn) makes one picture. One picture of this face takes about 9 ms (tested).
const PAINT_INTERVAL = 40;
let lastPaint = 0, paintWaits = false;
const paintTask = new Task(function () {
	paintWaits = false;
	mgraphics.redraw();
}, this);
function redraw() {
	if (paintWaits)
		return;
	const wait = PAINT_INTERVAL - (Date.now() - lastPaint);
	if (wait <= 0)
		mgraphics.redraw();
	else {
		paintWaits = true;
		paintTask.schedule(wait);
	}
}

function paint() {
	const start = Date.now();
	lastPaint = start;
	// A new picture starts with no font.
	fontNow = "";
	sizeNow = 0;
	// The number boxes of Live on the face follow the bank, the palette, the help text and the names.
	if (valueBoxState() !== valueBoxKey)
		valueBoxTask.schedule(0);
	paintFace();
	paintTime += Date.now() - start;
	++paintCount;
}
function paintFace() {
	const g = mgraphics;
	if (!theme)
		readTheme();
	const bank = model.activeBank;
	// Behind all: the color that Live has between the panels of a device. The face and the three
	// panels are boxes with round corners on it, as the panels of Live's own devices.
	// Only where it shows: at the corners and between the panels.
	tint(g, theme.frame);
	g.rectangle(0, 0, 4, HEIGHT);
	g.rectangle(WIDTH - 4, 0, 4, HEIGHT);
	for (const x of [KNOB_PANEL, MAPS_PANEL, ALL_PANEL])
		g.rectangle(x - 4, 0, SEAM + 8, HEIGHT);
	g.fill();
	// The face is a dark plate in each theme: a picture of the hardware.
	rgba(g, FACE[0], FACE[1], FACE[2]);
	roundBox(g, 0, 0, FACE_W, HEIGHT, 4);
	g.fill();
	paintKnobs(g);
	for (const panel of [[KNOB_PANEL, MAPS_PANEL], [MAPS_PANEL, ALL_PANEL], [ALL_PANEL, WIDTH]]) {
		tint(g, theme.surface);
		roundBox(g, panel[0] + SEAM, 0, panel[1] - panel[0] - SEAM, HEIGHT, 4);
		g.fill();
	}
	paintKnobPanel(g, bank);
	paintMapsPanel(g, bank);
	paintTwisterPanel(g);
	const k = model.knobs[bank][selected];
	if (palette >= 0)
		paintPalette(g, palette ? k.pushColor : k.color, palette ? "Pushed" : "Knob");
	if (helpOpen)
		paintHelp(g);
	// The rail is in front of the dark layer of a box on the face: the banks stay clear.
	paintRail(g, bank);
}

// The rail at the left of the face: the four banks, as the side buttons of the Twister. Each button is
// a control of Live with no color (so a key or a MIDI note can select a bank). The face draws it:
// the button of the bank in use is lighter, and each has a bar in the color of its bank.
function paintRail(g, bank) {
	rgba(g, RAIL[0], RAIL[1], RAIL[2]);
	roundBox(g, 0, 0, RAIL_W, HEIGHT, 4);
	g.fill();
	// The round corners are only at the left.
	g.rectangle(RAIL_W - 5, 0, 5, HEIGHT);
	g.fill();
	rgba(g, 15, 15, 17);
	g.rectangle(RAIL_W - 1, 0, 1, HEIGHT);
	g.fill();
	// Each button is at the height of a row of knobs.
	for (let b = 0; b < BANKS; ++b) {
		const active = b === bank;
		const y = BANK_Y + b * BANK_STEP;
		twisterColor(g, core.BANK_COLORS[b], active ? 1 : 0.65);
		roundBox(g, BANK_X + 1, y, 3, BANK_H, 1.5);
		g.fill();
		if (active)
			rgba(g, 86, 88, 97);
		else
			rgba(g, 51, 52, 57);
		roundBox(g, BANK_X + 6, y, BANK_W - 8, BANK_H, 3);
		g.fill();
		if (active)
			rgba(g, 255, 255, 255);
		else
			rgba(g, 168, 170, 178);
		centeredText(g, String(b + 1), BANK_X + 6 + (BANK_W - 8) / 2, y + BANK_H / 2 + 3.8, 10.5, true);
	}
}

// A label of a row in a panel.
// Live draws a control one unit inside its box. The labels and the display start at the same place.
function label(g, string, x, row) {
	text(g, string, x + 1, row + LABEL_LINE, LABEL_SIZE, false);
}
// The small triangle of a menu, in a box that starts at x, y.
function menuTriangle(g, x, y, w) {
	tint(g, theme.text);
	g.move_to(x + w - 9.4, y + 4);
	g.line_to(x + w - 2.4, y + 4);
	g.line_to(x + w - 5.9, y + 8.4);
	g.close_path();
	g.fill();
}
// The menus of Live have no color (build.py): Live draws the text of a menu at the left.
// The face draws the box, the text in its center and the triangle. A click still opens the menu of Live.
// The text is in the center of the full box, as the text of a button above or below it. A long text
// moves to the left, clear of the triangle.
const STYLE_NAMES = ["Dot", "Bar", "Blended bar", "Spread bar"], ACTION_NAMES = ["Gate", "Toggle", "Reset", "Fine"];
const STEP_NAMES = ["127", "254", "508", "1016"];
// A box of the color that Live has for a menu or a text, with a thin dark edge as the buttons of Live
// have. Live draws a control one unit inside its box: x, y, w, h are that smaller box.
function fieldBox(g, x, y, w, h) {
	tint(g, theme.field);
	g.rectangle(x, y, w, h);
	g.fill();
	tint(g, theme.frame);
	g.set_line_width(1);
	g.rectangle(x + 0.5, y + 0.5, w - 1, h - 1);
	g.stroke();
}
function paintMenu(g, x, row, w, string) {
	fieldBox(g, x + 1, row + 1, w - 2, 13);
	tint(g, theme.text);
	const half = textWidth(g, string, LABEL_SIZE, false) / 2;
	centeredText(g, string, Math.max(x + 4 + half, Math.min(x + w / 2, x + w - 12.5 - half)), row + LABEL_LINE, LABEL_SIZE, false);
	menuTriangle(g, x + 1, row + 1, w - 2);
}

// The Knob panel: which knob the panels show, and what it is (the controls are objects of Live).
function paintKnobPanel(g, bank) {
	const k = model.knobs[bank][selected];
	tint(g, theme.text);
	const middle = (KNOB_L + KNOB_R) / 2;
	// The title, with a short bar in the color that the knob has on the face.
	const title = "Knob " + (selected + 1), titleWidth = textWidth(g, title, 12.5, true);
	// The text is in the center, above "Bank n". The bar is before it.
	const titleX = middle - titleWidth / 2 - 17;
	text(g, title, titleX + 17, 19.5, 12.5, true);
	const shown = model.gate[bank][selected] ? k.pushColor : k.color;
	twisterColor(g, shown);
	roundBox(g, titleX, 13.4, 12, 4, 2);
	g.fill();
	if (shown.r + shown.g + shown.b < 60) {
		// A dark color would not show on the panel.
		tint(g, theme.text, 0.4);
		g.set_line_width(1);
		roundBox(g, titleX + 0.5, 13.9, 11, 3, 1.5);
		g.stroke();
	}
	tint(g, theme.text, 0.62);
	centeredText(g, "Bank " + (bank + 1), middle, 32, LABEL_SIZE, false);
	tint(g, theme.text, 0.83);
	label(g, "Name", KNOB_L, ROW_1);
	label(g, "Ring", KNOB_L, ROW_2);
	label(g, "Color", KNOB_L, ROW_4);
	label(g, "Pushed", KNOB_L, ROW_5);
	paintMenu(g, KNOB_C, ROW_2, KNOB_R - KNOB_C, STYLE_NAMES[k.style] || "");
	paintMenu(g, KNOB_L, ROW_6, KNOB_R - KNOB_L, "More...");
	// Behind the text box of the name: a box as large as a menu of Live (the text box is smaller, so
	// its text has room at its left).
	fieldBox(g, KNOB_C + 1, ROW_1 + 1, KNOB_R - KNOB_C - 2, 13);
	// Two boxes: the color of the knob and the color while the gate is on. A click opens the palette.
	// They look like the menus of Live beside them, with a bar of the color as below a knob.
	const targets = [k.color, k.pushColor];
	for (let t = 0; t < 2; ++t) {
		// Live draws a menu one pixel smaller than its box on each side. The same here.
		const x = KNOB_C + 1, y = (t ? ROW_5 : ROW_4) + 1, w = KNOB_R - KNOB_C - 2, h = TARGET_H - 2;
		fieldBox(g, x, y, w, h);
		// A short bar of the color, as below a knob.
		const pill = Math.min(40, w - 26), pillX = x + (w - pill) / 2;
		twisterColor(g, targets[t]);
		roundBox(g, pillX, y + 4.5, pill, 4, 2);
		g.fill();
		if (targets[t].r + targets[t].g + targets[t].b < 60) {
			// A dark color would not show in the dark box.
			tint(g, theme.text, 0.4);
			g.set_line_width(1);
			roundBox(g, pillX + 0.5, y + 5, pill - 1, 3, 1.5);
			g.stroke();
		}
		menuTriangle(g, x, y, w);
		if (t === palette) {
			tint(g, theme.accent);
			g.set_line_width(1);
			g.rectangle(x + 0.5, y + 0.5, w - 1, h - 1);
			g.stroke();
		}
	}
}

// What the display of the Maps panel shows for a knob: the place in Live of its control, the value
// that the control has, and the range of the map (0 to 1 of the travel of the control).
// While the knob is held down, and for a knob with only a push map: the control of its push.
function displayInfo(bank, knob) {
	const k = model.knobs[bank][knob];
	const turnSlot = knobSlot(bank, knob), pushSlot = slotOf(SLOT_PUSH, bank, knob);
	const unit = function (v) {
		return Math.min(1, Math.max(0, v));
	};
	if (mapId[pushSlot] && (!mapId[turnSlot] || model.pushed[bank][knob])) {
		const at = model.mapValue(SLOT_PUSH, bank, knob);
		const state = model.gate[bank][knob] ? "On" : "Off";
		const value = controlText(pushSlot, at);
		// The words of Live for a switch are "On" and "Off" too: then one text is sufficient.
		const same = value.toLowerCase() === state.toLowerCase();
		return {mapped: true, push: true, path: mapPath[pushSlot], value: value.length ? value : state, extra: value.length && !same ? state : "",
			from: unit(k.pushMin / 100), to: unit(k.pushMax / 100), at: unit(at)};
	}
	if (mapId[turnSlot] && slotType(turnSlot) === SLOT_MOD) {
		// A knob with a Mod map shows on its face what it adds. Here: the value that the control has
		// with that (the value in Live and what the knob adds).
		const mod = modInfo(bank, knob);
		const added = knobText(bank, knob);
		const low = k.bipolar ? -Math.abs(k.modMax) : Math.min(k.modMin, k.modMax);
		const high = k.bipolar ? Math.abs(k.modMax) : Math.max(k.modMin, k.modMax);
		const known = mod.base >= 0;
		return {mapped: true, path: mapPath[turnSlot], value: mod.text.length ? mod.text : added, extra: mod.text.length ? added : "",
			from: known ? unit(mod.base + low / 100) : 0, to: known ? unit(mod.base + high / 100) : 0,
			at: known ? unit(mod.base + model.modValue(bank, knob)) : -1};
	}
	if (mapId[turnSlot])
		return {mapped: true, path: mapPath[turnSlot], value: knobText(bank, knob), extra: "",
			from: unit(k.min / 100), to: unit(k.max / 100), at: unit(model.mapValue(SLOT_KNOB, bank, knob))};
	return {mapped: false, path: "", value: model.valueText(bank, knob), extra: "", from: 0, to: 0, at: model.position[bank][knob]};
}

// The display at the top of the Maps panel. It shows what the selected knob does in Live: the place
// of its control, the value in large text, and a line with the range of the map and a mark at the
// value. A message for the user takes its place for some seconds.
function paintDisplay(g, bank) {
	const x = MAPS_L + 1, y = DISPLAY_Y, w = MAPS_R - MAPS_L - 2, h = DISPLAY_H;
	tint(g, theme.lcd);
	roundBox(g, x, y, w, h, 3);
	g.fill();
	const left = x + 7, right = x + w - 7, room = right - left;
	if (noticeText.length) {
		// A message that ends with a short value ("Default of knob 9: 71 %") looks like a knob with a
		// map: a line of text, and the value in large text.
		const cut = noticeText.lastIndexOf(": ");
		const tail = cut > 0 ? noticeText.slice(cut + 2) : "";
		if (tail.length && tail.length <= 14 && noticeText.indexOf(" \u00b7 ") < 0) {
			tint(g, theme.lcdText, 0.72);
			const head = fitText(g, noticeText.slice(0, cut), false, 9.5, 8, room);
			centeredText(g, head.text, left + room / 2, y + 17, head.size, false);
			tint(g, theme.accent);
			const large = fitText(g, tail, false, 15, 10, room);
			centeredText(g, large.text, left + room / 2, y + 37, large.size, false);
			return;
		}
		let size = 10.5;
		let lines = textLines(g, noticeText, room, size, false);
		if (lines.length > 3) {
			size = 9.5;
			lines = textLines(g, noticeText, room, size, false);
		}
		tint(g, theme.lcdText, 0.92);
		for (let i = 0; i < lines.length; ++i)
			centeredText(g, lines[i], left + room / 2, y + h / 2 + (i - (lines.length - 1) / 2) * (size + 2.5) + size * 0.36, size, false);
		return;
	}
	const info = displayInfo(bank, selected);
	tint(g, theme.lcdText, info.mapped ? 0.72 : 0.6);
	// The display shows the control of the push: a word before the place says so.
	const tag = info.push ? "Push \u00b7 " : "";
	const place = info.mapped ? tag + fitPath(g, info.path, "", room - textWidth(g, tag, 9, false), 9) : "Not mapped";
	centeredText(g, place, left + room / 2, y + 12, 9, false);
	const extraWidth = info.extra.length ? textWidth(g, info.extra, 9.5, false) + 8 : 0;
	const value = fitText(g, info.value, false, 15, 10, room - extraWidth);
	if (info.mapped)
		tint(g, theme.accent);
	else
		tint(g, theme.lcdText, 0.6);
	// The value and the text after it are one group, in the center.
	const valueX = left + (room - textWidth(g, value.text, value.size, false) - extraWidth) / 2;
	text(g, value.text, valueX, y + 30, value.size, false);
	if (info.extra.length) {
		tint(g, theme.lcdText, 0.72);
		text(g, info.extra, valueX + textWidth(g, value.text, value.size, false) + 8, y + 30, 9.5, false);
	}
	// The line: the full travel of the control. The lit part: the range of the map. The mark: the value.
	const lineY = y + 41;
	tint(g, theme.lcdText, 0.17);
	roundBox(g, left, lineY, room, 2, 1);
	g.fill();
	if (info.mapped && info.to !== info.from) {
		const a = Math.min(info.from, info.to), b = Math.max(info.from, info.to);
		tint(g, theme.accent, 0.8);
		roundBox(g, left + a * room, lineY, Math.max(2, (b - a) * room), 2, 1);
		g.fill();
	}
	if (info.at >= 0) {
		tint(g, theme.lcdText, info.mapped ? 1 : 0.5);
		g.rectangle(left + info.at * (room - 2), lineY - 3, 2, 8);
		g.fill();
	}
}

// The Maps panel: the display, and the labels of the two maps (the controls are objects of Live).
function paintMapsPanel(g, bank) {
	const k = model.knobs[bank][selected];
	paintDisplay(g, bank);
	tint(g, theme.text, 0.83);
	label(g, "Turn", MAPS_L, ROW_2);
	label(g, "Push", MAPS_L, ROW_4);
	paintMenu(g, MAPS_C, ROW_5, MAPS_R - MAPS_C, ACTION_NAMES[k.action] || "");
	const maxX = MAPS_R - RANGE_W, minX = maxX - 2 - RANGE_W;
	// A bipolar knob with a Mod map has one number: its depth. The box has that name here.
	const turnSlot = knobSlot(bank, selected);
	if ((k.bipolar || !mapId[turnSlot]) && slotType(turnSlot) === SLOT_MOD) {
		tint(g, theme.text, mapId[turnSlot] ? 0.83 : 0.4);
		centeredText(g, "Depth", (MAPS_L + MODE_W + maxX) / 2, ROW_3 + LABEL_LINE, LABEL_SIZE, false);
	}
	// The two numbers of a push map: the value with the push off, and with the push on.
	tint(g, theme.text, mapId[slotOf(SLOT_PUSH, bank, selected)] ? 0.83 : 0.4);
	// This label is beside its two boxes: the boxes are at the right edge of the panel.
	rightText(g, "Off / On", minX - 5, ROW_6 + LABEL_LINE, LABEL_SIZE, false);
}

// A switch with its name: a small box, light with a dark check mark when it is on (the same gray as
// Even / Fast: these are settings of all knobs). The control of Live is in front of it, with no color.
function paintCheck(g, x, row, name, on) {
	if (on)
		rgba(g, theme.surface[0] + (theme.text[0] - theme.surface[0]) * QUIET_ON, theme.surface[1] + (theme.text[1] - theme.surface[1]) * QUIET_ON,
			theme.surface[2] + (theme.text[2] - theme.surface[2]) * QUIET_ON);
	else
		tint(g, theme.field);
	roundBox(g, x + 1, row + 3.5, 8, 8, 1.5);
	g.fill();
	if (on) {
		tint(g, theme.field);
		g.set_line_width(1.3);
		g.move_to(x + 2.9, row + 7.6);
		g.line_to(x + 4.4, row + 9.2);
		g.line_to(x + 7.2, row + 5.7);
		g.stroke();
	}
	tint(g, theme.text, on ? 1 : 0.83);
	label(g, name, x + 12, row);
}

// The Twister panel: the connection, and the settings of all knobs.
function paintTwisterPanel(g) {
	const middle = (ALL_L + ALL_R) / 2;
	tint(g, theme.text);
	centeredText(g, "Twister", middle, 19.5, 11.5, true);
	const warning = status === "old" || status === "controls" || status === "surface";
	if (status === "ok")
		rgba(g, 60, 210, 90);
	else if (warning)
		rgba(g, 255, 150, 40);
	else
		tint(g, theme.text, 0.4);
	// The lamp and the first line of the status are one group in the center, below the title.
	const lines = textLines(g, STATUS_TEXT[status] || "", ALL_R - ALL_L - 13, LABEL_SIZE, false);
	const first = middle - (11 + textWidth(g, lines.length ? lines[0] : "", LABEL_SIZE, false)) / 2;
	g.arc(first + 3.5, 29, 3, 0, 2 * Math.PI);
	g.fill();
	if (warning)
		tint(g, theme.accent);
	else
		tint(g, theme.text, 0.83);
	for (let i = 0; i < lines.length; ++i) {
		if (i)
			centeredText(g, lines[i], middle, 32 + i * (LABEL_SIZE + 2.5), LABEL_SIZE, false);
		else
			text(g, lines[i], first + 11, 32, LABEL_SIZE, false);
	}
	paintCheck(g, ALL_L, ALL_1, "Use Twister", useSwitch);
	paintCheck(g, ALL_L, ALL_2, "Follow", model.follow);
	// A thin line between the connection and the settings of the knobs.
	tint(g, theme.text, 0.15);
	g.rectangle(ALL_L + 1, ALL_LINE, ALL_R - ALL_L - 2, 1);
	g.fill();
	tint(g, theme.text, 0.83);
	label(g, "Steps", ALL_L, ALL_3);
	paintMenu(g, ALL_C, ALL_3, ALL_R - ALL_C, STEP_NAMES[model.resolution] || "");
}

// The place of a control in Live ("Track > Device > Name") and a text after it, in a width. A place
// that is too long loses whole parts at its start: the name of the control is at its end.
const pathCache = new Map();
function fitPath(g, path, tail, width, size) {
	const key = width + " " + size + " " + path + tail;
	let fit = pathCache.get(key);
	if (fit !== undefined)
		return fit;
	const parts = path.split(" \u203a ");
	fit = parts.join(" \u203a ") + tail;
	while (parts.length > 1 && textWidth(g, fit, size, false) > width) {
		parts.shift();
		fit = parts.join(" \u203a ") + tail;
	}
	if (textWidth(g, fit, size, false) > width)
		fit = fitText(g, parts[0], false, size, size, Math.max(20, width - textWidth(g, tail, size, false))).text + tail;
	if (pathCache.size > 200)
		pathCache.clear();
	pathCache.set(key, fit);
	return fit;
}

// The open palette: the same 36 colors as Spin in Rack, and the four bank colors.
function paintPalette(g, current, name) {
	paintPopup(g, PALETTE_X, PALETTE_Y, PALETTE_W, PALETTE_H, false);
	const title = "Knob " + (selected + 1);
	rgba(g, 240, 240, 242);
	text(g, title, PALETTE_X + 8, PALETTE_Y + 13.5, 10.5, true);
	rgba(g, 176, 178, 186);
	text(g, name === "Knob" ? "Color" : "Color while pushed", PALETTE_X + 8 + textWidth(g, title, 10.5, true) + 6, PALETTE_Y + 13.5, 9.5, false);
	// The colors do not touch: each has a small gap around it.
	function swatch(c, x, y, w) {
		twisterColor(g, c);
		g.rectangle(x, y, w - 2, SWATCH_H - 2);
		g.fill();
		g.set_line_width(1);
		if (core.sameColor(c, current)) {
			rgba(g, 255, 255, 255);
			g.rectangle(x - 0.5, y - 0.5, w - 1, SWATCH_H - 1);
			g.stroke();
			rgba(g, 0, 0, 0);
			g.rectangle(x + 0.5, y + 0.5, w - 3, SWATCH_H - 3);
			g.stroke();
		}
		else if (c.r + c.g + c.b < 60) {
			// A dark color would not show on the dark box.
			rgba(g, 96, 98, 106);
			g.rectangle(x + 0.5, y + 0.5, w - 3, SWATCH_H - 3);
			g.stroke();
		}
	}
	for (let row = 0; row < SWATCH_ROWS; ++row)
		for (let column = 0; column < SWATCH_COLUMNS; ++column)
			swatch(swatchColor(row, column), SWATCH_X + column * SWATCH_W, SWATCH_Y + row * SWATCH_H, SWATCH_W);
	for (let b = 0; b < BANKS; ++b)
		swatch(core.BANK_COLORS[b], SWATCH_X + b * 2 * SWATCH_W, BANK_SWATCH_Y, 2 * SWATCH_W);
	rgba(g, 176, 178, 186);
	text(g, "Bank colors", SWATCH_X + 8 * SWATCH_W + 4, BANK_SWATCH_Y + SWATCH_H / 2 + 2.2, 9, false);
}

// ---------------------------------------------------------------------------
// The mouse
// ---------------------------------------------------------------------------

let drag = null;           // {bank, knob, y}: the knob that the mouse moves, and the last place of the mouse
let mousePush = null;      // {bank, knob}: the knob that the mouse holds down
let lastDown = {bank: -1, knob: -1, time: 0, moved: 0};

function knobAt(x, y) {
	if (x < GRID_X || y < GRID_Y || x >= GRID_X + 4 * CELL_W || y >= GRID_Y + 4 * CELL_H)
		return -1;
	return Math.floor((y - GRID_Y) / CELL_H) * 4 + Math.floor((x - GRID_X) / CELL_W);
}

// The color of the palette at a point, or null.
function paletteColorAt(x, y) {
	if (x >= SWATCH_X && x < SWATCH_X + SWATCH_COLUMNS * SWATCH_W && y >= SWATCH_Y && y < SWATCH_Y + SWATCH_ROWS * SWATCH_H)
		return swatchColor(Math.floor((y - SWATCH_Y) / SWATCH_H), Math.floor((x - SWATCH_X) / SWATCH_W));
	if (x >= SWATCH_X && x < SWATCH_X + BANKS * 2 * SWATCH_W && y >= BANK_SWATCH_Y && y < BANK_SWATCH_Y + SWATCH_H)
		return core.BANK_COLORS[Math.floor((x - SWATCH_X) / (2 * SWATCH_W))];
	return null;
}

// The push pad of a knob: the color bar below it, with some room around it.
function padHit(knob, x, y) {
	return Math.abs(x - (cellX(knob) + KNOB_X)) <= 13 && y >= cellY(knob) + BAR_Y - 3;
}

function onpointerdown(e) {
	const x = e.clientX, y = e.clientY;
	// The text that explains the status: a click on the status opens it, the next click closes it.
	if (helpOpen || (statusHit(x, y) && status !== "start")) {
		showHelp(!helpOpen);
		palette = -1;
		redraw();
		return;
	}
	// The color boxes open and close the palette.
	if (x >= KNOB_C && x < KNOB_R)
		for (let t = 0; t < 2; ++t) {
			const row = t ? ROW_5 : ROW_4;
			if (y >= row && y < row + TARGET_H) {
				palette = palette === t ? -1 : t;
				redraw();
				return;
			}
		}
	// The open palette: a click on a color selects it. A click at a different place closes the palette.
	if (palette >= 0) {
		const color = paletteColorAt(x, y);
		if (color)
			setColor(color);
		palette = -1;
		redraw();
		return;
	}
	const knob = knobAt(x, y);
	if (knob >= 0) {
		const bank = model.activeBank;
		const now = Date.now();
		wake();
		selectKnob(knob);
		// A click on the color bar below the knob (or a click with Alt on the knob) is a push of the
		// knob, as on the Twister. It lasts until the mouse button goes up.
		if (e.altKey || padHit(knob, x, y)) {
			mousePush = {bank: bank, knob: knob};
			model.push(bank, knob, true);
			model.sync(send);
			drag = null;
			redraw();
			return;
		}
		// Double-click: the default. Two clicks on the same knob of the same bank, with no drag between them.
		if (lastDown.knob === knob && lastDown.bank === bank && lastDown.moved < 3 && now - lastDown.time < 350) {
			model.setPosition(bank, knob, model.defaultPosition(bank, knob), "panel");
			commit(bank, knob);
			model.sync(send);
			drag = null;
			lastDown = {bank: -1, knob: -1, time: 0, moved: 0};
		}
		else {
			drag = {bank: bank, knob: knob, y: y};
			lastDown = {bank: bank, knob: knob, time: now, moved: 0};
		}
		redraw();
	}
}

function onpointermove(e) {
	if (!e.buttons) {
		// The mouse button went up at a place where the device did not see it: the drag or the push ends
		// here. If not, the knob would ignore Live (automation, undo) until the next click.
		if (drag || mousePush)
			onpointerup(e);
		// The push pad shows that the mouse is over it.
		const knob = palette < 0 && !helpOpen ? knobAt(e.clientX, e.clientY) : -1;
		const pad = knob >= 0 && padHit(knob, e.clientX, e.clientY) ? knob : -1;
		if (pad !== hoverPad) {
			hoverPad = pad;
			redraw();
		}
		return;
	}
	if (!drag)
		return;
	// Drag up: to the right. The full travel is 150 pixels. With Shift: 10 times finer. Each move of the
	// mouse adds to the value, so Shift can go down or up during the drag and the value does not jump.
	const travel = e.shiftKey ? 1500 : 150;
	const moved = drag.y - e.clientY;
	drag.y = e.clientY;
	wake();
	lastDown.moved += Math.abs(moved);
	model.setPosition(drag.bank, drag.knob, model.position[drag.bank][drag.knob] + moved / travel, "panel");
	model.sync(send);
}

function onpointerleave() {
	if (hoverPad >= 0) {
		hoverPad = -1;
		redraw();
	}
}

function onpointerup(e) {
	if (mousePush) {
		model.push(mousePush.bank, mousePush.knob, false);
		model.sync(send);
		mousePush = null;
		redraw();
	}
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
	try {
		testCommand.call(this, name, a);
	}
	catch (error) {
		log("test command " + name + " " + a.join(" ") + ": " + error + " " + String(error.stack || "").split("\n").slice(0, 3).join(" | "));
	}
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
		log("dump: push params " + gateObjects[b].map(function (o) { return Number(o.getvalueof()); }).join(" ") + ", recording " + recording
			+ ", pending " + pending.size + ", notice \"" + noticeText + "\", follow " + model.follow + ", tick " + tickTask.interval + " ms, device on " + deviceOn
			+ ", pushed " + model.pushed[b].map(function (v) { return v ? 1 : 0; }).join("")
			+ ", automated " + automated.map(function (v) { return v ? 1 : 0; }).join("") + ", paint " + paintCount + " times " + paintTime + " ms, mode " + pickMode + ", drag " + (drag ? 1 : 0) + ", hover " + hoverPad);
		paintCount = 0;
		paintTime = 0;
		const maps = [];
		for (let slot = 0; slot < MAP_SLOTS; ++slot)
			if (mapId[slot])
				maps.push(slotText(slot) + " = id " + mapId[slot] + " \"" + mapName[slot] + "\" value " + lastSent[slot].toFixed(4));
		log("dump: maps " + (maps.length ? maps.join(", ") : "none") + ", picking " + picking + ", palette " + palette);
	}
	else if (name === "midi") {
		// A message as if it came from the Twister.
		model.receive(a.map(Number));
		model.sync(send);
	}
	else if (name === "select") {
		selectKnob(core.clampInt(a[0], 0, KNOBS - 1));
		redraw();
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
	else if (name === "holdstatus") {
		heldStatus = a.length ? String(a[0]) : "";
		if (heldStatus.length)
			setStatus(heldStatus);
	}
	else if (name === "teststatus") {
		// Shows a status and its text, for a picture. The next answer of the Twister sets the real status.
		setStatus(String(a[0]));
		showHelp(true);
		redraw();
	}
	else if (name === "pickpath") {
		// As if the user clicked a control in Live: "pickpath live_set tracks 3 devices 0 parameters 1".
		const api = new LiveAPI(a.join(" "));
		pick("mapping", 0);
		pick("id", "id", Number(api.id));
	}
	else if (name === "api") {
		// A question to Live: "api get live_set | tempo", "api set live_set | session_record 1",
		// "api call live_set | start_playing". The answer goes to the log.
		const bar = a.indexOf("|");
		const api = new LiveAPI(a.slice(1, bar).join(" "));
		const rest = a.slice(bar + 1);
		let answer = "";
		try {
			if (a[0] === "get")
				answer = [].concat(api.get(rest[0])).join(" ");
			else if (a[0] === "set")
				api.set.apply(api, rest);
			else if (a[0] === "call")
				answer = [].concat(api.call.apply(api, rest)).join(" ");
			else if (a[0] === "info")
				answer = String(api.info);
		}
		catch (error) {
			answer = "error " + error;
		}
		log("api " + a.join(" ") + " (id " + api.id + "): " + answer);
	}
	else if (name === "raw") {
		// Writes to a knob parameter directly: "raw set 0 50" (no output) or "raw float 0 50" (with output).
		const object = knobObjects[Math.floor(a[1] / KNOBS)][a[1] % KNOBS];
		if (a[0] === "set")
			object.message("set", Number(a[2]));
		else
			object.message("float", Number(a[2]));
	}
	else if (name === "attr") {
		// The value of an attribute of an object of the device: "attr ui_mapknob annotation".
		const object = this.patcher.getnamed(String(a[0]));
		log("attr " + a[0] + " " + a[1] + ": " + (object ? [].concat(object.getattr(String(a[1]))).join(" ") : "no object"));
	}
	else if (name === "obj") {
		// A message to an object of the device: "obj bank_0 activebgcolor 1. 0. 0. 1.".
		const object = this.patcher.getnamed(String(a[0]));
		if (object)
			object.message.apply(object, a.slice(1));
		else
			log("obj: no object " + a[0]);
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
		// "click x y", "click x y alt", "click x y down" (the button stays down), "click x y up",
		// "click x y move" (the mouse moves there with no button), "click x y drag" (with the button).
		if (a[2] === "move" || a[2] === "drag") {
			onpointermove({clientX: a[0], clientY: a[1], buttons: a[2] === "drag" ? 1 : 0, shiftKey: false});
			return;
		}
		if (a[2] !== "up")
			onpointerdown({clientX: a[0], clientY: a[1], buttons: 1, shiftKey: false, altKey: a[2] === "alt"});
		if (a[2] !== "down")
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
	else if (name === "eval") {
		// An expression of the script, for a test: "eval mgraphics.getfontlist().length".
		log("eval: " + String(eval(a.join(" "))));
	}
	else {
		log("unknown message: " + name + " " + a.join(" "));
	}
}
// </dev>
