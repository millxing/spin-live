// Spin for Live: connection test.
// Question: can a Max for Live device talk to the MIDI Fighter Twister in native mode through Live's
// built-in "MaxForLive" control surface? The test sets native mode, sets colours and rings, and logs each
// message from the Twister with its time.
//
// Inlet 0: bang from live.thisdevice, and commands from udpreceive 7401.
// Inlet 1: output of live.object (the control surface).
// Outlet 0: messages to live.object. Outlet 1: "id n" for live.object. Outlet 2: log lines to udpsend 7400.
// Outlet 3: status text for the panel.

autowatch = 1;
inlets = 2;
outlets = 4;

const LOG_PATH = "/Users/robschoen/Dropbox/CC/Racks/spin-live/connection-test/log.txt";
const STATUS = 0xb3;  // control change on the system channel of the Twister (channel 4)
const CC_TURN = 64, CC_PUSH = 80, CC_SIDE = 96;
const KNOBS = 16, SIDE_BUTTONS = 6;

let surface = null;      // LiveAPI of the control surface
let slot = -1;
let sendPath = "object"; // "object": through live.object. "js": through LiveAPI.call.
let position = new Array(KNOBS).fill(0);
let lastTime = 0;
let received = 0;
let queue = [];
let lines = [];
const start = Date.now();

function stamp() {
	return ("       " + (Date.now() - start)).slice(-8) + " ms  ";
}

function log(text) {
	const line = stamp() + text;
	lines.push(line);
	outlet(2, "log", line);
}

// Lines go to the file two times each second, so a fast knob turn is not slowed by file work.
const flushTask = new Task(function () {
	if (lines.length) {
		try {
			const f = new File(LOG_PATH, "write", "TEXT");
			if (f.isopen) {
				f.position = f.eof;
				for (const line of lines)
					f.writeline(line);
				f.close();
			}
			else {
				post("spin test: cannot open " + LOG_PATH + "\n");
			}
		}
		catch (e) {
			post("spin test: log file error " + e + "\n");
		}
		lines = [];
	}
}, this);
flushTask.interval = 500;
flushTask.repeat();

function status(text) {
	outlet(3, "set", text);
	log("STATUS " + text);
}

function hex(bytes) {
	return bytes.map(function (b) { return ("0" + Number(b).toString(16)).slice(-2); }).join(" ");
}

// ---- messages to the Twister ----

function sendNow(bytes) {
	if (sendPath == "js" && surface)
		surface.call.apply(surface, ["send_midi"].concat(bytes));
	else
		outlet(0, ["call", "send_midi"].concat(bytes));
}

// A queue keeps the rate low: 4 messages each 10 ms.
const queueTask = new Task(function () {
	for (let n = 0; n < 4 && queue.length; ++n)
		sendNow(queue.shift());
	if (!queue.length)
		queueTask.cancel();
}, this);
queueTask.interval = 10;

function send(bytes) {
	queue.push(bytes);
	if (!queueTask.running)
		queueTask.repeat();
}

function sysex(content) {
	return [0xf0, 0x00, 0x01, 0x79, 0x06].concat(content, [0xf7]);
}
function nativeMode(on) { send(sysex([0x00, on ? 1 : 0])); }
function ringConfig(knob, style, detent, detentColour) { send(sysex([0x01, 0x00, knob, style, detent ? 1 : 0, detentColour])); }
function colour(knob, r, g, b) { send(sysex([0x01, 0x01, knob, r & 127, g & 127, b & 127])); }
function inputMode(knob, speed, maxStep) { send(sysex([0x01, 0x02, knob, speed ? 1 : 0, 0, maxStep])); }
function ring(knob, value) { send([STATUS, CC_TURN + knob, Math.max(0, Math.min(127, value))]); }

// ---- the test ----

let lastList = "";
function findSurface() {
	let found = -1;
	let list = "";
	for (let i = 0; i < 8; ++i) {
		const api = new LiveAPI("control_surfaces " + i);
		if (!api || api.id == 0)
			continue;
		list += " [slot " + i + ": " + api.type + ", id " + api.id + "]";
		if (api.type == "MaxForLive" && found < 0)
			found = i;
	}
	// The search runs again each 2 seconds. Write the list only when it changes.
	if (list != lastList) {
		log("control surfaces:" + list);
		lastList = list;
	}
	return found;
}

function surfaceCallback(args) {
	log("JS LiveAPI callback: " + Array.prototype.slice.call(arguments).join(" | "));
}

let watches = [];
let ready = false;
function makeValueCallback(name) {
	return function () {
		const a = Array.prototype.slice.call(arguments);
		if (ready && a[0] == "value")
			log("   observer " + name + " = " + a.slice(1).join(" "));
	};
}

const retryTask = new Task(function () { init(); }, this);

function bang() {
	init();
}

function init() {
	retryTask.cancel();
	slot = findSurface();
	if (slot < 0) {
		outlet(3, "set", "No MaxForLive control surface. Select it in Live's MIDI settings.");
		retryTask.schedule(2000);
		return;
	}
	surface = new LiveAPI(surfaceCallback, "control_surfaces " + slot);
	status("MaxForLive control surface found in slot " + slot);
	outlet(1, "id", Number(surface.id));

	const before = String(surface.call("get_control_names"));
	log("control names before: " + before.slice(0, 60));
	const controls = [];
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_turn_" + i, CC_TURN + i]);
	for (let i = 0; i < KNOBS; ++i)
		controls.push(["spin_push_" + i, CC_PUSH + i]);
	for (let i = 0; i < SIDE_BUTTONS; ++i)
		controls.push(["spin_side_" + i, CC_SIDE + i]);
	// Live sends the messages of a control to the script only while something observes the value of
	// that control (InputControlElement.script_wants_forwarding). So each control gets a value observer.
	watches = [];
	let observed = 0;
	for (const c of controls) {
		if (before.indexOf(c[0]) < 0)
			surface.call("register_midi_control", c[0], STATUS, c[1]);
		const found = surface.call("get_control", c[0]);
		surface.call("grab_control", c[0]);
		try {
			const watch = new LiveAPI(makeValueCallback(c[0]), "id " + found[1]);
			watch.property = "value";
			watches.push(watch);
			if (watch.type == "InputControlElement")
				++observed;
		}
		catch (e) {
			log("value observer error on " + c[0] + ": " + e);
		}
	}
	log("value observers: " + observed + " of " + controls.length);

	ready = true;
	outlet(0, "call", "release_midi");
	outlet(0, "call", "grab_midi");
	// The settings go to the Twister only after it answers. With no answer (for example: the ports of
	// the control surface are not set yet), ask again each 2 seconds.
	answered = false;
	askTask.cancel();
	askTask.interval = 2000;
	askTask.repeat();
}

let answered = false;
let asks = 0;
const askTask = new Task(function () {
	if (answered) {
		askTask.cancel();
		return;
	}
	if (asks++ % 15 == 0)
		log("send identity request (and again each 2 s until the Twister answers)");
	outlet(3, "set", "Waiting for the Twister. Check Input and Output of the MaxForLive control surface.");
	outlet(0, "call", "send_receive_sysex", 0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7, "timeout", 1.0);
}, this);

function setup() {
	log("send native mode on, then the settings of 16 knobs (65 messages)");
	nativeMode(true);
	for (let i = 0; i < KNOBS; ++i) {
		position[i] = 0;
		ringConfig(i, 1, false, 127);            // bar, no detent
		if (i == 0)
			colour(i, 0, 127, 0);                // knob 1: green
		else
			colour(i, 0, 40, 127);               // the others: blue
		inputMode(i, true, 17);
		ring(i, 0);
	}
	outlet(3, "set", "Test runs. Knob 1 on the Twister must be green, the others blue.");
}

// ---- messages from the Twister ----

function handleMidi(bytes) {
	const now = Date.now();
	const gap = lastTime ? now - lastTime : 0;
	lastTime = now;
	++received;
	if (bytes[0] == 0xf0) {
		log("IN sysex " + hex(bytes));
		if (bytes.length >= 17 && bytes[1] == 0x7e && bytes[4] == 0x02) {
			const date = bytes.slice(bytes.length - 5, bytes.length - 1).map(function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
			status("Twister answered. Firmware " + date);
			if (!answered) {
				answered = true;
				askTask.cancel();
				setup();
			}
		}
		return;
	}
	if (bytes.length != 3 || (bytes[0] & 0xf0) != 0xb0) {
		log("IN other " + hex(bytes));
		return;
	}
	const number = bytes[1], value = bytes[2];
	if (number >= CC_TURN && number < CC_TURN + KNOBS) {
		const knob = number - CC_TURN;
		const steps = value - 64;
		position[knob] = Math.max(0, Math.min(127, position[knob] + steps));
		ring(knob, position[knob]);
		log("IN turn knob " + (knob + 1) + " steps " + steps + " -> ring " + position[knob] + "   (gap " + gap + " ms)");
	}
	else if (number >= CC_PUSH && number < CC_PUSH + KNOBS) {
		const knob = number - CC_PUSH;
		if (value >= 64)
			colour(knob, 127, 127, 127);
		else if (knob == 0)
			colour(knob, 0, 127, 0);
		else
			colour(knob, 0, 40, 127);
		log("IN push knob " + (knob + 1) + " " + (value >= 64 ? "down" : "up") + "   (gap " + gap + " ms)");
	}
	else if (number >= CC_SIDE && number < CC_SIDE + SIDE_BUTTONS) {
		log("IN side button " + (number - CC_SIDE) + " " + (value >= 64 ? "down" : "up"));
	}
	else {
		log("IN cc " + hex(bytes));
	}
}

function anything() {
	const args = arrayfromargs(arguments);
	let name = messagename;
	if (inlet == 1) {
		// From live.object.
		if (name == "received_midi") {
			handleMidi(args.map(Number));
			return;
		}
		if (!(name == "send_receive_sysex" && args[0] == "timeout" && asks > 1))
			log("live.object: " + name + " " + args.join(" "));
		if (name == "send_receive_sysex" && args.length && Number(args[0]) == 0xf0)
			handleMidi(args.map(Number));
		return;
	}
	// Commands (from the shell, through udpreceive).
	if (name.charAt(0) == "/")
		name = name.slice(1);
	log("command: " + name + " " + args.join(" "));
	if (name == "init") init();
	else if (name == "setup") setup();
	else if (name == "native") nativeMode(args[0] != 0);
	else if (name == "colour") colour(args[0], args[1], args[2], args[3]);
	else if (name == "ring") { position[args[0]] = args[1]; ring(args[0], args[1]); }
	else if (name == "style") ringConfig(args[0], args[1], args[2] != 0, 127);
	else if (name == "identity") outlet(0, "call", "send_receive_sysex", 0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7, "timeout", 1.0);
	else if (name == "path") sendPath = args[0] == 1 ? "js" : "object";
	else if (name == "jsgrab" && surface) log("JS grab_midi -> " + surface.call("grab_midi"));
	else if (name == "release") { outlet(0, "call", "release_midi"); }
	else if (name == "count") log("received " + received + " messages");
	else if (name == "ping") log("pong");
	else if (name == "core") {
		// Step 2 check: the core file loads in Max and gives the same results as in Node.
		try {
			var core = require("spin_core.js");
			var cache = new core.Cache();
			var count = 0;
			cache.sync(2, {style: core.BAR, detent: 0, detentColour: 127, colour: core.BANK_COLOURS[0], speed: 1, maxStep: 0, position: 100},
				3, function () { count++; }, {left: 10});
			log("core: KNOBS " + core.KNOBS + " | native on " + core.nativeModeMessage(true).join(" ")
				+ " | ring 64 blended " + core.ringPattern(64, core.BLENDED_BAR, false, 0).led.join(" ")
				+ " | date " + core.identityDate([0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x12, 0x17, 0xf7])
				+ " | cache messages " + count + " | hsv " + JSON.stringify(core.fromHsv(1 / 3, 1, 1)));
		}
		catch (error) {
			log("core: ERROR " + error);
		}
	}
}

function notifydeleted() {
	// Put the Twister back in its normal mode.
	try {
		if (surface) {
			surface.call("send_midi", 0xf0, 0x00, 0x01, 0x79, 0x06, 0x00, 0x00, 0xf7);
			surface.call("release_midi");
		}
	}
	catch (e) {}
}

log("script loaded");
