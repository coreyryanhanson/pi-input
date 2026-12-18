/**
 * The route's default rejection sentences: one builder per sentence shape,
 * each a deterministic default `renderRoute` composes from the route's
 * structure; a caller replaces the wording by rendering from that structure
 * itself. The
 * unknown-flag sentence, its cap and its enumeration live together, so the
 * wording and the data it names cannot drift. No runtime imports — the
 * vocabulary layer derives no semantics of its own; `Site` and the
 * enumeration data arrive from the layers below.
 */

import type { Site } from "./route.ts";

/** `See: /web cookies --help.` — the pointer suffix the standard error
 * shape appends, and the standalone `pointer` renderer's core. */
export function pointerFor(address: string): string {
	return `See: /${address} --help.`;
}

/** A sentence with its pointer suffix — the standard error shape. */
function withPointer(sentence: string, address: string): string {
	return `${sentence} ${pointerFor(address)}`;
}

/** The unknown-input refusal. Also a reserved word's default: the router
 * cannot know the user's intent, so the wording is the plain refusal and
 * `reason` is the caller's signal. */
export function unknownInputMessage(site: Site): string {
	return withPointer(`Unknown input for /${site.address}.`, site.address);
}

/** The `Expected /<form>` refusal for a line that stopped short: the empty
 * subject and the missing positional slot share the sentence. */
export function expectedFormMessage(site: Site): string {
	return withPointer(`Expected /${site.form}.`, site.address);
}

/** The selector-slot refusal: the form, then the offending word. */
export function enumSlotMessage(site: Site, slot: string): string {
	return withPointer(`Expected /${site.form}; got "${slot}".`, site.address);
}

/** The arity refusal for a completed line that carries too much. */
export function tooManyArgsMessage(site: Site): string {
	return withPointer(`Too many arguments for /${site.address}.`, site.address);
}

/** The default sentences for the two value-shape flag failures — the plain
 * data of the failed resolution, not `flags.ts`'s `DeadRefusal` (the full
 * `Rejection` from `route.ts`). */
export function flagValueMessage(
	site: Site,
	resolved: { reason: "missing-value" | "empty-value"; name: string },
): string {
	const sentence =
		resolved.reason === "missing-value"
			? `Flag --${resolved.name} is missing its value; use --${resolved.name}=<value>.`
			: `Flag --${resolved.name} has an empty value; use --${resolved.name}=<value>.`;
	return withPointer(sentence, site.address);
}

/** The exclusive-set refusal: one sentence naming the set's first two
 * committed members in declared order, then the standard pointer — every
 * further member conflicts identically, so two names carry the sentence. */
export function exclusiveFlagMessage(
	site: Site,
	names: readonly [string, string, ...string[]],
): string {
	const [first, second] = names;
	return withPointer(
		`Flags --${first} and --${second} are mutually exclusive.`,
		site.address,
	);
}

/** Sibling addresses in the unknown-flag sentence before the list becomes noise. */
const KNOWN_ON_CAP = 3;

/** The unknown-flag sentence. `knownOn` lists the sibling addresses whose
 * line re-routes with the token typed back (flags.ts's `knownOnFor`, probed
 * as the token itself), and each listed address routes back when typed with
 * the token, so the enumerated sentence carries no pointer of its own. An
 * empty list: the generic sentence with the rejecting site's pointer. Past
 * the cap: the sentence points at the rejecting level, `levelAddr`. */
export function unknownFlagMessage(
	site: Site,
	token: string,
	knownOn: readonly string[],
	levelAddr: string,
): string {
	if (knownOn.length === 0) {
		return withPointer(`Unknown flag ${token}.`, site.address);
	}
	const head = `Unknown flag ${token} for /${site.address}.`;
	if (knownOn.length > KNOWN_ON_CAP) {
		return withPointer(head, levelAddr);
	}
	return `${head} Known on: ${knownOn.map((addr) => `/${addr}`).join(", ")}.`;
}

/** The refusal for a committed separator on a command with no rule to claim
 * the tail. The sentence matches the unknown-flag default because the
 * offending token is literally `--`; the distinct reason lets callers own
 * the wording. */
export function unclaimedTailMessage(site: Site): string {
	return withPointer("Unknown flag --.", site.address);
}
