/**
 * The router: scans raw input, amputates the freeform tail at the first
 * `--` separator in the structured region — structure consumed at the entry,
 * not a flag matching skips — matches the head's words level by level, and
 * resolves the carried flags exactly once against the rule that runs.
 * The matching dispatch and completion share — classification, claiming,
 * the select-and-descend step, the positional verdict, flag resolution —
 * lives in `matching.ts`.
 */

import {
	flagAcceptors,
	rootLevel,
	settle,
	verdict,
	type FlagResolution,
	type Level,
} from "./matching.ts";
import { splitLine } from "./parse.ts";
import {
	addressOf,
	formOf,
	joinAddr,
	joinRoute,
	reservedLiterals,
} from "./derive.ts";
import { helpText, pointerFor } from "./help.ts";
import type { Command, ErrorReason, Route, Rule } from "./spec.ts";
import type { CommandPaths } from "./validate.ts";

/**
 * Route the string pi hands the command handler: scan, amputate the freeform
 * tail at the first `--` token in the structured region, note `--help`, match one selector word per
 * level over the head alone, resolve the carried flags exactly once against
 * the rule that runs, and return a `Route`.
 *
 * A spec word captured in an unprefixed supplier slot is refused as
 * `reserved` before any handler runs; the match is exact membership in
 * `reservedLiterals(command)`.
 */
export function route<C extends Command>(
	command: C,
	raw: string,
): Route<CommandPaths<C>> {
	const reserved = reservedLiterals(command);
	// The tail is amputated before any rule is consulted.
	const { words, flagTokens, help, text } = splitLine(raw);

	// The traversal runs on widened `Rule` values, so the path union is
	// unprovable here; the cast holds because `routeLevel` only ever emits
	// paths built by the same `joinRoute`/`SubPaths` rule ids the path
	// derivation computes. Keep the two in sync when `SubPaths` changes.
	return routeLevel(rootLevel(command), words, {
		flagTokens,
		help,
		reserved,
		text,
	}) as Route<CommandPaths<C>>;
}

/** What the line carries past matching — the head's flag tokens, help
 * request, the command's reserved literals and the freeform `text`. The same
 * record rides every level of the traversal. */
interface Carried {
	flagTokens: string[];
	help: boolean;
	reserved: ReadonlySet<string>;
	text: string | undefined;
}

type Outcome = Route<string>;

/** The identity triple every default sentence names: the typed address the
 * message points at, the route path and grammar form the route carries.
 * Derived once per rejecting site, so the three cannot disagree. */
interface Site {
	address: string;
	path: string;
	form: string;
}

/** The rejecting rule's site. */
function ruleSite(level: Level, rule: Rule): Site {
	return {
		address: addressOf(rule, level.addr),
		path: joinRoute(level.path, rule.id),
		form: formOf(rule, level.addr),
	};
}

/** The rejecting level's own site. */
function levelSite(level: Level): Site {
	return {
		address: level.addr,
		path: level.path,
		form: joinAddr(level.addr, level.command.usage),
	};
}

/** The level-rejection epilogue shared by `unknown-input` and `reserved` —
 * `reason` carries the distinction. */
function unknownInput(
	level: Level,
	reason: "unknown-input" | "reserved",
): Outcome {
	return errRoute(
		reason,
		`Unknown input for /${level.addr}.`,
		levelSite(level),
	);
}

function routeLevel(level: Level, words: string[], carried: Carried): Outcome {
	const settled = settle(level, words, carried.help);
	if (settled === undefined) {
		// Shared epilogue for unmatched input and for empty input with no bare
		// rule: help wins, then flags — diagnosed before unknown input, so the
		// reason does not depend on unmatched words — then the committed
		// separator's refusal, then the menu or unknown-input. The refusal
		// precedes the empty-words menu and the unknown-input answer so an
		// amputated tail can never vanish into either.
		if (carried.help) {
			return helpRoute(level.root, level.path);
		}
		const [firstFlag] = carried.flagTokens;
		if (firstFlag !== undefined) {
			return unknownFlagErr(level, firstFlag, levelSite(level));
		}
		if (carried.text !== undefined) {
			return unclaimedTailErr(levelSite(level));
		}
		if (words.length === 0) {
			return helpRoute(level.root, level.path);
		}
		return unknownInput(level, "unknown-input");
	}
	// A claimed rule owns the outcome — success or its own error — so nothing
	// falls through past it. The descent and the leaf hand-off are `settle`'s
	// shared shape.
	if (settled.kind === "sub") {
		return routeLevel(settled.level, settled.payload, carried);
	}
	return runRule(settled.level, settled.rule, settled.payload, carried);
}

function runRule(
	level: Level,
	rule: Rule,
	rest: string[],
	carried: Carried,
): Outcome {
	const site = ruleSite(level, rule);
	const { address, path, form } = site;

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (carried.help) {
		return helpRoute(level.root, path);
	}

	// The enum refusal is one sentence whether the line stopped on a dead or
	// a pending wrong slot.
	const enumErr = (slot: string | undefined) =>
		errRoute("enum", `Expected /${form}; got "${slot ?? ""}".`, site);
	const judged = verdict(rule, rest, carried.flagTokens, carried.reserved);
	if (judged.kind === "dead") {
		// A dead state no continuation repairs; the reason picks the error.
		if (judged.reason === "flags") {
			const res = judged.resolution;
			return res.reason === "unknown-flag"
				? unknownFlagErr(level, res.token, site)
				: errRoute(res.reason, flagMessage(res), site);
		}
		if (judged.reason === "reserved") {
			// The router cannot know the user's intent, so the default wording is
			// the plain unknown-input refusal; `reason` is the caller's signal.
			return unknownInput(level, "reserved");
		}
		if (judged.reason === "empty-subject") {
			return errRoute("empty-subject", `Expected /${form}.`, site);
		}
		if (judged.reason === "arity") {
			return errRoute("arity", `Too many arguments for /${address}.`, site);
		}
		return enumErr(judged.slot);
	}
	if (judged.kind === "pending") {
		// A pending state is an error once the line stops here: the missing
		// slot is an arity complaint, a wrong trailing word an enum one.
		return judged.reason === "arity"
			? errRoute("arity", `Expected /${form}.`, site)
			: enumErr(judged.slot);
	}

	// The separator's decisions ride the success return: on the freeform
	// rule the amputated tail is the `text` value (`""` when empty); on any
	// other rule the tail would vanish into the run, so the line refuses
	// at the site where the head terminated.
	if (carried.text !== undefined && rule.freeform === undefined) {
		return unclaimedTailErr(site);
	}
	return {
		kind: "run",
		path,
		args: judged.args,
		flags: judged.flags,
		text: carried.text,
	};
}

/** The default sentences for the two value-shape flag failures. */
function flagMessage(
	resolved: Extract<
		FlagResolution,
		{ reason: "missing-value" | "empty-value" }
	>,
): string {
	return resolved.reason === "missing-value"
		? `Flag --${resolved.name} is missing its value; use --${resolved.name}=<value>.`
		: `Flag --${resolved.name} has an empty value; use --${resolved.name}=<value>.`;
}

/** Sibling addresses in the unknown-flag sentence before the list becomes noise. */
const KNOWN_ON_CAP = 3;

/** The unknown-flag error with the sibling enumeration. `flagAcceptors`
 * names every sibling rule whose address re-routes with the offending token typed
 * back — probed as the token itself, so a `values` declarer is enumerated
 * only for the `=value` form and a bool declarer never for it — and each
 * listed address routes back when typed with the token, so the enumerated
 * sentence carries no pointer of its own. No sibling accepts the token: the
 * generic sentence with the rejecting site's pointer. Past the cap: the
 * sentence points at the rejecting level. */
function unknownFlagErr(level: Level, token: string, site: Site): Outcome {
	const knownOn = flagAcceptors(level.command, token).map((rule) =>
		addressOf(rule, level.addr),
	);
	if (knownOn.length === 0) {
		return errRoute("unknown-flag", `Unknown flag ${token}.`, site);
	}
	const head = `Unknown flag ${token} for /${site.address}.`;
	if (knownOn.length > KNOWN_ON_CAP) {
		return errRoute("unknown-flag", head, site, level.addr);
	}
	return errRoute(
		"unknown-flag",
		`${head} Known on: ${knownOn.map((addr) => `/${addr}`).join(", ")}.`,
		site,
		false,
	);
}

/** The refusal for a committed separator on a command with no rule to claim
 * the tail. The sentence matches the unknown-flag default because the offending
 * token is literally `--`; the distinct reason lets callers own the wording. */
function unclaimedTailErr(site: Site): Outcome {
	return errRoute("unclaimed-tail", "Unknown flag --.", site);
}

/** The help outcome for a resolved path: the path passes through so a
 * caller overriding the wording can re-render the right block. */
function helpRoute(root: Command, path: string): Outcome {
	return {
		kind: "help",
		path,
		message: helpText(root, path),
		level: "info",
	};
}

/** An error route: the rejecting site's route path and grammar form pass
 * through, and the pointer suffix names `pointer` — the site's address by
 * default. `pointer: false` omits the suffix: the enumerated unknown-flag
 * sentence, whose listed addresses are themselves pointers. */
function errRoute(
	reason: ErrorReason,
	message: string,
	site: Site,
	pointer: string | false = site.address,
): Outcome {
	return {
		kind: "error",
		reason,
		path: site.path,
		form: site.form,
		message: pointer === false ? message : `${message} ${pointerFor(pointer)}`,
		level: "error",
	};
}
