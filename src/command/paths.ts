/**
 * The path-union type derivations: the leaf-rule paths (`CommandPaths`) and
 * the every-rule paths (`CommandNodePaths`) of a command spec, computed from
 * rule ids at the type level. The runtime join the type-level ones mirror
 * lives here too.
 */

import type { Command } from "./spec.ts";

/** Joins a parent prefix with a rule id (`""` + `home` → `home`,
 * `"cookies"` + `import` → `cookies/import`). */
type JoinPath<Prefix extends string, Id extends string> = Prefix extends ""
	? Id
	: `${Prefix}/${Id}`;

/** The path a rule contributes: a rule carrying a `sub` contributes its
 * nested paths (and, when `IncludeFamily` is true, its own family path); a
 * leaf contributes its own path. The recursion descends only into a sub
 * whose `rules` are a tuple — a concrete spec's declaration — and not into
 * the abstract `Group`'s plain `Rule[]`, whose self-referential walk would
 * never terminate (the generic-`C` instantiation resolves the path union
 * against the constraint). A group declared as a plain const or annotated
 * `: Group` widens its rules to an array and loses the nested-path guarantee,
 * as it already does for its literal ids. */
type RulePath<
	R extends { id: string },
	Prefix extends string,
	IncludeFamily extends boolean,
> = R extends {
	sub: {
		rules: readonly [{ id: string }, ...{ id: string }[]] | readonly [];
	};
}
	? | (IncludeFamily extends true ? JoinPath<Prefix, R["id"]> : never)
		| RulePaths<R["sub"]["rules"], JoinPath<Prefix, R["id"]>, IncludeFamily>
	: JoinPath<Prefix, R["id"]>;

type RulePaths<
	Rules extends readonly { id: string }[],
	Prefix extends string,
	IncludeFamily extends boolean,
> = {
	[K in keyof Rules]: RulePath<Rules[K], Prefix, IncludeFamily>;
}[number];

/** The union of leaf-rule paths of a command spec, derived from rule ids
 * (`"on"` at the top level, `"cookies/import"` inside a sub). */
export type CommandPaths<C extends Command> = RulePaths<C["rules"], "", false>;

/** The union of every rule path of a command spec — leaf and family
 * (`"cookies"` beside `"cookies/import"`) — the paths a renderer resolves.
 * Route notice arms widen this with `""`, the command root. */
export type CommandNodePaths<C extends Command> = RulePaths<
	C["rules"],
	"",
	true
>;

/** The runtime join `JoinPath` mirrors: the route path a rule id contributes
 * under a parent prefix. Two spellings kept in sync by hand — a change to
 * one is a change to the other. */
export function joinRoute(prefix: string, id: string): string {
	return prefix === "" ? id : `${prefix}/${id}`;
}
