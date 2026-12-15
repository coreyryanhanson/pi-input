/**
 * The runtime normalisation that maps an authored spec (`CommandInput`,
 * `GroupInput`, `RuleInput` — bare `string` choice options included) onto
 * its reader shape, and the type-level walk (`Normalize`) that mirrors it:
 * every bare `string` choice option becomes the fixed `ChoiceOption` it
 * names, so the value a handler holds always matches the type it holds.
 */

import {
	normalizeOption,
	type Command,
	type CommandInput,
	type Group,
	type GroupInput,
	type Match,
	type MatchInput,
	type Rule,
	type RuleInput,
	type Slot,
	type SlotInput,
} from "./spec.ts";

// ---------------------------------------------------------------------------
// The type-level walk: authored shape mapped onto its reader shape
// ---------------------------------------------------------------------------

/** One authored option at the type level: a bare `string` is the fixed
 * `ChoiceOption` naming it; a declared option passes through. */
type NormalizeOption<O> = O extends string ? { kind: "fixed"; word: O } : O;

type NormalizeOptions<O> = {
	[K in keyof O]: NormalizeOption<O[K]>;
};

type NormalizeSlot<S> = S extends { kind: "choice" }
	? { [K in keyof S]: K extends "options" ? NormalizeOptions<S[K]> : S[K] }
	: S;

/** The authored match mapped onto its reader shape: a choice arm's options
 * normalize like a choice slot's — the whole options list mapped, so a
 * literal tuple keeps its shape and a widened array maps element-wise; the
 * mapped walk keeps every other field verbatim, so a future choice-arm
 * field costs no edit here. Every other arm passes through unchanged,
 * keeping the match kind literal for the path derivation. */
type NormalizeMatch<M> = M extends { kind: "choice" }
	? { [K in keyof M]: K extends "options" ? NormalizeOptions<M[K]> : M[K] }
	: M;

type NormalizeRule<R extends RuleInput> = {
	[K in keyof R]: K extends "slots"
		? readonly NormalizeSlot<NonNullable<R[K]>[number]>[]
		: K extends "sub"
			? NormalizeGroup<NonNullable<R[K]>>
			: K extends "match"
				? NormalizeMatch<R[K]>
				: R[K];
};

type NormalizeGroup<G extends GroupInput> = {
	[K in keyof G]: K extends "rules"
		? readonly NormalizeRule<NonNullable<G[K]>[number]>[]
		: G[K];
};

/** The normalized spec `defineCommand`/`defineGroup` return: the authored
 * shape with every bare `string` choice option mapped to the fixed
 * `ChoiceOption` it names, recursing through `rules` and `sub` — every `id`
 * and `match` passing through verbatim, so `CommandPaths` and `Handlers`
 * derive from it unchanged. The runtime walk below
 * mirrors it. */
export type Normalize<I extends GroupInput> = NormalizeGroup<I>;

// ---------------------------------------------------------------------------
// The runtime walk: authored shape mapped onto its reader shape
// ---------------------------------------------------------------------------

function normalizeSlot(slot: SlotInput): Slot {
	if (slot.kind !== "choice") return slot;
	return { ...slot, options: slot.options.map(normalizeOption) };
}

/** Maps one authored match onto its reader shape: a choice arm's options
 * normalize like a choice slot's, the rest of the match spread verbatim;
 * every other arm passes through. */
function normalizeMatch(match: MatchInput): Match {
	return match.kind === "choice"
		? { ...match, options: match.options.map(normalizeOption) }
		: match;
}

function normalizeRule(rule: RuleInput): Rule {
	const { slots, sub, match, ...rest } = rule;
	const out: Rule = { ...rest, match: normalizeMatch(match) };
	if (slots !== undefined) out.slots = slots.map(normalizeSlot);
	if (sub !== undefined) out.sub = normalizeGroup(sub);
	return out;
}

/** The walk copies verbatim — dead declared fields survive into the reader
 * shape, where `validate.ts` refuses them with the rule's route-path
 * context. */
export function normalizeGroup(group: GroupInput): Group {
	return { ...group, rules: group.rules.map(normalizeRule) };
}

export function normalizeCommand(command: CommandInput): Command {
	return { ...normalizeGroup(command), name: command.name };
}
