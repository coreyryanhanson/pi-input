/**
 * Declaration-time structural assertions: the invariants routing, the
 * completer and the path derivation rely on, checked level by level when a
 * spec is declared (`defineCommand` in `define.ts`). A
 * violation throws with a message naming the offending rule, since a spec
 * the router cannot honor would otherwise surface as a dead rule, an
 * unreachable handler, or a crash in the help path. Which fields a rule's
 * role may declare is the `Rule` union's own contract (`spec.ts`), enforced
 * at the authoring site's compile time and checked here for cast-built
 * specs.
 *
 * `assertSpec` walks each level once, running one family per invariant
 * concern in a fixed order; the order decides which violation a
 * multiply-invalid rule reports.
 *
 * This module is the invariant's sole owner: the derived renderers and the
 * completer (`derive.ts`, `help.ts`, `completions.ts`) read a `Command` and
 * assume these invariants instead of restating fallback behavior for specs
 * that cannot exist — `defineCommand` is the only public
 * constructors a `Command` can come from.
 */

import { joinRoute } from "./paths.ts";
import {
	flagsOf,
	requiredPrefix,
	selectorOf,
	slotsOf,
	type BareRule,
	type ChoiceOption,
	type ChoiceSlot,
	type Command,
	type Flag,
	type FlagEntry,
	type Group,
	type LeafRule,
	type Match,
	type Rule,
	type Slot,
	type SubRule,
} from "./spec.ts";

/** A per-kind field table whose keys are checked against each arm's declared
 * fields at compile time: adding a spec field without updating its table
 * fails here. */
type KindFields<T extends { kind: string }> = {
	[K in T["kind"]]: Record<keyof Extract<T, { kind: K }>, true>;
};

/** The fields each slot kind reads; any other declared field would be
 * silently ignored at run time. The type system cannot see a misspelled
 * field name, so the declared keys are checked at run time. */
const SLOT_KEYS: KindFields<Slot> = {
	word: { kind: true, name: true, optional: true },
	choice: { kind: true, options: true, optional: true },
};

/** The fields each choice option kind reads. */
const OPTION_KEYS: KindFields<ChoiceOption> = {
	fixed: { kind: true, word: true },
	free: { kind: true, name: true },
	glyph: { kind: true, glyph: true, name: true },
};

/** The fields each flag kind reads. */
const FLAG_KEYS: KindFields<Flag> = {
	bool: { kind: true, name: true, description: true },
	value: { kind: true, name: true, description: true },
};

/** The fields an exclusive set entry reads. */
const SET_KEYS: Record<keyof Extract<FlagEntry, { kind: "set" }>, true> = {
	kind: true,
	label: true,
	flags: true,
};

/** The fields a freeform declaration reads. */
const FREE_KEYS: Record<keyof NonNullable<BareRule["freeform"]>, true> = {
	label: true,
};

type RuleRole = "sub" | "bare" | "leaf";

/** The fields each rule role reads, keyed by field so a new field on any rule
 * arm cannot be omitted from the role tables at compile time. */
const RULE_FIELDS: Record<
	keyof SubRule | keyof BareRule | keyof LeafRule,
	readonly RuleRole[]
> = {
	id: ["sub", "bare", "leaf"],
	match: ["sub", "bare", "leaf"],
	summary: ["sub", "bare", "leaf"],
	sub: ["sub"],
	slots: ["leaf"],
	bareHelp: ["leaf"],
	details: ["bare", "leaf"],
	flags: ["bare", "leaf"],
	freeform: ["bare", "leaf"],
};

function roleFields(role: RuleRole): Record<string, true> {
	const fields: Record<string, true> = {};
	for (const [key, roles] of Object.entries(RULE_FIELDS)) {
		if (roles.includes(role)) fields[key] = true;
	}
	return fields;
}

const RULE_FIELDS_BY_ROLE: Record<RuleRole, Record<string, true>> = {
	sub: roleFields("sub"),
	bare: roleFields("bare"),
	leaf: roleFields("leaf"),
};

/** The rule's role and the fields it reads. `checkSubRule` refuses `sub` on
 * a non-words match before this check runs, so the role discriminant is
 * settled. */
function ruleKeysOf(rule: Rule): {
	role: RuleRole;
	keys: Readonly<Record<string, true>>;
} {
	if (rule.sub !== undefined)
		return { role: "sub", keys: RULE_FIELDS_BY_ROLE.sub };
	if (rule.match.kind === "bare")
		return { role: "bare", keys: RULE_FIELDS_BY_ROLE.bare };
	return { role: "leaf", keys: RULE_FIELDS_BY_ROLE.leaf };
}

/** The fields each match kind reads. */
const MATCH_KEYS: KindFields<Match> = {
	words: { kind: true, word: true },
	"word-prefix": { kind: true, prefix: true },
	choice: { kind: true, options: true },
	fallback: { kind: true },
	bare: { kind: true },
};

/** The fields a group declaration reads; the root command's `name` is the
 * one key beyond the set a group may carry. */
const GROUP_KEYS: Record<keyof Group, true> = { rules: true, notes: true };

/** The dead keys as the quoted, comma-joined list a dead-key refusal names. */
function quotedList(keys: readonly string[]): string {
	return keys.map((key) => `"${key}"`).join(", ");
}

/** Resolves the field table for a discriminant, refusing an unknown kind
 * before any table lookup can miss. */
function kindKeys<K extends string>(
	scan: RuleScan,
	table: Partial<Record<K, Readonly<Record<string, true>>>>,
	kind: K,
	what: string,
): Readonly<Record<string, true>> {
	const keys = table[kind];
	if (keys === undefined) {
		scan.refuse(
			`declares an unknown ${what} kind "${String(kind)}" — declare one of ${Object.keys(table).join(", ")}`,
		);
	}
	return keys;
}

/** Whether a cast-built value is a non-array object. */
function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The shape a descriptor must expose for its declared keys to be checked:
 * either a discriminant-carrying object or a freeform declaration. */
type DeadKeyValue = { readonly kind?: string; readonly label?: string };

/** Refuses fields the resolved descriptor kind does not read. */
function refuseDeadKeys(
	scan: RuleScan,
	value: DeadKeyValue,
	keys: Readonly<Record<string, true>>,
	what: string,
	reader: string,
): void {
	const deadKeys = Object.keys(value).filter(
		(key) => !Object.hasOwn(keys, key),
	);
	if (deadKeys.length > 0) {
		scan.refuse(
			`declares the ${what} field ${quotedList(deadKeys)}, which no ${reader} field reads — the field would be silently ignored at run time; drop them`,
		);
	}
}

/** Whether two prefix-shaped strings overlap: one begins with the other. */
const related = (a: string, b: string): boolean =>
	a.startsWith(b) || b.startsWith(a);

/** The kind of first-token own claim a rule makes. A selector and a fixed
 * choice word claim by equality; a prefix and a glyph choice claim by
 * prefix. */
type ClaimKind = "selector" | "prefix" | "fixed" | "glyph";

/** One first-token own claim collected at a level. */
type OwnClaim = { id: string; kind: ClaimKind; text: string };

const claimIsPrefix = (kind: ClaimKind): boolean =>
	kind === "prefix" || kind === "glyph";

/** Whether two own claims overlap at the contested first token. */
function claimsOverlap(a: OwnClaim, b: OwnClaim): boolean {
	const aPrefix = claimIsPrefix(a.kind);
	const bPrefix = claimIsPrefix(b.kind);
	if (aPrefix && bPrefix) return related(a.text, b.text);
	if (aPrefix) return b.text.startsWith(a.text);
	if (bPrefix) return a.text.startsWith(b.text);
	return a.text === b.text;
}

/** What one level collects across its rules: the own claims the
 * sibling-claim check reads after the rule loop, and the single-absorber
 * bookkeeping the loop maintains as rules are scanned. */
type LevelScan = {
	ids: Set<string>;
	claims: OwnClaim[];
	absorberId?: string;
	absorberKind?: "fallback" | "choice";
	bareId?: string;
};

/** What one rule's families read: the rule, its slots, the choice slots
 * discovered by `checkChoiceSlots`, and the pointer/failure helpers shared
 * by every message. */
type RuleScan = {
	rule: Rule;
	slots: readonly Slot[];
	choiceSlots: ChoiceScan[];
	at: (id: string) => string;
	fail: (message: string) => never;
	/** Fails with the scan's rule named: the `rule "<path>"` lead-in every
	 * rule-level message carries, spelled once. Each message states the
	 * problem, why it breaks the spec's promise, and what to do about it —
	 * a remedy clause or, where the fix is a shape requirement, the
	 * requirement itself. */
	refuse: (message: string) => never;
};

/** One collected choice slot with the binding index it materializes at. */
type ChoiceScan = { index: number; slot: ChoiceSlot };

/** The characters that break rendered grammar tokens and whitespace-split
 * matching, wherever a rendered name or option text is checked. */
const GRAMMAR_UNSAFE = /[\s<>[\]|]/;

/** Asserts the structural invariants of a whole command spec, walking each
 * level once from the root — the single call site, so every violation reports
 * under the command's name with the offending rule's route path. */
export function assertSpec(command: Command): void {
	const commandName = isObject(command) ? String(command.name) : "";
	const fail = (message: string): never => {
		throw new Error(`pi-input/command (${commandName}): ${message}`);
	};
	if (!isObject(command)) {
		fail(`the command spec must be an object with a name and a rules array`);
	}
	// The name prefixes every message and every rendered pointer and usage
	// line, so it is checked first — an invalid one would make every prefix
	// lie.
	if (typeof command.name !== "string") {
		fail(
			`the command name must be a string — the name prefixes every rendered pointer and usage line`,
		);
	}
	if (command.name === "" || /[\s/]/.test(command.name)) {
		fail(
			`the command name "${command.name}" must be non-empty and free of "/" and whitespace — the name prefixes every rendered pointer and usage line, and a slash or space breaks them`,
		);
	}
	walkGroup(command, "", fail);
}

/** Walks one level of the spec; `path` is the level's route path (`""` only
 * at the root call) and `fail` throws under the root command's name. */
function walkGroup(
	group: Group,
	path: string,
	fail: (message: string) => never,
): void {
	if (!isObject(group)) {
		fail(
			`the group${path === "" ? "" : ` at "${path}"`} must be an object — every level declares a rules array`,
		);
	}
	const level: LevelScan = {
		ids: new Set(),
		claims: [],
	};
	// Violation messages name the rule's route path, so a nested failure points
	// at the family the broken rule lives in.
	const at = (id: string): string => joinRoute(path, id);
	// The root command's `name` is the one key beyond GROUP_KEYS a group may
	// carry, and only at the root — the empty path is the root call, nested
	// families always carry their route path.
	const deadGroupKeys = Object.keys(group).filter(
		(key) =>
			!Object.hasOwn(GROUP_KEYS, key) && !(path === "" && key === "name"),
	);
	if (deadGroupKeys.length > 0) {
		fail(
			`the group${path === "" ? "" : ` at "${path}"`} declares ${quotedList(deadGroupKeys)}, which no group field reads — the field would be silently ignored at run time; drop them`,
		);
	}
	if (!Array.isArray(group.rules)) {
		fail(
			`the group${path === "" ? "" : ` at "${path}"`} does not declare a rules array — every level declares its rules as a list; declare rules: []`,
		);
	}
	if (group.notes !== undefined && !isStringList(group.notes)) {
		fail(
			`the group${path === "" ? "" : ` at "${path}"`} declares notes that are not a list of strings — every note renders as a line beneath the help blocks; declare notes: ["…"]`,
		);
	}
	for (const rawRule of group.rules as readonly unknown[]) {
		if (!isObject(rawRule)) {
			fail(
				`the group${path === "" ? "" : ` at "${path}"`} declares a rule that is not an object — every rule declares id, match and summary`,
			);
		}
		// SAFETY: the object guard above rejects non-objects; the checks below
		// enforce the declared Rule arm contract on cast-built values.
		const rule = rawRule as unknown as Rule;
		if (typeof rule.id !== "string") {
			fail(
				`rule id must be a string — route paths, help paths and handler keys are derived from ids`,
			);
		}
		if (!isObject(rule.match)) {
			fail(
				`rule "${at(rule.id)}" declares no match object — every rule declares a match`,
			);
		}
		if (rule.slots !== undefined && !Array.isArray(rule.slots)) {
			fail(
				`rule "${at(rule.id)}" declares slots that are not a list — every rule's slots is a list; declare slots: []`,
			);
		}
		if (rule.sub !== undefined && !isObject(rule.sub)) {
			fail(
				`rule "${at(rule.id)}" declares sub that is not a group object — every family declares sub: defineGroup({ rules: [...] })`,
			);
		}
		if (rule.match.kind === "choice") {
			if (!Array.isArray(rule.match.options)) {
				fail(
					`rule "${at(rule.id)}" declares a choice match without an options array — declare options: [...]`,
				);
			}
			for (const option of rule.match.options as readonly unknown[]) {
				if (!isObject(option)) {
					fail(
						`rule "${at(rule.id)}" declares a choice option that is not an object — every option declares a kind`,
					);
				}
			}
		}
		const scan: RuleScan = {
			rule,
			slots: slotsOf(rule),
			choiceSlots: [],
			at,
			fail,
			refuse: (message) => fail(`rule "${at(rule.id)}" ${message}`),
		};
		scanRuleClaims(scan, level);
		checkSelectorShape(scan);
		checkRuleId(scan);
		checkSubRule(scan);
		checkFirstTokenAbsorber(scan, level);
		checkBareRule(scan, level);
		checkSlotFields(scan);
		checkBareHelp(scan);
		checkRuleFields(scan);
		checkSlotDeclarations(scan);
		checkChoiceSlots(scan);
		checkChoiceVocabulary(scan);
		checkFirstSlotShape(scan);
		checkFallbackSlots(scan);
		checkHeadingTexts(scan);
		checkFlags(scan);
		checkFreeform(scan);
		if (rule.sub) walkGroup(rule.sub, at(rule.id), fail);
	}
	checkSiblingClaims(level, at, fail);
}

/** Collects a rule's own first-token claims into the level scan, refusing
 * a duplicated rule id, which would collapse two rules onto one handler. */
function scanRuleClaims(scan: RuleScan, level: LevelScan): void {
	const { rule, at, fail } = scan;
	if (level.ids.has(rule.id)) {
		fail(
			`rule id "${at(rule.id)}" is duplicated — two rules with one id collapse onto a single handler`,
		);
	}
	level.ids.add(rule.id);
	switch (rule.match.kind) {
		case "words":
			level.claims.push({
				id: rule.id,
				kind: "selector",
				text: rule.match.word,
			});
			break;
		case "word-prefix":
			level.claims.push({
				id: rule.id,
				kind: "prefix",
				text: rule.match.prefix,
			});
			break;
		case "choice":
			for (const option of rule.match.options) {
				if (option.kind === "fixed") {
					level.claims.push({
						id: rule.id,
						kind: "fixed",
						text: option.word,
					});
				} else if (option.kind === "glyph") {
					level.claims.push({
						id: rule.id,
						kind: "glyph",
						text: option.glyph,
					});
				}
			}
			break;
		default:
			break;
	}
}

/** Refuses a selector that would match everything, that flag classification
 * would intercept before selectors ever run, or that renders an address the
 * router cannot match back. */
function checkSelectorShape(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.match.kind !== "words" && rule.match.kind !== "word-prefix") return;
	const selector = selectorOf(rule);
	if (typeof selector !== "string") {
		return refuse(
			`declares a selector that is not a string (${typeof selector}) — a selector is rendered inside the typed address and its level's grammar token and matched against whitespace-split tokens, so it must be a non-empty string free of whitespace and <, >, [, ], |`,
		);
	}
	if (selector === "") {
		refuse(`declares an empty selector, which would match every input`);
	}
	if (selector.startsWith("--")) {
		refuse(
			`declares a "--"-prefixed selector — every "--"-prefixed token is classified as a flag or a help request before selectors match, so the rule could never match`,
		);
	}
	if (GRAMMAR_UNSAFE.test(selector)) {
		refuse(
			`declares the selector "${selector}" — a selector is rendered inside the typed address and its level's grammar token and matched against whitespace-split tokens, so it must be free of whitespace and <, >, [, ], |`,
		);
	}
}

function checkRuleId(scan: RuleScan): void {
	const { rule, fail } = scan;
	if (rule.id === "" || /[\s/]/.test(rule.id)) {
		// The id is invalid, so a path-qualified name would point at a route
		// that cannot exist; the bare id is the truthful pointer.
		fail(
			`rule id "${rule.id}" must be non-empty and free of "/" and whitespace — route paths, help paths and handler keys are derived from ids, and a slash or space breaks help-path resolution`,
		);
	}
}

function checkSubRule(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.sub && rule.match.kind !== "words") {
		refuse(
			`declares sub on a ${rule.match.kind} match — only a words match recurses into subcommands, so the nested handlers would be unreachable; move the nested rules under a words match`,
		);
	}
}

/** The level's first token is claim territory with one absorber: a fallback,
 * or the free option in a match choice. Refuses a second absorber — two
 * absorbers tie over the level's first token with no resolution. */
function checkFirstTokenAbsorber(scan: RuleScan, level: LevelScan): void {
	const { rule, at, refuse } = scan;
	if (rule.match.kind === "fallback") {
		if (level.absorberId !== undefined) {
			refuse(
				level.absorberKind === "fallback"
					? `is a second fallback — two fallbacks tie over the level's first token with no resolution ("${at(level.absorberId)}" is the first); keep one`
					: `is a fallback beside the free-carrying match choice "${at(level.absorberId)}" — a fallback and a free-carrying choice tie over the level's first token with no resolution; keep one`,
			);
		}
		level.absorberId = rule.id;
		level.absorberKind = "fallback";
	} else if (
		rule.match.kind === "choice" &&
		rule.match.options.some((option) => option.kind === "free")
	) {
		// A free option in a match choice is the level's other absorber of
		// the first token.
		if (level.absorberId !== undefined) {
			refuse(
				level.absorberKind === "fallback"
					? `declares a free option in its match choice, but the level already has the fallback "${at(level.absorberId)}" — a fallback and a free-carrying choice tie over the level's first token with no resolution; keep one`
					: `is a second free-carrying match choice — two free-carrying choices tie over the level's first token with no resolution ("${at(level.absorberId)}" is the first); keep one`,
			);
		}
		level.absorberId = rule.id;
		level.absorberKind = "choice";
	}
}

/** One bare rule per level: it owns flag-free empty input. */
function checkBareRule(scan: RuleScan, level: LevelScan): void {
	const { rule, at, refuse } = scan;
	if (rule.match.kind === "bare") {
		if (level.bareId !== undefined) {
			refuse(
				`is a second bare rule — the first bare rule ("${at(level.bareId)}") owns flag-free empty input at this level; drop the duplicate or give this rule a words, choice, or fallback match`,
			);
		}
		level.bareId = rule.id;
	}
}

/** Refuses a word slot name that would render garbage, never bind, or
 * collide with the family placeholder's spelling. */
function checkSlotName(scan: RuleScan, name: string, names: Set<string>): void {
	const { refuse } = scan;
	if (typeof name !== "string") {
		refuse(
			`declares a word slot name that is not a string (${typeof name}) — a name is rendered as a grammar token ("<name>") and read as the slot's identity, so it must be a string; name the slot`,
		);
	}
	if (name === "" || GRAMMAR_UNSAFE.test(name)) {
		refuse(
			`declares the word slot name "${name}" — a name is rendered as a grammar token ("<name>") and read as the slot's identity, so it must be non-empty and free of whitespace and <, >, [, ], |`,
		);
	}
	if (name.startsWith("--")) {
		refuse(
			`declares the word slot name "${name}", which no payload word can fill — every "--"-prefixed token is classified as a flag before positional matching, so the slot could never bind; rename the slot`,
		);
	}
	if (name === "subcommand") {
		refuse(
			`declares the word slot name "subcommand" — the spelling is reserved: a family renders "<subcommand>" in its parent's usage line, so a declared name must not render with that spelling; rename the slot`,
		);
	}
	if (names.has(name)) {
		refuse(
			`declares the word slot name "${name}" twice — a repeated name renders "<a> <a>" and makes the completion slot's identity ambiguous; name each slot once`,
		);
	}
}

function checkRuleFields(scan: RuleScan): void {
	const { rule, refuse } = scan;
	const { role, keys } = ruleKeysOf(rule);
	const deadKeys = Object.entries(rule)
		.filter(
			([key, value]) =>
				!Object.hasOwn(RULE_FIELDS, key) ||
				(value !== undefined && !Object.hasOwn(keys, key)),
		)
		.map(([key]) => key);
	if (deadKeys.length > 0) {
		refuse(
			`declares the rule field ${quotedList(deadKeys)}, which no ${role} rule field reads — the field would be silently ignored at run time; drop them`,
		);
	}
	refuseDeadKeys(
		scan,
		rule.match,
		kindKeys(scan, MATCH_KEYS, rule.match.kind, "match"),
		`${rule.match.kind} match`,
		"match",
	);
}

function checkSlotFields(scan: RuleScan): void {
	for (const slot of scan.slots) {
		const rawSlot: unknown = slot;
		if (!isObject(rawSlot)) {
			scan.refuse(
				`declares a slot that is not an object — every slot declares a kind`,
			);
		}
		if (slot.kind === "choice" && !Array.isArray(slot.options)) {
			scan.refuse(
				`declares a choice slot without an options array — declare options: [...]`,
			);
		}
		refuseDeadKeys(
			scan,
			slot,
			kindKeys(scan, SLOT_KEYS, slot.kind, "slot"),
			`${slot.kind} slot`,
			"slot",
		);
	}
}

/** Refuses word slots whose names would render garbage, split ambiguously
 * or never bind, and the positional order slots bind in. */
function checkSlotDeclarations(scan: RuleScan): void {
	const { slots, refuse } = scan;
	// Word slots carry names: the name is user-visible (it renders as the
	// grammar token), the completion slot's identity, and the supplier's
	// slot key, so a bad one fails here rather than rendering garbage.
	const names = new Set<string>();
	for (const slot of slots) {
		if (slot.kind !== "word") continue;
		checkSlotName(scan, slot.name, names);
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
			refuse(
				`declares a required slot behind an optional one — slots bind positionally, so the required slot could only fill when the optional one before it is filled, and then the first word fills the optional slot instead; make it optional too`,
			);
		}
	}
}

/** The choice-slot family: collects the rule's choice slots under the
 * one-declared-choice cap, then checks each slot's placement, option
 * count, option texts and option identities, in
 * that order — the order decides which violation a multiply-invalid slot
 * reports. */
function checkChoiceSlots(scan: RuleScan): void {
	const { rule, slots, refuse } = scan;
	let declaredChoices = 0;
	for (const [index, slot] of slots.entries()) {
		if (slot.kind !== "choice") continue;
		if (rule.match.kind === "choice" && index === 0) {
			// The materialized match choice: it owns the first slot by
			// construction and does not count against the declared cap.
			scan.choiceSlots.push({ index, slot });
			continue;
		}
		if (declaredChoices > 0) {
			refuse(
				`declares a second choice slot — a rule carries at most one declared choice beside a match form's choice, and a rule whose match is not a choice carries one alone; merge the surfaces or split the rules`,
			);
		}
		declaredChoices += 1;
		scan.choiceSlots.push({ index, slot });
	}
	for (const choice of scan.choiceSlots) {
		checkChoicePlacement(scan, choice);
		checkChoiceOptionCount(scan, choice);
		checkChoiceOptionTexts(scan, choice);
		checkChoiceIdentities(scan, choice);
	}
}

/** A choice leads the rule's slots or closes them: a required choice fills
 * before any slot after it, as any required slot does, and an optional
 * choice is only expressible at the end of input. */
function checkChoicePlacement(scan: RuleScan, choice: ChoiceScan): void {
	const { rule, slots, refuse } = scan;
	const { index, slot } = choice;
	const last = index === slots.length - 1;
	const leading = index === 0 && slot.optional !== true;
	if (!last && !leading) {
		const why =
			slot.optional === true
				? `an optional choice slot that is not last — a positional slot cannot be skipped, so an optional choice anywhere but last would leave a following word indistinguishable from the verb; put the choice last`
				: rule.match.kind === "choice"
					? `a choice slot between other slots — the match form's choice already owns the rule's first slot, so a declared choice must be last; move the declared choice to the rule's last slot`
					: `a choice slot between other slots — a required choice may lead the rule's slots and an optional choice must be last; move the choice to the rule's first or last slot`;
		refuse(`declares ${why}`);
	}
}

function checkChoiceOptionCount(scan: RuleScan, choice: ChoiceScan): void {
	const { refuse } = scan;
	const { slot } = choice;
	if (slot.options.length < 2) {
		refuse(
			`declares a choice slot with ${slot.options.length === 0 ? "no" : "one"} option — one alternative is not a choice: a lone free word stays the plain word slot it already is, and a lone fixed word is a constant the slot shape does not carry; declare two or more options`,
		);
	}
}

/** Every option's declared strings either match payload words (the fixed
 * word, the glyph) or render inside the grammar token as the option's
 * placeholder (the free and glyph names), so each carries the option
 * token's character rules. */
function checkChoiceOptionTexts(scan: RuleScan, choice: ChoiceScan): void {
	const { refuse } = scan;
	for (const option of choice.slot.options) {
		if (!isObject(option)) {
			refuse(
				`declares a choice option that is not an object — every option declares a kind`,
			);
		}
		refuseDeadKeys(
			scan,
			option,
			kindKeys(scan, OPTION_KEYS, option.kind, "option"),
			`${option.kind} option`,
			"option",
		);
		if (option.kind === "free" && option.name === "subcommand") {
			refuse(
				`declares the free option name "subcommand" — the spelling is reserved: a family renders "<subcommand>" in its parent's usage line, so a declared name must not render with that spelling; rename the option`,
			);
		}
		const texts: [string, string][] =
			option.kind === "fixed"
				? [["word", option.word]]
				: option.kind === "free"
					? [["name", option.name]]
					: [
							["glyph", option.glyph],
							["name", option.name],
						];
		for (const [part, value] of texts) {
			if (typeof value !== "string") {
				refuse(
					`declares a choice option with a non-string ${part} (${typeof value}) — every choice option text is matched or rendered, so it must be a string`,
				);
			}
			if (value === "") {
				refuse(
					`declares a choice option with an empty ${part} — an empty word or name fills and renders nothing`,
				);
			}
			if (value.startsWith("--")) {
				refuse(
					`declares the choice option ${part} "${value}", which no payload word can fill — every "--"-prefixed token is classified as a flag before positional matching, so the option is unreachable`,
				);
			}
			if (GRAMMAR_UNSAFE.test(value)) {
				refuse(
					`declares the choice option ${part} "${value}" — an option is rendered inside the grammar token ("<a | b>") and matched as one whole payload word, so it must be free of whitespace and <, >, [, ], |`,
				);
			}
		}
	}
}

/** The bareHelp preconditions: truly bare input must reach the rule and
 * stop as the `missing` refusal the setting replaces — a family never
 * runs, non-words matches never see truly bare input, and an empty
 * required prefix judges bare input as a run. */
function checkBareHelp(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.bareHelp !== true) return;
	if (rule.sub !== undefined) {
		refuse(
			`carries sub, so its nested rules run and it never does — bareHelp would never answer; declare it on a leaf rule`,
		);
	}
	if (rule.match.kind !== "words") {
		refuse(
			`declares bareHelp on a ${rule.match.kind} rule — truly bare input never reaches this rule: a fallback claims no empty input, a bare rule is itself the bare answer, a word-prefix rule's claimed payload always carries the glyph token, and a choice declared as the match never sees truly bare input — the level's bare rule, or absent one the first-token epilogue, answers it with the level's block — so the setting would never answer; declare it on a words rule`,
		);
	}
	if (requiredPrefix(rule) === 0) {
		refuse(
			`declares bareHelp on a rule with no required prefix — truly bare input judges as a run, so the setting would never answer; declare it where a required slot makes bare input the missing refusal`,
		);
	}
}

/** One identity per option: the classifier answers a fixed option by its
 * word and a free or glyph option by its name, and a value beginning with
 * a glyph fills that glyph option — a repeated word or name, a fixed word
 * doubling as a name, or a glyph nested in another leaves one value with
 * two answers or one option nothing can fill. */
function checkChoiceIdentities(scan: RuleScan, choice: ChoiceScan): void {
	const { refuse } = scan;
	const glyphs: string[] = [];
	let free = 0;
	for (const option of choice.slot.options) {
		if (option.kind === "free") free += 1;
		if (option.kind === "glyph") glyphs.push(option.glyph);
	}
	if (free > 1) {
		refuse(
			`declares ${free} free options in one choice — a choice carries at most one free word; a second vocabulary declares its own glyph option`,
		);
	}
	for (const [i, option] of choice.slot.options.entries()) {
		for (const sibling of choice.slot.options.slice(i + 1)) {
			const clash = identityClash(option, sibling);
			if (clash === undefined) continue;
			if (option.kind === "fixed" && sibling.kind === "fixed") {
				refuse(
					`declares the fixed word "${clash}" twice in one choice — two options sharing a fixed word leave one value with two answers; declare each word once`,
				);
			}
			if (option.kind !== "fixed" && sibling.kind !== "fixed") {
				refuse(
					`declares the option name "${clash}" twice in one choice — the name renders as the option's placeholder and identifies the values supplied for it, so two options sharing a name leave one value with two answers; name each option once`,
				);
			}
			refuse(
				`declares the fixed word "${clash}", which is also an option's name — the classifier answers a fixed option by its word and a free or glyph option by its name, so the string would name two options; rename one`,
			);
		}
	}
	for (const [i, glyph] of glyphs.entries()) {
		for (const sibling of glyphs.slice(i + 1)) {
			if (!related(glyph, sibling)) {
				continue;
			}
			refuse(
				`declares the choice glyphs "${glyph}" and "${sibling}" — one begins with the other, so the values one claims the other claims too and one option could never fill; declare glyphs where none begins with another`,
			);
		}
	}
	for (const option of choice.slot.options) {
		if (option.kind !== "fixed") continue;
		const glyph = glyphs.find((g) => option.word.startsWith(g));
		if (glyph !== undefined) {
			refuse(
				`declares the fixed word "${option.word}", which begins with the choice's glyph "${glyph}" — a value beginning with a glyph fills the glyph option, so the fixed word could never fill; rename the word or the glyph`,
			);
		}
	}
}

/** The string two options would both answer to, if any: two fixed options
 * clash on their word, two named options on their name, a fixed option and
 * a named option on the fixed word equal to the name. Both choice families
 * (within one choice, across a rule's match choice and its choice slot)
 * read this one comparison, so the identity rule cannot drift between them. */
function identityClash(a: ChoiceOption, b: ChoiceOption): string | undefined {
	if (a.kind === "fixed") {
		if (b.kind === "fixed") return a.word === b.word ? a.word : undefined;
		return a.word === b.name ? a.word : undefined;
	}
	if (b.kind === "fixed") return a.name === b.word ? a.name : undefined;
	return a.name === b.name ? a.name : undefined;
}

/** One option vocabulary per rule: an identity shared across the match
 * form's choice and the declared slot choice would name two options. */
function checkChoiceVocabulary(scan: RuleScan): void {
	const { refuse } = scan;
	const identityShared = (identity: string): never =>
		refuse(
			`declares "${identity}" in both its match choice and its choice slot — one option vocabulary per rule, so the string would name two options; rename one`,
		);
	if (scan.choiceSlots.length === 2) {
		const first = scan.choiceSlots[0];
		const second = scan.choiceSlots[1];
		if (first !== undefined && second !== undefined) {
			for (const option of first.slot.options) {
				for (const sibling of second.slot.options) {
					const clash = identityClash(option, sibling);
					if (clash !== undefined) identityShared(clash);
					if (
						option.kind === "glyph" &&
						sibling.kind === "glyph" &&
						related(option.glyph, sibling.glyph)
					) {
						refuse(
							`declares the glyphs "${option.glyph}" and "${sibling.glyph}" across its match choice and its choice slot — one begins with the other, so the values one claims the other claims too; rename one`,
						);
					}
				}
			}
		}
	}
}

/** Refuses a rule whose first slot could never fill or be offered: a
 * fallback's choice at slot 0 and a word-prefix rule's missing, choice or
 * optional head. */
function checkFirstSlotShape(scan: RuleScan): void {
	const { rule, slots, refuse } = scan;
	if (rule.match.kind === "fallback" && slots[0]?.kind === "choice") {
		refuse(
			`is a fallback whose first slot is a choice — a fallback's choice slot at the level's first token is never offered — the completer offers that position through the supplier map alone, which a choice slot never fills, so the options would be invisible in the popup; declare the verbs as words rules instead`,
		);
	}
	if (rule.match.kind === "word-prefix") {
		const head = slots[0];
		if (head === undefined) {
			refuse(
				`is a word-prefix rule with no slots — the glyph demands a first word, whose name also renders the head of the usage line; declare the stripped word as slot 0`,
			);
		} else if (head.kind !== "word") {
			refuse(
				`is a word-prefix rule whose first slot is a choice — slot 0's value is the glyph token's stripped word, and the completer offers slot 0 only through the supplier map while the subject is typed, which a choice slot never fills, so the options would never be offered; declare a word slot first`,
			);
		} else if (head.optional === true) {
			refuse(
				`is a word-prefix rule with an optional first slot — the glyph demands the word, and its absence is already the incomplete-glyph refusal; declare slot 0 required`,
			);
		}
	}
}

function checkFallbackSlots(scan: RuleScan): void {
	const { rule, slots, refuse } = scan;
	if (rule.match.kind !== "fallback") return;
	if (slots.length > 0) return;
	refuse(
		`is a fallback with no slots — it cannot run (its claim needs a word and the arity refusal precedes everything); declare the words it binds, or a bare rule for the level's empty input`,
	);
}

/** Every declared heading text is one line of visible text: empty,
 * whitespace-only, or newline-carrying text renders garbage on a help page.
 * The gate's message is the caller's `what` (the declared field, value
 * included) and `why` (the field's render role). */
function oneLine(
	scan: RuleScan,
	what: string,
	text: string,
	why: string,
): void {
	const { refuse } = scan;
	if (text.trim() !== "" && !text.includes("\n")) return;
	refuse(`declares ${what} — ${why}, so it must be one line of visible text`);
}

/** Requires a declared text field to be a string, refusing with its
 * missing/non-string message and returning the narrowed value. */
function requireString(
	scan: RuleScan,
	value: unknown,
	missing: string,
	wrong: (found: string) => string,
): string {
	const { refuse } = scan;
	if (typeof value === "string") return value;
	return refuse(value === undefined ? missing : wrong(typeof value));
}

/** Whether a declared prose field is a list of string lines. */
function isStringList(value: unknown): value is readonly string[] {
	return (
		Array.isArray(value) && value.every((line) => typeof line === "string")
	);
}

/** Every heading text is one line: the summary is the block's help
 * heading, so a rule must declare one. */
function checkHeadingTexts(scan: RuleScan): void {
	const { rule, refuse } = scan;
	const summary = requireString(
		scan,
		rule.summary,
		`declares no summary — the summary is the block's help heading, so every rule must declare one; declare a one-line summary`,
		(found) =>
			`declares a non-string summary (${found}) — the summary is the block's help heading, so it must be one line of visible text`,
	);
	oneLine(
		scan,
		`a summary ${JSON.stringify(summary)}`,
		summary,
		"the summary is the block's help heading",
	);
	if (rule.details !== undefined && !isStringList(rule.details)) {
		refuse(
			`declares details that are not a list of strings — every detail renders as a line in the help block; declare details: ["…"]`,
		);
	}
}

/** The set's label heads its help section as the section's identity: one
 * line of visible text, and unique across the rule's sets — two sets
 * sharing one label would render two sections under one heading. */
function checkSetLabel(
	scan: RuleScan,
	label: string,
	setLabels: Set<string>,
): void {
	const { refuse } = scan;
	const declared = requireString(
		scan,
		label,
		`declares an exclusive set without a label — the label heads the set's help section as its identity, so every set must declare a one-line label`,
		(found) =>
			`declares an exclusive set with a non-string label (${found}) — the label heads the set's help section as its identity, so it must be one line of visible text`,
	);
	oneLine(
		scan,
		`an exclusive set labelled ${JSON.stringify(declared)}`,
		declared,
		"the label heads the set's help section as its identity",
	);
	if (setLabels.has(declared)) {
		refuse(
			`declares two exclusive sets labelled "${declared}" — the label heads the set's help section as its identity, so two sets sharing one label would render two sections under one heading; label each set uniquely`,
		);
	}
	setLabels.add(declared);
}

/** A flag is declared exactly once — as a single entry, or inside one set —
 * so every identity below is unambiguous: resolution, the popup suppression
 * and the exclusive refusal all read the one declaration. */
function checkFlags(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.flags === undefined) return;
	if (!Array.isArray(rule.flags)) {
		refuse(
			`declares flags that are not a list — every rule's flags is an ordered list of entries; declare flags: []`,
		);
	}
	const declared = new Set<string>();
	const setLabels = new Set<string>();
	for (const rawEntry of rule.flags as readonly unknown[]) {
		if (!isObject(rawEntry)) {
			refuse(
				`declares a flag entry that is not an object — every flag entry declares a kind`,
			);
		}
		// SAFETY: the object guard above rejects non-objects; the checks below
		// enforce the FlagEntry contract on cast-built values.
		const entry = rawEntry as unknown as FlagEntry;
		if (entry.kind === "set") {
			refuseDeadKeys(scan, entry, SET_KEYS, "set", "set");
			if (!Array.isArray(entry.flags)) {
				refuse(
					`declares an exclusive set whose flags are not a list — a set's flags is an ordered list of flag entries; declare flags: []`,
				);
			}
			if (entry.flags.length < 2) {
				refuse(
					`declares an exclusive set with fewer than two flags — one flag conflicts with nothing; declare it as a single entry`,
				);
			}
			checkSetLabel(scan, entry.label, setLabels);
		}
		for (const rawFlag of flagsOf(entry) as readonly unknown[]) {
			if (!isObject(rawFlag)) {
				refuse(
					`declares a flag that is not an object — every flag declares kind, name and description`,
				);
			}
			// SAFETY: the object guard above rejects non-objects; the checks
			// below enforce the Flag contract on cast-built values.
			const flag = rawFlag as unknown as Flag;
			refuseDeadKeys(
				scan,
				flag,
				kindKeys(scan, FLAG_KEYS, flag.kind, "flag"),
				`${flag.kind} flag`,
				"flag",
			);
			const name = requireString(
				scan,
				flag.name,
				`declares a flag without a name — a flag token's name is everything after "--", so every flag must declare a name; name the flag`,
				(found) =>
					`declares a flag with a non-string name (${found}) — a flag token's name is everything after "--", so it must be a string; name the flag`,
			);
			if (name === "") {
				refuse(
					`declares an empty flag name — a flag token's name is everything after "--", so a token like "--=value" would resolve against this name instead of refusing as an unknown flag; name the flag`,
				);
			}
			if (/\s/.test(name)) {
				refuse(
					`declares the flag "${name}", which contains whitespace — a flag token is written as "--" plus its name, so whitespace would split the token or force quoting; drop the whitespace from the name`,
				);
			}
			if (name.includes("=")) {
				refuse(
					`declares the flag "${name}" — a flag token's name is everything before the first "=", so a name containing "=" never resolves and the flag is unreachable; drop the "=" from the name`,
				);
			}
			if (declared.has(name)) {
				refuse(
					`declares the flag "${name}" twice — a flag is declared exactly once, as a single entry or inside one exclusive set; drop the repeat`,
				);
			}
			declared.add(name);
			if (flag.kind === "bool" && name === "help") {
				refuse(
					`declares the bool flag "help" — a bare "--help" token is classified as a help request before flags resolve, so the flag is unreachable; declare it value-taking, whose "--help=value" form is not the help token`,
				);
			}
			const description = requireString(
				scan,
				flag.description,
				`declares the flag "--${name}" without a description — the description is the gloss the help block renders beside the flag, so every flag must declare one; declare a one-line description`,
				(found) =>
					`declares the flag "--${name}" with a non-string description (${found}) — the description is the gloss the help block renders beside the flag, so it must be one line of visible text`,
			);
			oneLine(
				scan,
				`the flag "--${name}" with the description ${JSON.stringify(description)}`,
				description,
				"the description is the gloss the help block renders beside the flag",
			);
		}
	}
}

/** Refuses a freeform declaration whose label renders nothing or whose
 * rendered form would describe a line no input routes to. */
function checkFreeform(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.freeform === undefined) return;
	if (!isObject(rule.freeform)) {
		refuse(
			`declares freeform that is not an object — freeform is an optional object carrying an optional label`,
		);
	}
	refuseDeadKeys(scan, rule.freeform, FREE_KEYS, "freeform", "freeform");
	if (rule.freeform.label === "") {
		refuse(
			`declares freeform with an empty label — the label is the rendered grammar token, so an empty one renders an empty bracket; declare a label or omit the field`,
		);
	}
	const label = rule.freeform.label;
	if (label !== undefined) {
		if (typeof label !== "string") {
			refuse(
				`declares freeform with a non-string label (${typeof label}) — the label is the rendered grammar token ("[-- <label>]"), so it must be one line of visible text`,
			);
		}
		oneLine(
			scan,
			`freeform with the label ${JSON.stringify(label)}`,
			label,
			'the label is the rendered grammar token ("[-- <label>]")',
		);
	}
}

/** Refuses any contested own claim at the level's first token: two rules
 * whose claims overlap tie at declaration with no resolution, so one could
 * never fill or be offered. */
function checkSiblingClaims(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	const { claims } = level;
	for (let i = 0; i < claims.length; i += 1) {
		const first = claims[i];
		if (first === undefined) continue;
		for (let j = i + 1; j < claims.length; j += 1) {
			const second = claims[j];
			if (second === undefined || first.id === second.id) continue;
			if (!claimsOverlap(first, second)) continue;
			fail(claimRefusal(first, second, at));
		}
	}
}

/** The refusal sentence for one overlapping own-claim pair, keyed by the
 * pair's roles so each contested shape keeps its explanation and remedy. */
function claimRefusal(
	a: OwnClaim,
	b: OwnClaim,
	at: (id: string) => string,
): string {
	const of = (kind: ClaimKind): OwnClaim => (a.kind === kind ? a : b);
	const pair = [a.kind, b.kind].sort().join("-");
	switch (pair) {
		case "selector-selector":
			return `rule "${at(b.id)}" declares the selector word "${b.text}", which rule "${at(a.id)}" already declares — both rules own-claim the same first token and tie at declaration with no resolution; rename one of them`;
		case "prefix-prefix":
			return `rule "${at(a.id)}" declares the prefix "${a.text}" and rule "${at(b.id)}" declares the prefix "${b.text}" — one begins with the other, so the tokens both prefixes share go to neither: both rules own-claim them and the pair ties at declaration with no resolution; rename one of them`;
		case "prefix-selector": {
			const selector = of("selector");
			const prefix = of("prefix");
			return `rule "${at(selector.id)}" declares the selector word "${selector.text}", which starts with the prefix "${prefix.text}" of rule "${at(prefix.id)}" — both rules own-claim the selector's token and tie at declaration with no resolution, and the completer offers the prefix rule's slot before the selector can be typed, so the selector is unaddressable; rename one of them`;
		}
		case "fixed-selector": {
			const fixed = of("fixed");
			const selector = of("selector");
			return `rule "${at(fixed.id)}" declares the fixed word "${fixed.text}", which rule "${at(selector.id)}" already declares as its selector word — both claim the level's first token by equality, so one could never fill; rename one of them`;
		}
		case "fixed-prefix": {
			const fixed = of("fixed");
			const prefix = of("prefix");
			return `rule "${at(fixed.id)}" declares the fixed word "${fixed.text}", which begins with the prefix "${prefix.text}" of rule "${at(prefix.id)}" — both rules own-claim every matching token and tie at declaration with no resolution, so the fixed word could never fill; rename one of them`;
		}
		case "glyph-prefix": {
			const glyph = of("glyph");
			const prefix = of("prefix");
			return `rule "${at(glyph.id)}" declares the glyph "${glyph.text}" and rule "${at(prefix.id)}" declares the prefix "${prefix.text}" — one begins with the other, so the tokens one claims the other claims too and one could never fill; rename one of them`;
		}
		case "glyph-selector": {
			const glyph = of("glyph");
			const selector = of("selector");
			return `rule "${at(glyph.id)}" declares the glyph "${glyph.text}", which the selector word "${selector.text}" of rule "${at(selector.id)}" begins with — both rules own-claim the token and tie at declaration with no resolution, so one could never fill; rename one of them`;
		}
		case "fixed-fixed":
			return `rules "${at(a.id)}" and "${at(b.id)}" both declare the fixed word "${a.text}" in their match choices — both claim the token by equality, so one could never fill; rename one of them`;
		default:
			return `rule "${at(a.id)}" and rule "${at(b.id)}" declare the ${a.kind === "fixed" ? "fixed word" : "glyph"} "${a.text}" and the ${b.kind === "fixed" ? "fixed word" : "glyph"} "${b.text}", one beginning with the other — the values one claims the other claims too and one could never fill; rename one of them`;
	}
}
