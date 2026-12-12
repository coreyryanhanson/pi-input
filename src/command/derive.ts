/**
 * Spec-derived text: the typed address, grammar form and route path every
 * renderer and the router compose through, plus the reserved-literal
 * vocabulary. All derive from the spec, so no rendered string can diverge
 * from what routing accepts.
 */

import type { Command, Group, Rule, Slot } from "./spec.ts";

/** Joins a parent route path with a rule id (`""` + `home` → `home`,
 * `cookies` + `import` → `cookies/import`). */
export function joinRoute(prefix: string, id: string): string {
	return prefix === "" ? id : `${prefix}/${id}`;
}

/** Joins a typed address with a rule's selector word, skipping empty ones. */
export function joinAddr(addr: string, head: string): string {
	return head === "" ? addr : `${addr} ${head}`;
}

/** The words that select a rule at its level: the declared `word`, the
 * prefix glyph, or nothing at all — bare and fallback rules are selected by
 * the absence of input. Rule ids are internal identity (handler keys, route
 * paths) and need not be typeable, so user-facing text derives from the
 * match, never from the id. */
export function addressOf(rule: Rule, levelAddr: string): string {
	switch (rule.match.kind) {
		case "words":
			return `${levelAddr} ${rule.match.word}`;
		case "word-prefix":
			return `${levelAddr} ${rule.match.prefix}`;
		default:
			return levelAddr;
	}
}

/** Renders one slot as its grammar token — declared requiredness only, no
 * positional heuristics: `<name>` / `[<name>]`, `<a | b>` / `[a | b]`. */
function renderSlot(slot: Slot): string {
	if (slot.kind === "word") {
		return slot.optional === true ? `[<${slot.name}>]` : `<${slot.name}>`;
	}
	const options = slot.options.join(" | ");
	return slot.optional === true ? `[${options}]` : `<${options}>`;
}

/** The grammar the slot list renders: every slot's token, space-joined —
 * except a word slot declaring `requires`, which nests inside the preceding
 * optional's brackets (`[<domain> [<name>]]`): the render of the dependency
 * positional binding already guarantees, since a slot fills only after every
 * earlier slot. A word-prefix rule's slot 0 glues to the glyph (`+<toolset>`),
 * the rest space-joined after it. Flags never enter the grammar — they render
 * in the `Flags:` block — so the derived text states exactly what routing
 * accepts. */
function grammarOf(rule: Rule): string {
	const rendered: string[] = [];
	for (const slot of rule.slots ?? []) {
		const token = renderSlot(slot);
		const prev = rendered.at(-1);
		if (
			slot.kind === "word" &&
			slot.optional === true &&
			slot.requires !== undefined &&
			prev !== undefined &&
			prev.startsWith("[") &&
			prev.endsWith("]")
		) {
			// Nest one bracket level deeper than the slot before: the insertion
			// point is the innermost close bracket, the first `]` of the trailing
			// run. Validation pins the chain, so the run is the predecessor's
			// depth plus one; an unvalidated spec degrades to the flat render.
			const run = /]+$/.exec(prev)?.[0].length ?? 1;
			rendered[rendered.length - 1] =
				`${prev.slice(0, prev.length - run)} ${token}${prev.slice(prev.length - run)}`;
			continue;
		}
		rendered.push(token);
	}
	if (rule.match.kind === "word-prefix") {
		// Slot 0 is required by validation; an empty list only reaches an
		// unvalidated spec, and "" lets bareFormOf fall back to the bare
		// address instead of repeating the prefix the address already ends in.
		const head = rendered[0];
		if (head === undefined) return "";
		return [rule.match.prefix + head, ...rendered.slice(1)].join(" ");
	}
	return rendered.join(" ");
}

/** The rule's bare grammar form at its level: the typed address plus the
 * slot list's derived grammar — without the freeform-tail suffix.
 * `menuLines` composes it with a trailing `--help`, which sits where the tail
 * would go. A word-prefix rule's grammar begins with the prefix glyph
 * (`+<toolset>`), so it replaces the bare prefix of the address. */
export function bareFormOf(rule: Rule, levelAddr: string): string {
	const grammar = grammarOf(rule);
	const address = addressOf(rule, levelAddr);
	if (grammar === "") return address;
	if (rule.match.kind === "word-prefix") {
		// The grammar begins with the prefix glyph, which the address already
		// ends in: replace it rather than append, so slot 0 renders glued to
		// the glyph (`+<toolset>`, no space).
		return `${address.slice(0, -rule.match.prefix.length)}${grammar}`;
	}
	return `${address} ${grammar}`;
}

/** The rule's full grammar form at its level: the bare form plus the declared
 * freeform-tail suffix (` [-- <message>]`) when the rule declares the field.
 * Every grammar render site composes through here, so a rendered form cannot
 * silently omit declared grammar. */
export function formOf(rule: Rule, levelAddr: string): string {
	const suffix =
		rule.freeform === undefined ? "" : ` [-- ${rule.freeform.label}]`;
	return `${bareFormOf(rule, levelAddr)}${suffix}`;
}

/** The reserved literals of the passed command tree: every declared `word`
 * plus every choice slot's options, at every level — the root and all nested
 * `sub`s, deduplicated. A `bare` rule contributes nothing — only literals the
 * router matches against are reserved, so a literal declared
 * before a fallback shadows data of the same name. Takes the command root —
 * a nested group would derive a partial vocabulary and under-refuse. The
 * router refuses a reserved word captured in a positional slot against this
 * full vocabulary; your write gate owns creation-time exclusion beyond it.
 *
 * Memoized per command root: the router calls this per routed line and the
 * completion walker once per registration, and both read the same immutable
 * spec — one walk serves both lifetimes. */
const reservedCache = new WeakMap<Command, ReadonlySet<string>>();

export function reservedLiterals(command: Command): ReadonlySet<string> {
	const cached = reservedCache.get(command);
	if (cached !== undefined) return cached;
	const literals = new Set<string>();
	const walk = (level: Group): void => {
		for (const rule of level.rules) {
			if (rule.match.kind === "words") literals.add(rule.match.word);
			for (const slot of rule.slots ?? []) {
				if (slot.kind === "choice") {
					for (const value of slot.options) literals.add(value);
				}
			}
			if (rule.sub) walk(rule.sub);
		}
	};
	walk(command);
	reservedCache.set(command, literals);
	return literals;
}
