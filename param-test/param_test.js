// Spin for Live: parameter test (a v8ui script).
// Questions: does a value that the script sends to a Live parameter make an undo step in Live? Does the
// parameter send the value back? Do v8ui, require and pointer events work in a device?
// Commands come from udpreceive 7403. The log goes to log.txt in the source folder.

autowatch = 1;
inlets = 1;
outlets = 0;

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

const LOG_PATH = "/Users/robschoen/Dropbox/CC/Racks/spin-live/param-test/log.txt";
const NAMES = ["p_auto", "p_stored", "p_hidden", "p_toggle", "p_blob"];
let lines = [];
const start = Date.now();
let core = null;
let coreError = "";
let ringValue = 64;
let lastPointer = "";

function log(text) {
	lines.push(("       " + (Date.now() - start)).slice(-8) + " ms  " + text);
}
const flushTask = new Task(function () {
	if (!lines.length)
		return;
	try {
		const f = new File(LOG_PATH, "write", "TEXT");
		if (f.isopen) {
			f.position = f.eof;
			for (const line of lines)
				f.writeline(line);
			f.close();
		}
	}
	catch (e) {
		post("param test: log error " + e + "\n");
	}
	lines = [];
}, this);
flushTask.interval = 300;
flushTask.repeat();

try {
	core = require("spin_core.js");
}
catch (e) {
	coreError = String(e);
}
log("script loaded. core: " + (core ? "ok, KNOBS " + core.KNOBS : "ERROR " + coreError));

function named(name) {
	return this.patcher.getnamed(name);
}

function lomValues() {
	const out = [];
	try {
		const device = new LiveAPI("this_device");
		const ids = device.get("parameters");
		for (let i = 0; i + 1 < ids.length; i += 2) {
			const p = new LiveAPI("id " + ids[i + 1]);
			out.push(p.get("name") + "=" + p.get("value"));
		}
	}
	catch (e) {
		out.push("ERROR " + e);
	}
	return out.join(", ");
}

function maxValues() {
	return NAMES.map(function (name) {
		try {
			const o = this.patcher.getnamed(name);
			return name + "=" + (o ? JSON.stringify(o.getvalueof()) : "none");
		}
		catch (e) {
			return name + "=ERROR " + e;
		}
	}, this).join(", ");
}

function anything() {
	const name = messagename.replace(/^\//, "");
	const a = arrayfromargs(arguments);
	if (name === "from") {
		log("OUT of " + a[0] + ": " + a.slice(1).join(" "));
		return;
	}
	log("command: " + name + " " + a.join(" "));
	if (name === "read") {
		log("Max values: " + maxValues());
		log("Live values: " + lomValues());
		const set = new LiveAPI("live_set");
		log("can_undo " + set.get("can_undo") + ", can_redo " + set.get("can_redo"));
	}
	else if (name === "send") {
		// send <name> <mode> <values...>   mode 0: the value. mode 1: "set" and the value.
		const o = this.patcher.getnamed(a[0]);
		const values = a.slice(2);
		if (a[1] === 1)
			o.message.apply(o, ["set"].concat(values));
		else
			o.message.apply(o, values);
	}
	else if (name === "series") {
		// series <name> <mode> <count> <interval ms>: values 10, 20, ...
		const o = this.patcher.getnamed(a[0]);
		const mode = a[1], count = a[2];
		let i = 0;
		const t = new Task(function () {
			i++;
			if (mode === 1)
				o.message("set", i * 10);
			else
				o.message(i * 10);
			if (i >= count) {
				t.cancel();
				log("series done: " + a[0] + " mode " + mode);
			}
		}, this);
		t.interval = a[3] || 100;
		t.repeat();
	}
	else if (name === "undo") {
		new LiveAPI("live_set").call("undo");
		log("undo called");
	}
	else if (name === "redo") {
		new LiveAPI("live_set").call("redo");
		log("redo called");
	}
	else if (name === "ring") {
		ringValue = a[0];
		mgraphics.redraw();
	}
	else if (name === "size") {
		log("box size " + box.rect.join(" ") + ", lastPointer " + lastPointer);
	}
}

function bang() {
	log("bang from live.thisdevice");
	log("Max values: " + maxValues());
	log("Live values: " + lomValues());
}

function paint() {
	const g = mgraphics;
	const w = box.rect[2] - box.rect[0], h = box.rect[3] - box.rect[1];
	g.set_source_rgba(0.09, 0.09, 0.1, 1);
	g.rectangle(0, 0, w, h);
	g.fill();
	if (!core) {
		g.set_source_rgba(1, 0.4, 0.2, 1);
		g.move_to(6, 20);
		g.show_text("no core");
		return;
	}
	const ring = core.ringPattern(ringValue, core.BLENDED_BAR, false, 0);
	const cx = w / 2, cy = h / 2 + 6, r = Math.min(w, h) * 0.36;
	for (let i = 0; i < core.RING_LEDS; ++i) {
		const angle = (-225 + i * 27) * Math.PI / 180;
		const level = ring.led[i];
		g.set_source_rgba(0.25 + 0.75 * level, 0.25 + 0.75 * level, 0.28 + 0.72 * level, 1);
		g.arc(cx + r * Math.cos(angle), cy + r * Math.sin(angle), 3.2, 0, 2 * Math.PI);
		g.fill();
	}
	g.set_source_rgba(0, 0.31, 1, 1);
	g.rectangle(cx - 12, cy + r * 0.78, 24, 4);
	g.fill();
	g.set_source_rgba(0.8, 0.8, 0.8, 1);
	g.select_font_face("Arial");
	g.set_font_size(10);
	g.move_to(6, 12);
	g.show_text("ring " + ringValue + "  " + lastPointer);
}

function onpointerdown(e) {
	lastPointer = "down " + Math.round(e.clientX) + " " + Math.round(e.clientY);
	log("pointer " + lastPointer + " buttons " + e.buttons + " shift " + e.shiftKey);
	mgraphics.redraw();
}
function onpointermove(e) {
	if (e.buttons) {
		ringValue = Math.max(0, Math.min(127, Math.round(127 - e.clientY)));
		lastPointer = "drag " + Math.round(e.clientX) + " " + Math.round(e.clientY);
		mgraphics.redraw();
	}
}
function onpointerup(e) {
	lastPointer = "up " + Math.round(e.clientX) + " " + Math.round(e.clientY);
	log("pointer " + lastPointer);
	mgraphics.redraw();
}
