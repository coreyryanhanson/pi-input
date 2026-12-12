/**
 * Declaration-time validation: the path-union type derivation
 * (`CommandPaths`, `Handlers`) and the structural assertions
 * (`defineCommand`, `defineGroup`) a spec must pass — a violation throws at
 * declaration time with a message naming the offending rule, since a spec
 * the router cannot honor would otherwise surface as a dead rule, an
 * unreachable handler, a crash in the help path, or a field silently
 * ignored at run time.
 */

import { joinRoute } from "./derive.ts";
import {
	selectorOf,
	type Command,
	type Group,
	type Handler,
	type Rule,
} from "./spec.ts";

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

/** Handlers bound by path, so the dispatch site's `handlers[route.path]` stays
 * a total lookup with no `undefined` branch under `noUncheckedIndexedAccess`. */
export type Handlers<C extends Command, Ctx> = Record<
	CommandPaths<C>,
	Handler<Ctx, CommandPaths<C>>
>;

/**
 * Declare a command spec. Returns the spec unchanged, with the leaf-rule path
 * union available as `CommandPaths<typeof spec>`; a missing or extra handler
 * is a type error at every level. Also asserts, at every level, the structural
 * invariants routing and the path derivation rely on.
 */
export function defineCommand<const C extends Command>(spec: C): C {
	// assertSpec's messages carry the name as their `(name)` prefix, so the
	// name is checked first — an invalid one would make every prefix lie.
	if (spec.name === "" || /[\s/]/.test(spec.name)) {
		throw new Error(
			`pi-input/command: command name "${spec.name}" must be non-empty and free of "/" and whitespace — the name prefixes every rendered pointer and usage line, and a slash or space breaks them`,
		);
	}
	assertSpec(spec, spec.name);
	return spec;
}

/**
 * Declare a sub-group (`sub: defineGroup({ ... })`). The const type parameter
 * preserves the literal rule ids and match kinds the path derivation
 * (`CommandPaths`, `Handlers`) is computed from — a group declared as a plain
 * const or annotated `: Group` widens them to `string` and silently loses the
 * path-type guarantee. The group carries no `name`, so assertion violations
 * report under the generic `(group)` label until a carrying rule attaches it.
 */
export function defineGroup<const G extends Group>(group: G): G {
	assertSpec(group, "group");
	return group;
}

/** The three rule roles validation distinguishes; every role-specific
 * decision (which keys the role reads, how a dead-field error explains
 * itself) derives from this one classification. */
type RuleRole = "sub" | "bare" | "leaf";

function roleOf(rule: Rule): RuleRole {
	if (rule.sub !== undefined) return "sub";
	if (rule.match.kind === "bare") return "bare";
	return "leaf";
}

/** The fields each rule role's routing and rendering actually read; any
 * other declared field would be silently ignored at run time. The type
 * system cannot see the role (and a misspelled field name escapes it
 * entirely), so the declared keys are checked at run time. */
const RULE_KEYS = {
	sub: new Set<keyof Rule>(["id", "match", "summary", "sub"]),
	bare: new Set<keyof Rule>([
		"id",
		"match",
		"summary",
		"details",
		"flags",
		"freeform",
	]),
	leaf: new Set<keyof Rule>([
		"id",
		"match",
		"slots",
		"summary",
		"details",
		"flags",
		"freeform",
	]),
} satisfies Record<RuleRole, ReadonlySet<keyof Rule>>;

function assertSpec(group: Group, rootName: string, path = ""): void {
	const ids = new Set<string>();
	const selectors = new Map<string, string>();
	const prefixes: { prefix: string; id: string }[] = [];
	let fallbackId: string | undefined;
	let bareId: string | undefined;
	// Violation messages name the rule's route path, so a nested failure points
	// at the family the broken rule lives in.
	const at = (id: string): string => joinRoute(path, id);
	const fail = (message: string): never => {
		throw new Error(`pi-input/command (${rootName}): ${message}`);
	};
	for (const rule of group.rules) {
		if (ids.has(rule.id)) {
			fail(
				`rule id "${at(rule.id)}" is duplicated — two rules with one id collapse onto a single handler`,
			);
		}
		ids.add(rule.id);
		if (rule.match.kind === "words") {
			const existing = selectors.get(rule.match.word);
			if (existing !== undefined) {
				fail(
					`rule "${at(rule.id)}" declares the selector word "${rule.match.word}", which rule "${at(existing)}" already declares — routing stops at the first match, so this rule's handler would be unreachable`,
				);
			}
			selectors.set(rule.match.word, rule.id);
		}
		if (rule.match.kind === "word-prefix") {
			prefixes.push({ prefix: rule.match.prefix, id: rule.id });
		}
		const selector = selectorOf(rule);
		if (selector === "") {
			fail(
				`rule "${at(rule.id)}" declares an empty selector, which would match every input`,
			);
		}
		if (selector !== undefined && selector.startsWith("--")) {
			fail(
				`rule "${at(rule.id)}" declares a "--"-prefixed selector — every "--"-prefixed token is classified as a flag or a help request before selectors match, so the rule could never match`,
			);
		}
		if (rule.id === "" || /[\s/]/.test(rule.id)) {
			// The id is invalid, so a path-qualified name would point at a route
			// that cannot exist; the bare id is the truthful pointer.
			fail(
				`rule id "${rule.id}" must be non-empty and free of "/" and whitespace — route paths, help paths and handler keys are derived from ids, and a slash or space breaks help-path resolution`,
			);
		}
		if (rule.sub && rule.match.kind !== "words") {
			fail(
				`rule "${at(rule.id)}" declares sub on a ${rule.match.kind} match — only a words match recurses into subcommands, so the nested handlers would be unreachable`,
			);
		}
		if (rule.match.kind === "fallback") {
			if (fallbackId !== undefined) {
				fail(
					`rule "${at(rule.id)}" is a second fallback — the first fallback ("${at(fallbackId)}") owns all remaining input at this level`,
				);
			}
			fallbackId = rule.id;
		} else if (rule.match.kind !== "bare" && fallbackId !== undefined) {
			fail(
				`rule "${at(rule.id)}" is declared after the fallback "${at(fallbackId)}" and can never match — a fallback owns all remaining input at its level`,
			);
		}
		if (rule.match.kind === "bare") {
			if (bareId !== undefined) {
				fail(
					`rule "${at(rule.id)}" is a second bare rule — the first bare rule ("${at(bareId)}") owns flag-free empty input at this level`,
				);
			}
			bareId = rule.id;
		}
		const slots = rule.slots ?? [];
		// Word slots carry names: the name is user-visible (it renders as the
		// grammar token), the completion slot's identity, and the supplier's
		// slot key, so a bad one fails here rather than rendering garbage.
		const names = new Set<string>();
		for (const slot of slots) {
			if (slot.kind !== "word") continue;
			if (slot.name === "" || /[\s<>[\]|]/.test(slot.name)) {
				fail(
					`rule "${at(rule.id)}" declares the word slot name "${slot.name}" — a name is rendered as a grammar token ("<name>") and read as the slot's identity, so it must be non-empty and free of whitespace and <, >, [, ], |`,
				);
			}
			if (slot.name.startsWith("--")) {
				fail(
					`rule "${at(rule.id)}" declares the word slot name "${slot.name}", which no payload word can fill — every "--"-prefixed token is classified as a flag before positional matching, so the slot could never bind; rename the slot`,
				);
			}
			if (names.has(slot.name)) {
				fail(
					`rule "${at(rule.id)}" declares the word slot name "${slot.name}" twice — a repeated name renders "<a> <a>" and makes the completion slot's identity ambiguous; name each slot once`,
				);
			}
			names.add(slot.name);
		}
		// Required slots are a prefix: binding is positional, so a required
		// slot behind an optional one could only be filled when the optional
		// one before it is — and then the first word fills the optional slot
		// instead.
		let optionalSeen = false;
		for (const slot of slots) {
			if (slot.optional === true) {
				optionalSeen = true;
				continue;
			}
			if (optionalSeen) {
				fail(
					`rule "${at(rule.id)}" declares a required slot behind an optional one — slots bind positionally, so the required slot could only fill when the optional one before it is filled, and then the first word fills the optional slot instead; make it optional too`,
				);
			}
		}
		// A nested optional (`requires`) renders inside the preceding optional's
		// brackets, one level deeper than the slot before it: the chain must be
		// coherent, or the fold would misstate which slots the preceding one
		// gates. Binding is positional, so a slot fills only after every earlier
		// slot — `requires` states render depth, never binding.
		let prevNestable = false;
		let prevDepth = 0;
		let prevNested = false;
		for (const slot of slots) {
			const requires = slot.kind === "word" ? slot.requires : undefined;
			if (requires !== undefined) {
				if (slot.optional !== true) {
					fail(
						`rule "${at(rule.id)}" declares requires on a required slot — a required slot binds whenever its predecessors bind, so there is nothing to nest; drop requires or make the slot optional`,
					);
				}
				if (!prevNestable) {
					fail(
						`rule "${at(rule.id)}" declares requires on a slot whose predecessor is not an optional — a nested optional renders inside the preceding optional's brackets, so the slot before it must be an optional one`,
					);
				}
				if (requires !== prevDepth + 1) {
					fail(
						`rule "${at(rule.id)}" declares requires: ${requires} after a slot nested ${prevDepth === 0 ? "not at all" : `at depth ${prevDepth}`} — nested optionals render one bracket level deeper than the slot before them, so the chain must increase by one; nest at ${prevDepth + 1}`,
					);
				}
			} else if (prevNested && slot.kind === "word") {
				fail(
					`rule "${at(rule.id)}" declares the word slot "${slot.name}" after a nested optional without requires — the nested chain must run to the end of the slot list: a word slot after a nested one can only fill when the nested slot before it fills, so it renders inside the chain; declare requires: ${prevDepth + 1} on it`,
				);
			}
			prevNestable = slot.optional === true;
			prevNested = requires !== undefined;
			prevDepth = requires ?? 0;
		}
		// The closed verb slot: one per rule, last, and its options typeable.
		let choiceIndex: number | undefined;
		for (const [index, slot] of slots.entries()) {
			if (slot.kind !== "choice") continue;
			if (choiceIndex !== undefined) {
				fail(
					`rule "${at(rule.id)}" declares a second choice slot — a rule binds at most one closed verb set, so the second's words would have nowhere to sit`,
				);
			}
			choiceIndex = index;
			if (slot.options.length === 0) {
				fail(
					`rule "${at(rule.id)}" declares a choice slot with an empty option list — no payload word could ever fill it`,
				);
			}
			for (const value of slot.options) {
				if (value === "") {
					fail(
						`rule "${at(rule.id)}" declares an empty choice option — no payload word can equal it, and it renders as a blank in the grammar`,
					);
				}
				if (value.startsWith("--")) {
					fail(
						`rule "${at(rule.id)}" declares the choice option "${value}", which no payload word can equal — every "--"-prefixed token is classified as a flag before positional matching, so the option is unreachable`,
					);
				}
				if (/[\s<>[\]|]/.test(value)) {
					fail(
						`rule "${at(rule.id)}" declares the choice option "${value}" — an option is rendered inside the grammar token ("<a | b>") and matched as one whole payload word, so it must be free of whitespace and <, >, [, ], |`,
					);
				}
			}
		}
		if (choiceIndex !== undefined && choiceIndex !== slots.length - 1) {
			fail(
				`rule "${at(rule.id)}" declares a choice slot that is not last — a positional slot cannot be skipped, so an optional choice anywhere but last would leave a following word indistinguishable from the verb; put the choice last`,
			);
		}
		if (rule.match.kind === "fallback" && slots[0]?.kind === "choice") {
			fail(
				`rule "${at(rule.id)}" is a fallback whose first slot is a choice — the level's first token is claim territory (a sibling prefix or selector takes it first) and the completer offers that position through the supplier map alone, which a choice slot never fills, so the options would be invisible in the popup at best; declare the verbs as words rules instead`,
			);
		}
		if (rule.match.kind === "word-prefix") {
			// The glyph demands a first word: its absence is already the
			// empty-subject refusal, and slot 0's value is the glyph token's
			// stripped word — the completer offers slot 0 only through the
			// supplier map while the subject is typed, which a choice never
			// fills, so a choice there would never be offered.
			const head = slots[0];
			if (head === undefined) {
				fail(
					`rule "${at(rule.id)}" is a word-prefix rule with no slots — the glyph demands a first word, whose name also renders the head of the usage line; declare the stripped word as slot 0`,
				);
			} else if (head.kind !== "word") {
				fail(
					`rule "${at(rule.id)}" is a word-prefix rule whose first slot is a choice — slot 0's value is the glyph token's stripped word, and the completer offers slot 0 only through the supplier map while the subject is typed, which a choice slot never fills, so the options would never be offered; declare a word slot first`,
				);
			} else if (head.optional === true) {
				fail(
					`rule "${at(rule.id)}" is a word-prefix rule with an optional first slot — the glyph demands the word, and its absence is already the empty-subject refusal; declare slot 0 required`,
				);
			}
		}
		// Runtime keys include typo'd fields that are not `keyof Rule`; the
		// cast only feeds the typed set — membership in the role's set decides.
		const deadKeys = Object.keys(rule).filter(
			(key) => !RULE_KEYS[roleOf(rule)].has(key as keyof Rule),
		);
		if (deadKeys.length > 0) {
			const dead = deadKeys.map((key) => `"${key}"`).join(", ");
			const role = roleOf(rule);
			if (role === "sub") {
				fail(
					`rule "${at(rule.id)}" carries sub, so its nested rules run and it never does — declaring ${dead} would be silently ignored; declare them on the leaf rules`,
				);
			}
			if (role === "bare") {
				fail(
					`rule "${at(rule.id)}" is a bare rule and runs only on empty input, so declaring ${dead} would never apply — drop them or use a words or fallback rule`,
				);
			}
			fail(
				`rule "${at(rule.id)}" declares ${dead}, which its ${rule.match.kind} rule never reads — the field would be silently ignored at run time`,
			);
		}
		if (rule.flags !== undefined) {
			if (rule.flags.known?.includes("help")) {
				fail(
					`rule "${at(rule.id)}" declares the bool flag "help" — a bare "--help" token is classified as a help request before flags resolve, so the flag is unreachable; declare it under values, whose "--help=value" form is not the help token`,
				);
			}
			for (const name of [
				...(rule.flags.known ?? []),
				...(rule.flags.values ?? []),
			]) {
				if (name === "") {
					fail(
						`rule "${at(rule.id)}" declares an empty flag name — a flag token's name is everything after "--", so a token like "--=value" would resolve against this name instead of refusing as an unknown flag; name the flag`,
					);
				}
			}
		}
		if (rule.freeform !== undefined) {
			if (rule.freeform.label === "") {
				fail(
					`rule "${at(rule.id)}" declares freeform with an empty label — the label is the rendered grammar token, so an empty one is indistinguishable from an undeclared field`,
				);
			}
			if (rule.match.kind === "fallback") {
				// A fallback never claims empty input (the claim arm requires a
				// word), so the rendered form must carry the head word it demands.
				if (slots.length < 1) {
					fail(
						`rule "${at(rule.id)}" declares freeform without slots — a fallback never claims empty input, so the rendered form would describe a line no input routes to; declare at least one slot`,
					);
				}
			}
		}
		if (rule.sub) assertSpec(rule.sub, rootName, at(rule.id));
	}
	// A selector word that starts with a sibling prefix is contested: routing
	// hands every token beginning with the prefix to the prefix rule, and the
	// completer offers the prefix rule's slot before the selector can be typed,
	// so the selector ends up unreachable in the router or unoffered in the
	// popup no matter which rule is declared first.
	for (const { prefix, id } of prefixes) {
		for (const [word, selectorId] of selectors) {
			if (!word.startsWith(prefix)) continue;
			fail(
				`rule "${at(selectorId)}" declares the selector word "${word}", which starts with the prefix "${prefix}" of rule "${at(id)}" — the completer offers the prefix rule's slot before the selector can be typed, and a prefix rule declared first also takes the selector's token in the router, so the selector is unaddressable; rename one of them`,
			);
		}
	}
	// Sibling prefixes that overlap (one starts with the other, or they are
	// equal) are contested: routing stops at the first match in declaration
	// order, so the tokens both prefixes share all go to the rule declared
	// first, and the other rule never claims them.
	for (const { prefix, id } of prefixes) {
		for (const { prefix: sibling, id: siblingId } of prefixes) {
			if (id === siblingId || !sibling.startsWith(prefix)) continue;
			fail(
				`rule "${at(id)}" declares the prefix "${prefix}" and rule "${at(siblingId)}" declares the prefix "${sibling}", which starts with it — routing stops at the first match in declaration order, so the tokens both prefixes share all go to the rule declared first and the other rule never claims them; rename one of them`,
			);
		}
	}
}
