// Prints the results of the C++ core of Spin (SpinCore.hpp of the Entangled Particles plugin) as JSON.
// tests/test_spin_core.js compares the JavaScript port with these results.
//
// To make golden.json again (only necessary after a change of SpinCore.hpp):
//   cd spin-live
//   c++ -std=c++11 -I ../plugins/EntangledParticles/src tests/dump_core.cpp -o /tmp/dump_core
//   /tmp/dump_core > tests/golden.json
//
// All inputs with fractions are exact binary fractions (for example k / 1024). Then the 32-bit numbers of
// C++ and the 64-bit numbers of JavaScript give the same result, and the comparison can be exact.

#include "SpinCore.hpp"
#include <cstdio>
#include <vector>

static bool firstItem = true;
static void open(const char* name) {
	std::printf("%s\"%s\": [", firstItem ? "" : ",\n", name);
	firstItem = false;
}
static void close() {
	std::printf("]");
}
static void sep(bool& first) {
	if (!first)
		std::printf(",");
	first = false;
}
static void printMessage(const spin::Message& m) {
	std::printf("[");
	for (int i = 0; i < m.size; ++i)
		std::printf("%s%d", i ? "," : "", m.bytes[i]);
	std::printf("]");
}

// The same random numbers as in test_spin_core.js.
static uint32_t seed = 12345;
static int rnd(int n) {
	seed = seed * 1664525u + 1013904223u;
	return (int) ((seed >> 8) % (uint32_t) n);
}

int main() {
	std::printf("{\n");
	bool first;

	// Constants.
	std::printf("\"constants\": {\"KNOBS\": %d, \"BANKS\": %d, \"SIDE_BUTTONS\": %d, \"RING_LEDS\": %d, "
		"\"STYLE_COUNT\": %d, \"ACTION_COUNT\": %d, \"FINE_FACTOR\": %.9g, \"RANGE_COUNT\": %d, "
		"\"RESOLUTION_COUNT\": %d, \"SMOOTHING_COUNT\": %d, \"FACE_COUNT\": %d, \"FACE_IMAGE\": %d, "
		"\"IMAGE_LEVEL_COUNT\": %d, \"NAME_LENGTH\": %d, \"DEFAULT_CHANNEL\": %d, \"CC_TURN\": %d, "
		"\"CC_PUSH\": %d, \"CC_SIDE\": %d, \"SIDE_PREVIOUS_BANK\": %d, \"SIDE_NEXT_BANK\": %d, "
		"\"SIDE_BOTTOM_LEFT\": %d, \"SIDE_BOTTOM_RIGHT\": %d, \"MINIMUM_FIRMWARE_DATE\": %d, "
		"\"DOT\": %d, \"BAR\": %d, \"BLENDED_BAR\": %d, \"SPREAD_BAR\": %d, "
		"\"PUSH_GATE\": %d, \"PUSH_TOGGLE\": %d, \"PUSH_RESET\": %d, \"PUSH_FINE\": %d, "
		"\"EVENT_NONE\": %d, \"EVENT_TURN\": %d, \"EVENT_PUSH\": %d, \"EVENT_SIDE\": %d}",
		spin::KNOBS, spin::BANKS, spin::SIDE_BUTTONS, spin::RING_LEDS, (int) spin::STYLE_COUNT,
		(int) spin::ACTION_COUNT, spin::FINE_FACTOR, spin::RANGE_COUNT, spin::RESOLUTION_COUNT,
		spin::SMOOTHING_COUNT, spin::FACE_COUNT, spin::FACE_IMAGE, spin::IMAGE_LEVEL_COUNT, spin::NAME_LENGTH,
		spin::DEFAULT_CHANNEL, spin::CC_TURN, spin::CC_PUSH, spin::CC_SIDE, spin::SIDE_PREVIOUS_BANK,
		spin::SIDE_NEXT_BANK, spin::SIDE_BOTTOM_LEFT, spin::SIDE_BOTTOM_RIGHT, spin::MINIMUM_FIRMWARE_DATE,
		(int) spin::DOT, (int) spin::BAR, (int) spin::BLENDED_BAR, (int) spin::SPREAD_BAR,
		(int) spin::PUSH_GATE, (int) spin::PUSH_TOGGLE, (int) spin::PUSH_RESET, (int) spin::PUSH_FINE,
		(int) spin::EVENT_NONE, (int) spin::EVENT_TURN, (int) spin::EVENT_PUSH, (int) spin::EVENT_SIDE);
	firstItem = false;

	open("styleNames");
	for (int i = 0; i < spin::STYLE_COUNT; ++i)
		std::printf("%s\"%s\"", i ? "," : "", spin::STYLE_NAMES[i]);
	close();
	open("actionNames");
	for (int i = 0; i < spin::ACTION_COUNT; ++i)
		std::printf("%s\"%s\"", i ? "," : "", spin::ACTION_NAMES[i]);
	close();
	// [name, low, high, bipolar, default position]
	open("ranges");
	for (int i = 0; i < spin::RANGE_COUNT; ++i)
		std::printf("%s[\"%s\",%.9g,%.9g,%d,%.9g]", i ? "," : "", spin::RANGES[i].name, spin::RANGES[i].low,
			spin::RANGES[i].high, spin::RANGES[i].bipolar ? 1 : 0, spin::defaultPosition(i));
	close();
	// [name, steps]
	open("resolutions");
	for (int i = 0; i < spin::RESOLUTION_COUNT; ++i)
		std::printf("%s[\"%s\",%d]", i ? "," : "", spin::RESOLUTION_NAMES[i], spin::RESOLUTION_STEPS[i]);
	close();
	// [name, seconds]
	open("smoothings");
	for (int i = 0; i < spin::SMOOTHING_COUNT; ++i)
		std::printf("%s[\"%s\",%.9g]", i ? "," : "", spin::SMOOTHING_NAMES[i], spin::SMOOTHING_TIMES[i]);
	close();
	// [name, level]
	open("imageLevels");
	for (int i = 0; i < spin::IMAGE_LEVEL_COUNT; ++i)
		std::printf("%s[\"%s\",%.9g]", i ? "," : "", spin::IMAGE_LEVEL_NAMES[i], spin::IMAGE_LEVELS[i]);
	close();
	// [name, r, g, b, light]
	open("faces");
	for (int i = 0; i < spin::FACE_COUNT; ++i)
		std::printf("%s[\"%s\",%d,%d,%d,%d]", i ? "," : "", spin::FACES[i].name, spin::FACES[i].r, spin::FACES[i].g,
			spin::FACES[i].b, spin::faceIsLight(i) ? 1 : 0);
	close();
	// off, white, then the bank colours: [r, g, b]
	open("colours");
	std::printf("[%d,%d,%d],[%d,%d,%d]", spin::COLOUR_OFF.r, spin::COLOUR_OFF.g, spin::COLOUR_OFF.b,
		spin::COLOUR_WHITE.r, spin::COLOUR_WHITE.g, spin::COLOUR_WHITE.b);
	for (int i = 0; i < spin::BANKS; ++i)
		std::printf(",[%d,%d,%d]", spin::BANK_COLOURS[i].r, spin::BANK_COLOURS[i].g, spin::BANK_COLOURS[i].b);
	close();
	// Default settings of a knob: [r, g, b, push r, push g, push b, style, range, action]
	open("knobDefaults");
	{
		spin::KnobSettings k;
		std::printf("%d,%d,%d,%d,%d,%d,%d,%d,%d", k.colour.r, k.colour.g, k.colour.b, k.pushColour.r,
			k.pushColour.g, k.pushColour.b, k.style, k.range, k.action);
	}
	close();

	// Rings: [position, style, detent, detentColour, 11 LEDs, detentRed, detentBlue]
	open("rings");
	first = true;
	const int detentColours[5] = {0, 64, 127, -3, 200};
	for (int style = -1; style <= 4; ++style)
		for (int detent = 0; detent < 2; ++detent)
			for (int c = 0; c < 5; ++c) {
				// The detent colour changes the result only at positions 63 and 64.
				for (int position = -5; position <= 140; ++position) {
					if (c > 0 && position != 63 && position != 64)
						continue;
					spin::Ring ring = spin::ringPattern(position, style, detent != 0, detentColours[c]);
					sep(first);
					std::printf("\n[%d,%d,%d,%d", position, style, detent, detentColours[c]);
					for (int i = 0; i < spin::RING_LEDS; ++i)
						std::printf(",%.9g", ring.led[i]);
					std::printf(",%.9g,%.9g]", ring.detentRed, ring.detentBlue);
				}
			}
	close();

	// Volts: [range, position * 8, toVolts, fromVolts(position * 24 - 12 V)]
	open("volts");
	first = true;
	for (int range = -1; range <= spin::RANGE_COUNT; ++range)
		for (int k = -4; k <= 12; ++k) {
			sep(first);
			std::printf("[%d,%d,%.9g,%.9g]", range, k, spin::toVolts(k / 8.f, range), spin::fromVolts(k / 8.f * 24.f - 12.f, range));
		}
	close();

	// Ring positions for position = k / 1024, k = -8 to 1032.
	open("ringPositions");
	for (int k = -8; k <= 1032; ++k)
		std::printf("%s%d", k > -8 ? "," : "", spin::ringPosition(k / 1024.f));
	close();

	// Colours from hue = h / 32, saturation = s / 4, value = v / 4: [h, s, v, r, g, b]
	open("hsv");
	first = true;
	for (int h = -40; h <= 72; ++h)
		for (int s = 0; s <= 4; ++s)
			for (int v = 0; v <= 4; ++v) {
				spin::Rgb c = spin::fromHsv(h / 32.f, s / 4.f, v / 4.f);
				sep(first);
				std::printf("[%d,%d,%d,%d,%d,%d]", h, s, v, c.r, c.g, c.b);
			}
	close();

	// Messages. The inputs are in the same order as in the test.
	open("nativeMode");
	printMessage(spin::nativeModeMessage(false));
	std::printf(",");
	printMessage(spin::nativeModeMessage(true));
	std::printf(",");
	printMessage(spin::identityRequestMessage());
	close();
	open("ringConfig");
	first = true;
	const int detentInputs[5] = {-1, 0, 64, 127, 128};
	for (int knob = -1; knob <= 16; ++knob)
		for (int style = -1; style <= 4; ++style)
			for (int detent = 0; detent < 2; ++detent)
				for (int c = 0; c < 5; ++c) {
					sep(first);
					printMessage(spin::ringConfigMessage(knob, style, detent != 0, detentInputs[c]));
				}
	close();
	open("colour");
	first = true;
	const int parts[6] = {0, 1, 40, 127, 128, 255};
	for (int knob = -1; knob <= 16; ++knob)
		for (int r = 0; r < 6; ++r)
			for (int g = 0; g < 6; ++g)
				for (int b = 0; b < 6; ++b) {
					spin::Rgb c = {(uint8_t) parts[r], (uint8_t) parts[g], (uint8_t) parts[b]};
					sep(first);
					printMessage(spin::colourMessage(knob, c));
				}
	close();
	open("inputMode");
	first = true;
	for (int knob = -1; knob <= 16; ++knob)
		for (int speed = 0; speed < 2; ++speed)
			for (int maxStep = -1; maxStep <= 18; ++maxStep) {
				sep(first);
				printMessage(spin::inputModeMessage(knob, speed != 0, maxStep));
			}
	close();
	open("ringPosition");
	first = true;
	const int channels[5] = {0, 3, 15, 16, 19};
	const int positions[6] = {-1, 0, 64, 127, 128, 300};
	for (int c = 0; c < 5; ++c)
		for (int knob = -1; knob <= 16; ++knob)
			for (int p = 0; p < 6; ++p) {
				sep(first);
				printMessage(spin::ringPositionMessage(channels[c], knob, positions[p]));
			}
	close();

	// Decode: [type, index, value, channel] for each status, number and value.
	open("decode");
	first = true;
	const int statuses[6] = {0xb0, 0xb3, 0xbf, 0x93, 0xc3, 0xa3};
	const int values[8] = {0, 1, 47, 63, 64, 65, 81, 127};
	for (int s = 0; s < 6; ++s)
		for (int number = 0; number < 128; ++number)
			for (int v = 0; v < 8; ++v) {
				const uint8_t bytes[3] = {(uint8_t) statuses[s], (uint8_t) number, (uint8_t) values[v]};
				spin::Event e = spin::decode(bytes, 3);
				sep(first);
				std::printf("[%d,%d,%d,%d]", (int) e.type, e.index, e.value, e.channel);
			}
	close();

	// Identity answers: the date for each of these messages.
	open("identity");
	{
		const uint8_t good[17] = {0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x11, 0x20, 0xf7};
		// The answer that the Twister gave in the connection test in Live.
		const uint8_t live[17] = {0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x20, 0x26, 0x12, 0x17, 0xf7};
		std::printf("%d,%d", spin::identityDate(good, 17), spin::identityDate(live, 17));
		// One byte changed, for each position and three values.
		const int changes[3] = {0x00, 0x1a, 0x7f};
		for (int i = 0; i < 17; ++i)
			for (int c = 0; c < 3; ++c) {
				uint8_t bytes[17];
				std::memcpy(bytes, good, 17);
				bytes[i] = (uint8_t) changes[c];
				std::printf(",%d", spin::identityDate(bytes, 17));
			}
		// Shorter and longer messages.
		for (int size = 0; size <= 17; ++size)
			std::printf(",%d", spin::identityDate(good, size));
		const uint8_t longer[19] = {0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x79, 0x05, 0x00, 0x01, 0x00, 0x09, 0x09, 0x20, 0x25, 0x03, 0x31, 0xf7};
		std::printf(",%d", spin::identityDate(longer, 19));
	}
	close();

	// Banks: for each set of banks (bit b = bank b has a module).
	// nextBank: current 0 to 3, direction +1 then -1. freeBank: wanted -1 to 4.
	open("nextBank");
	first = true;
	for (int set = 0; set < 16; ++set) {
		bool present[spin::BANKS];
		for (int b = 0; b < spin::BANKS; ++b)
			present[b] = (set >> b) & 1;
		for (int current = 0; current < spin::BANKS; ++current) {
			sep(first);
			std::printf("%d,%d", spin::nextBank(present, current, 1), spin::nextBank(present, current, -1));
		}
	}
	close();
	open("freeBank");
	first = true;
	for (int set = 0; set < 16; ++set) {
		bool present[spin::BANKS];
		for (int b = 0; b < spin::BANKS; ++b)
			present[b] = (set >> b) & 1;
		for (int wanted = -1; wanted <= spin::BANKS; ++wanted) {
			sep(first);
			std::printf("%d", spin::freeBank(present, wanted));
		}
	}
	close();

	// The record of the hardware: 2000 random steps. Each step: [agrees, budget that remains, bytes sent].
	open("cache");
	first = true;
	{
		spin::Cache cache;
		spin::Show wants[spin::KNOBS];
		for (int i = 0; i < spin::KNOBS; ++i) {
			wants[i].style = spin::BAR;
			wants[i].detent = 0;
			wants[i].detentColour = 127;
			wants[i].colour = spin::BANK_COLOURS[0];
			wants[i].speed = 1;
			wants[i].maxStep = 0;
			wants[i].position = 0;
		}
		for (int step = 0; step < 2000; ++step) {
			int forget = rnd(40);
			if (forget == 0)
				cache.forgetAll();
			else if (forget == 1)
				cache.forget(rnd(spin::KNOBS));
			int knob = rnd(spin::KNOBS);
			spin::Show& want = wants[knob];
			int field = rnd(8);
			int number = rnd(128);
			if (field == 0)
				want.style = (uint8_t) (number % 4);
			else if (field == 1)
				want.detent = (uint8_t) (number % 2);
			else if (field == 2)
				want.detentColour = (uint8_t) number;
			else if (field == 3)
				want.colour = number % 5 == 4 ? spin::COLOUR_WHITE : spin::BANK_COLOURS[number % 5];
			else if (field == 4)
				want.speed = (uint8_t) (number % 2);
			else if (field == 5)
				want.maxStep = (uint8_t) (number % 18);
			else if (field == 6)
				want.position = (uint8_t) number;
			int channel = rnd(16);
			int budget = rnd(6);
			std::vector<spin::Message> sent;
			bool ok = cache.sync(knob, want, channel, [&](const spin::Message& m) { sent.push_back(m); }, budget);
			sep(first);
			std::printf("\n[%d,%d", ok ? 1 : 0, budget);
			for (size_t m = 0; m < sent.size(); ++m)
				for (int i = 0; i < sent[m].size; ++i)
					std::printf(",%d", sent[m].bytes[i]);
			std::printf("]");
		}
	}
	close();

	std::printf("\n}\n");
	return 0;
}
