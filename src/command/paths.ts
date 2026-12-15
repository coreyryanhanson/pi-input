/**
 * The path-union type derivation: the leaf-rule paths of a command spec,
 * computed from rule ids at the type level, and the handler record bound by
 * path so the dispatch site's lookup stays total under
 * `noUncheckedIndexedAccess`. The runtime join the type-level one mirrors
 * lives here too; the remaining runtime lives in `derive.ts`, `validate.ts`
 * and `define.ts`.
 */

import type { Command, Group, Handler } from "./spec.ts";

/** Joins a parent prefix with a rule id (`""` + `home` → `home`,
 * `"cookies"` + `import` → `cookies/import`). */
type JoinPath<Prefix extends string, Id extends string> = Prefix extends ""
	? Id
	: `${Prefix}/${Id}`;

/** The path a rule contributes to the handler record: leaf rules only — a
 * rule carrying a `sub` contributes its nested paths and never its own id. */
type RulePath<R extends { id: string }, Prefix extends string> = R extends {
	sub: Group;
}
	? SubPaths<R["sub"]["rules"], JoinPath<Prefix, R["id"]>>
	: JoinPath<Prefix, R["id"]>;

type SubPaths<
	Rules extends readonly { id: string }[],
	Prefix extends string,
> = {
	[K in keyof Rules]: RulePath<Rules[K], Prefix>;
}[number];

/** The union of leaf-rule paths of a command spec, derived from rule ids
 * (`"on"` at the top level, `"cookies/import"` inside a sub). */
export type CommandPaths<C extends Command> = SubPaths<C["rules"], "">;

/** The runtime join `JoinPath` mirrors: the route path a rule id contributes
 * under a parent prefix. One home for both spellings, so the runtime and the
 * type-level join cannot diverge. */
export function joinRoute(prefix: string, id: string): string {
	return prefix === "" ? id : `${prefix}/${id}`;
}

/** Handlers bound by path, so the dispatch site's `handlers[route.path]` stays
 * a total lookup with no `undefined` branch under `noUncheckedIndexedAccess`. */
export type Handlers<C extends Command, Ctx> = Record<
	CommandPaths<C>,
	Handler<Ctx, CommandPaths<C>>
>;
