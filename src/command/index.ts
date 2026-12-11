/**
 * The command router for `pi-input/command`: a declarative spec becomes
 * dispatch, help, usage, menus and error pointers. One grammar for every
 * command; no hand-written `--help` blocks.
 *
 * The router takes the string pi hands a `registerCommand` handler (the text
 * after the command name — pi strips `/name` and the following space before
 * calling) and returns a `Route`. Every level receives structured
 * `args`/`flags` only; the one raw-text field is a declared freeform tail's
 * `text`, amputated at the entry and never tokenized.
 *
 * The flag invariant: any token starting with `--` is a flag, never a
 * positional or payload — the one exception is declared, not silent: a
 * freeform tail's separating `--` is consumed as structure and its contents
 * are literal text. Value flags carry their value inline (`--code=abc`), so
 * no token after a flag can be mistaken for a positional or a rule word.
 * Flags are carried through recursion and resolve exactly once, against the
 * rule that runs — the deepest match.
 *
 * The implementation lives in nine internal modules, wired here:
 * `spec.ts` (the contract types and pure helpers over a rule), `derive.ts`
 * (spec-derived text: addresses, grammar forms, route paths, reserved
 * literals), `validate.ts` (declaration-time validation and the path-union
 * type derivation), `parse.ts` (the tokenizer, scan, and the entry split),
 * `matching.ts` (the claim and positional semantics dispatch and completion
 * share), `router.ts` (routing), `completions.ts` (the argument-completion
 * walker), `emit.ts` (completion value assembly), and `help.ts` (renderers
 * and the router's default sentences). The public API is exactly the
 * re-exports below.
 */

export { defineCommand, defineGroup } from "./validate.ts";
export { reservedLiterals } from "./derive.ts";
export type {
	Command,
	ErrorReason,
	Flags,
	Group,
	Handler,
	Match,
	Route,
	Rule,
	RuleFlags,
	RuleThen,
} from "./spec.ts";
export type { CommandPaths, Handlers } from "./validate.ts";
export { route } from "./router.ts";
export { argumentCompletions } from "./completions.ts";
export type {
	CompletionSlot,
	CompletionSupplier,
	CompletionSuppliers,
} from "./completions.ts";
export {
	describeCommand,
	helpText,
	menuLines,
	pointer,
	usageLine,
} from "./help.ts";
