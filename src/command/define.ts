/**
 * The declaration boundary: `defineCommand` and `defineGroup` normalize the
 * authored spec (`normalize.ts`) and assert the structural invariants
 * routing and the path derivation rely on (`validate.ts`), throwing at
 * declaration time with a message naming the offending rule.
 */

import type { CommandInput, GroupInput } from "./spec.ts";
import {
	normalizeCommand,
	normalizeGroup,
	type Normalize,
} from "./normalize.ts";
import { assertSpec } from "./validate.ts";

/**
 * Declare a command spec. The authored spec is normalised at the boundary —
 * every bare `string` choice option becomes the fixed `ChoiceOption` it
 * names — so the value a handler holds always matches the type it holds,
 * with the leaf-rule path union available as `CommandPaths<typeof spec>`; a
 * missing or extra handler is a type error at every level. Also asserts, at
 * every level, the structural invariants routing and the path derivation
 * rely on.
 */
export function defineCommand<const I extends CommandInput>(
	spec: I,
): Normalize<I> {
	const normalized = normalizeCommand(spec);
	// The root command's `name` is the one key beyond the group set it may carry.
	assertSpec(normalized, normalized.name, "", ["name"]);
	return normalized as Normalize<I>;
}

/**
 * Declare a sub-group (`sub: defineGroup({ ... })`), normalised at the
 * boundary like `defineCommand`. The const type parameter preserves the
 * literal rule ids and match kinds the path derivation (`CommandPaths`,
 * `Handlers`) is computed from — a group declared as a plain const or
 * annotated `: Group` widens them to `string` and silently loses the
 * path-type guarantee. The group carries no `name`, so assertion violations
 * report under the generic `(group)` label until a carrying rule attaches it.
 */
export function defineGroup<const G extends GroupInput>(
	group: G,
): Normalize<G> {
	const normalized = normalizeGroup(group);
	assertSpec(normalized, "group");
	return normalized as Normalize<G>;
}
