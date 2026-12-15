/**
 * Spec-derived text: the typed address, grammar form and route path every
 * renderer and the router compose through, and the level's derived usage
 * line. All derive from the spec, so no rendered
 * string can diverge from what routing accepts.
 */

import {
	slotsOf,
	type ChoiceOption,
	type Group,
	type Rule,
	type Slot,
} from "./spec.ts";

/** The identity triple every default sentence names: the typed address the
 * message points at, the route path and grammar form the route carries.
 * Derived once per rejecting site, so the three cannot disagree. */
export interface Site {
	address: string;
	path: string;
	form: string;
}

/** The words that select a rule at its level: the declared `word`, the
 * prefix glyph, or the level's address alone — a bare rule is selected by
 * the line stopping at its level, a fallback by no word rule claiming, and
 * a choice by its token, which renders in the grammar, not the address.
 * Rule ids are internal identity (handler keys, route paths) and need not
 * be typeable, so user-facing text derives from the match, never from the
 * id. */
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

/** One option's grammar text inside the choice token: the fixed word bare,
 * the free placeholder bracketed, the glyph option's placeholder bracketed
 * and glued to its glyph, which leads the token (`+<toolset>`). */
function renderOption(option: ChoiceOption): string {
	if (option.kind === "fixed") return option.word;
	if (option.kind === "free") return `<${option.name}>`;
	return `${option.glyph}<${option.name}>`;
}

/** Renders one slot as its grammar token — declared requiredness only, no
 * positional heuristics: `<name>` / `[<name>]`, and a choice as one token
 * naming every option joined by a spaced pipe in declared order
 * (`<all | <group> | +<toolset>>`). */
function renderSlot(slot: Slot): string {
	if (slot.kind === "word") {
		return slot.optional === true ? `[<${slot.name}>]` : `<${slot.name}>`;
	}
	const options = slot.options.map(renderOption).join(" | ");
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
	for (const slot of slotsOf(rule)) {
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

/** The rule's own grammar, without the level's address: a words rule's
 * selector word, then the slot grammar. A word-prefix rule's grammar begins
 * with the glyph itself (`+<toolset>`), so it stands alone and the address's
 * copy of the glyph is not repeated. */
function selectorAndGrammarOf(rule: Rule): string {
	const head = rule.match.kind === "words" ? rule.match.word : "";
	return joinParts(head, grammarOf(rule));
}

/** Space-joins the non-empty parts, so an absent selector or tail leaves no
 * separator behind. */
export function joinParts(...parts: string[]): string {
	return parts.filter((part) => part !== "").join(" ");
}

/** The rule's bare grammar form at its level: the typed address plus
 * `selectorAndGrammarOf` — without the freeform-tail suffix; `formOf`
 * composes the declared tail onto it. */
function bareFormOf(rule: Rule, levelAddr: string): string {
	return joinParts(levelAddr, selectorAndGrammarOf(rule));
}

/** The declared freeform tail's grammar token: `[-- <label>]`, the spec
 * default `[-- <free text>]` when the label is omitted, `""` when the rule
 * declares no tail. Every render site that shows the tail composes through
 * here, so the label's default cannot diverge between them. */
function freeformTailOf(rule: Rule): string {
	if (rule.freeform === undefined) return "";
	return `[-- ${rule.freeform.label ?? "<free text>"}]`;
}

/** The rule's full grammar form at its level: the bare form plus the declared
 * freeform tail when the rule declares the field. Every grammar render site
 * composes through here, so a rendered form cannot silently omit declared
 * grammar. */
export function formOf(rule: Rule, levelAddr: string): string {
	return joinParts(bareFormOf(rule, levelAddr), freeformTailOf(rule));
}

/** One rule's contribution to its level's derived usage line — the rule's own
 * form with the level's address left off, which the line's composer supplies
 * once. A rule carrying a family contributes its selector plus the
 * `<subcommand>` placeholder instead: the children stay in the family's own
 * line, so no rule is counted twice. */
function lineEntryOf(rule: Rule): string {
	// Validation admits a family only on a words match.
	if (rule.match.kind === "words" && rule.sub !== undefined)
		return `${rule.match.word} <subcommand>`;
	return joinParts(selectorAndGrammarOf(rule), freeformTailOf(rule));
}

/** A level's derived usage line: every rule's entry, in declaration order,
 * joined by a spaced pipe. A rule whose contribution is empty — the bare home
 * rule declaring nothing, whose form is only the level's address —
 * contributes nothing and leaves no separator behind; flags
 * never enter the line. A level at which no rule contributes renders `""`,
 * which `joinParts` composes into the bare address.
 *
 * shortcut: the line restates every contributing rule unboundedly, so a
 * large level's registration description and error forms grow with it; add
 * a collapse knob when a consumer needs a shorter registration description.
 */
function levelLine(group: Group): string {
	const entries = group.rules.map(lineEntryOf).filter((entry) => entry !== "");
	return entries.join(" | ");
}

/** The level's grammar form: the typed address plus the level's derived
 * usage line. Every site that renders a level's collapsed line — the
 * registration description, the error's grammar form, the degraded help
 * floor — composes through here, so the sites cannot drift. */
export function levelFormOf(group: Group, levelAddr: string): string {
	return joinParts(levelAddr, levelLine(group));
}
