/**
 * The offer invariant, cross-checked against the router itself: every value
 * the completion popup offers — assembled exactly as pi splices it into the
 * line — must route to a state the user can act on: a run, a help page, or
 * the documented continuation refusals (`missing`, and for open-ended
 * candidates the bare-glyph and value-flag prefixes). The walker's own
 * predicates share the judge's code; this suite pins the *wiring* — that
 * the offer test sits at the right rule and position — against `route`,
 * so a drift fails here rather than in a user's popup.
 *
 * The sweep in `helpers.ts` seeds the hand-typed states the popup alone
 * cannot reach: the typed glyph prefixes and the committed flags ahead of
 * their selectors.
 */

import { describe, expect, test } from "vitest";
import {
	type Command,
	type CompletionSuppliers,
} from "../src/command/index.ts";
import { sweepOffers } from "./helpers.ts";
import {
	bareless,
	choicy,
	freeish,
	glyphish,
	kbish,
	soloCmd,
	tboxish,
	valish,
	web,
} from "./specs.ts";

/** Every fixture spec the sweep walks. */
const SPECS: Command[] = [
	web,
	tboxish,
	kbish,
	bareless,
	valish,
	glyphish,
	freeish,
	soloCmd,
	choicy,
];

/** A supplier vocabulary spanning four candidate shapes a spec's own need
 *  not supply: a plain word, a spec word (reserved where the slot is not
 *  exempt), a glyph-prefixed word no prefix rule claims, and a flag-shaped
 *  word the position cannot address. */
const VOCAB = ["alpha", "on", "all", "+deep", "--zap"];

/** A supplier map answering every leaf path with the shared vocabulary, so
 *  free-form slots fill and the sweep reaches past them. */
const universal = new Proxy(
	{},
	{ get: () => () => VOCAB },
) as CompletionSuppliers<Command>;

describe("every offered value routes to an actionable state", () => {
	// The total is a runaway guard, not a coverage target: measured over the
	// fixture specs the sweep asserts 1169 values, well under the cap.
	test("with a universal supplier filling every free-form slot", async () => {
		let total = 0;
		for (const spec of SPECS) {
			total += await sweepOffers(spec, universal);
		}
		expect(total).toBeGreaterThan(1150);
	}, 30_000);
});
