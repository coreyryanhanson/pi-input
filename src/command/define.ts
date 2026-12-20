/**
 * The declaration boundary: `defineCommand` asserts the structural
 * invariants routing and the path derivation rely on (`validate.ts`),
 * throwing at declaration time with a message naming the offending rule.
 * The spec passes through as declared — the const type parameters preserve
 * the literal rule ids and match kinds the path derivation (`CommandPaths`,
 * `Handlers`) is computed from — and deep-frozen: the declared tree is
 * immutable from declaration on, an in-place edit throwing in module
 * (strict-mode) code.
 */

import type { Command, Group } from "./spec.ts";
import { assertSpec } from "./validate.ts";

/**
 * Declare a command spec, with the leaf-rule path union available as
 * `CommandPaths<typeof spec>`; a missing or extra handler is a type error at
 * every level. Also asserts, at every level, the structural invariants
 * routing and the path derivation rely on — one walk from the root, so a
 * violation reports under the command's name with the offending rule's
 * route path, whichever const a nested group was declared through.
 */
export function defineCommand<const I extends Command>(spec: I): I {
	assertSpec(spec);
	deepFreeze(spec);
	return spec;
}

/** Deep-freezes the declared spec tree — objects and arrays at every level.
 * Routing, help, completions and the reserved-literals cache all read the
 * spec as authored; freezing makes that shared reading an enforced invariant
 * instead of a lifecycle convention. */
function deepFreeze<T extends object>(value: T): void {
	Object.freeze(value);
	for (const child of Object.values(value) as unknown[]) {
		if (child !== null && typeof child === "object") deepFreeze(child);
	}
}

/**
 * Declare a sub-group (`sub: defineGroup({ ... })`). The const type
 * parameter preserves the literal rule ids and match kinds the path
 * derivation (`CommandPaths`, `Handlers`) is computed from — a group
 * declared as a plain const or annotated `: Group` widens them to `string`
 * and silently loses the path-type guarantee. Assertion is the attaching
 * `defineCommand`'s job: it walks the whole tree once, with the real
 * command name and route paths.
 */
export function defineGroup<const G extends Group>(group: G): G {
	return group;
}
