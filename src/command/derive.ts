/**
 * Spec-derived text: the typed address, grammar form and route path every
 * renderer and the router compose through, plus the reserved-literal
 * vocabulary. All derive from the spec, so no rendered string can diverge
 * from what routing accepts.
 */

import type { Command, Group, Rule } from "./spec.ts";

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

/** The rule's bare grammar form at its level: the typed address plus the
 * declared `args` grammar, without the freeform-tail suffix. `menuLines`
 * composes it with a trailing `--help`, which sits where the tail would go. A
 * word-prefix rule's `args` begins with the prefix glyph (`+<toolset>`), so it
 * replaces the bare prefix of the address. */
export function bareFormOf(rule: Rule, levelAddr: string): string {
	const args = rule.args === undefined ? "" : ` ${rule.args}`;
	if (rule.match.kind === "word-prefix") {
		return rule.args === undefined
			? addressOf(rule, levelAddr)
			: `${levelAddr}${args}`;
	}
	return `${addressOf(rule, levelAddr)}${args}`;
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
 * plus every `then` enum value, at every level — the root and all nested
 * `sub`s, deduplicated. `bare` and `fallback` rules contribute nothing — only
 * literals the router matches against are reserved, so a literal declared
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
			if (rule.then) {
				for (const value of rule.then.enum) literals.add(value);
			}
			if (rule.sub) walk(rule.sub);
		}
	};
	walk(command);
	reservedCache.set(command, literals);
	return literals;
}
