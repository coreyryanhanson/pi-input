/**
 * Declaration-time structural assertions: the invariants routing, the
 * completer and the path derivation rely on, checked level by level when a
 * spec is declared (`defineCommand`/`defineGroup` in `define.ts`). A
 * violation throws with a message naming the offending rule, since a spec
 * the router cannot honor would otherwise surface as a dead rule, an
 * unreachable handler, a crash in the help path, or a field silently ignored
 * at run time.
 *
 * `assertSpec` walks each level once, running one family per invariant
 * concern in a fixed order; the order decides which violation a
 * multiply-invalid rule reports.
 */

import { joinRoute } from "./paths.ts";
import {
	flagsOf,
	requiredPrefix,
	selectorOf,
	slotsOf,
	type ChoiceOption,
	type ChoiceSlot,
	type Group,
	type Rule,
	type Slot,
} from "./spec.ts";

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

/** The fields each slot kind reads; any other declared field would be
 * silently ignored at run time. The type system cannot see a misspelled
 * field name, so the declared keys are checked at run time. */
const SLOT_KEYS = {
	word: new Set(["kind", "name", "optional", "requires"]),
	choice: new Set(["kind", "options", "optional", "bareHelp"]),
} satisfies Record<"word" | "choice", ReadonlySet<string>>;

/** The fields a group declaration reads; the root command's `name` is the
 * one key beyond the set a group may carry. */
const GROUP_KEYS = new Set<string>(["rules", "notes"]);

/** Whether two prefix-shaped strings overlap: one begins with the other. */
const related = (a: string, b: string): boolean =>
	a.startsWith(b) || b.startsWith(a);

/** What one level collects across its rules: the claim surfaces the
 * sibling-claim checks read after the rule loop, and the single-tenant
 * bookkeeping the loop maintains as rules are scanned. */
type LevelScan = {
	ids: Set<string>;
	selectors: Map<string, string>;
	prefixes: { prefix: string; id: string }[];
	matchChoices: { id: string; options: readonly ChoiceOption[] }[];
	tenantId?: string;
	tenantKind?: "fallback" | "choice";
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

export function assertSpec(
	group: Group,
	rootName: string,
	path = "",
	allowGroupKeys: readonly string[] = [],
): void {
	const level: LevelScan = {
		ids: new Set(),
		selectors: new Map(),
		prefixes: [],
		matchChoices: [],
	};
	// Violation messages name the rule's route path, so a nested failure points
	// at the family the broken rule lives in.
	const at = (id: string): string => joinRoute(path, id);
	const fail = (message: string): never => {
		throw new Error(`pi-input/command (${rootName}): ${message}`);
	};
	// The name prefixes every message and every rendered pointer and usage
	// line, so it is checked first — an invalid one would make every prefix
	// lie.
	if (rootName === "" || /[\s/]/.test(rootName)) {
		fail(
			`the command name "${rootName}" must be non-empty and free of "/" and whitespace — the name prefixes every rendered pointer and usage line, and a slash or space breaks them`,
		);
	}
	const deadGroupKeys = Object.keys(group).filter(
		(key) => !GROUP_KEYS.has(key) && !allowGroupKeys.includes(key),
	);
	if (deadGroupKeys.length > 0) {
		fail(
			`the group${path === "" ? "" : ` at "${path}"`} declares ${deadGroupKeys
				.map((key) => `"${key}"`)
				.join(
					", ",
				)}, which no group field reads — the field would be silently ignored at run time; drop them`,
		);
	}
	for (const rule of group.rules) {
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
		checkFirstTokenTenant(scan, level);
		checkBareRule(scan, level);
		checkSlotFields(scan);
		checkSlotDeclarations(scan);
		checkChoiceSlots(scan);
		checkChoiceVocabulary(scan);
		checkFirstSlotShape(scan);
		checkFallbackSlots(scan);
		checkHeadingTexts(scan);
		checkDeadFields(scan);
		checkFlags(scan);
		checkFreeform(scan);
		if (rule.sub) assertSpec(rule.sub, rootName, at(rule.id));
	}
	checkSiblingClaims(level, at, fail);
}

/** Collects a rule's claims into the level scan, refusing a duplicated rule
 * id and a duplicated selector word as each would collapse routing onto one
 * rule. */
function scanRuleClaims(scan: RuleScan, level: LevelScan): void {
	const { rule, at, fail, refuse } = scan;
	if (level.ids.has(rule.id)) {
		fail(
			`rule id "${at(rule.id)}" is duplicated — two rules with one id collapse onto a single handler`,
		);
	}
	level.ids.add(rule.id);
	if (rule.match.kind === "words") {
		const existing = level.selectors.get(rule.match.word);
		if (existing !== undefined) {
			refuse(
				`declares the selector word "${rule.match.word}", which rule "${at(existing)}" already declares — routing stops at the first match, so this rule's handler would be unreachable`,
			);
		}
		level.selectors.set(rule.match.word, rule.id);
	}
	if (rule.match.kind === "word-prefix") {
		level.prefixes.push({ prefix: rule.match.prefix, id: rule.id });
	}
	if (rule.match.kind === "choice") {
		level.matchChoices.push({ id: rule.id, options: rule.match.options });
	}
}

/** Refuses a selector that would match everything, that flag classification
 * would intercept before selectors ever run, or that renders an address the
 * router cannot match back. */
function checkSelectorShape(scan: RuleScan): void {
	const { rule, refuse } = scan;
	const selector = selectorOf(rule);
	if (selector === "") {
		refuse(`declares an empty selector, which would match every input`);
	}
	if (selector !== undefined && selector.startsWith("--")) {
		refuse(
			`declares a "--"-prefixed selector — every "--"-prefixed token is classified as a flag or a help request before selectors match, so the rule could never match`,
		);
	}
	if (selector !== undefined && /[\s<>[\]|]/.test(selector)) {
		refuse(
			`declares the selector "${selector}" — a selector is rendered inside the typed address and its level's grammar token and matched against whitespace-split tokens, so it must be free of whitespace and <, >, [, ], |`,
		);
	}
}

/** Refuses an id route paths, help paths and handler keys are derived from
 * but cannot carry. */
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

/** Refuses `sub` on a match whose claim cannot recurse into subcommands. */
function checkSubRule(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.sub && rule.match.kind !== "words") {
		refuse(
			`declares sub on a ${rule.match.kind} match — only a words match recurses into subcommands, so the nested handlers would be unreachable; move the nested rules under a words match`,
		);
	}
}

/** The level's first token is claim territory with one open-ended tenant: a
 * fallback, or the free option in a match choice. Refuses a second tenant
 * and a rule declared after the tenant it could never overtake. */
function checkFirstTokenTenant(scan: RuleScan, level: LevelScan): void {
	const { rule, at, refuse } = scan;
	if (rule.match.kind === "fallback") {
		if (level.tenantId !== undefined) {
			refuse(
				level.tenantKind === "fallback"
					? `is a second fallback — the first fallback ("${at(level.tenantId)}") owns all remaining input at this level`
					: `is a second tenant of the level's first token — the free option in rule "${at(level.tenantId)}"'s match choice claims every non-empty first token, so the fallback would never claim`,
			);
		}
		level.tenantId = rule.id;
		level.tenantKind = "fallback";
	} else if (
		rule.match.kind === "choice" &&
		rule.match.options.some((option) => option.kind === "free")
	) {
		// A free option in a match choice takes the fallback's seat: it is
		// the level's other open-ended tenant of the first token.
		if (level.tenantId !== undefined) {
			refuse(
				level.tenantKind === "fallback"
					? `declares a free option in its match choice, but the fallback "${at(level.tenantId)}" already owns all remaining input at this level — the free option could never fill`
					: `is a second tenant of the level's first token — rule "${at(level.tenantId)}"'s match choice already carries the free option that claims every non-empty first token`,
			);
		}
		level.tenantId = rule.id;
		level.tenantKind = "choice";
	} else if (rule.match.kind !== "bare" && level.tenantId !== undefined) {
		refuse(
			`is declared after the ${level.tenantKind === "fallback" ? "fallback" : "free-carrying match choice"} "${at(level.tenantId)}" and can never match — ${
				level.tenantKind === "fallback"
					? "a fallback owns all remaining input at its level"
					: "the free option in a match choice claims every non-empty first token"
			}`,
		);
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
	if (name === "" || /[\s<>[\]|]/.test(name)) {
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

/** Refuses slot fields no slot kind reads — the type system cannot see a
 * misspelled field name, so the run-time key check does. */
function checkSlotFields(scan: RuleScan): void {
	const { refuse } = scan;
	for (const slot of scan.slots) {
		const deadKeys = Object.keys(slot).filter(
			(key) => !SLOT_KEYS[slot.kind].has(key),
		);
		if (deadKeys.length > 0) {
			refuse(
				`declares the ${slot.kind} slot field ${deadKeys
					.map((key) => `"${key}"`)
					.join(
						", ",
					)}, which no slot field reads — the field would be silently ignored at run time; drop them`,
			);
		}
	}
}

/** Refuses word slots whose names would render garbage, split ambiguously
 * or never bind, the positional order slots bind in, and an incoherent
 * `requires` nesting chain. */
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
				refuse(
					`declares requires on a required slot — a required slot binds whenever its predecessors bind, so there is nothing to nest; drop requires or make the slot optional`,
				);
			}
			if (!prevNestable) {
				refuse(
					`declares requires on a slot whose predecessor is not an optional — a nested optional renders inside the preceding optional's brackets, so the slot before it must be an optional one`,
				);
			}
			if (requires !== prevDepth + 1) {
				refuse(
					`declares requires: ${requires} after a slot nested ${prevDepth === 0 ? "not at all" : `at depth ${prevDepth}`} — nested optionals render one bracket level deeper than the slot before them, so the chain must increase by one; nest at ${prevDepth + 1}`,
				);
			}
		} else if (prevNested && slot.kind === "word") {
			refuse(
				`declares the word slot "${slot.name}" after a nested optional without requires — the nested chain must run to the end of the slot list: a word slot after a nested one can only fill when the nested slot before it fills, so it renders inside the chain; declare requires: ${prevDepth + 1} on it`,
			);
		}
		prevNestable = slot.optional === true;
		prevNested = requires !== undefined;
		prevDepth = requires ?? 0;
	}
}

/** The choice-slot family: collects the rule's choice slots under the
 * one-declared-choice cap, then checks each slot's placement, option
 * count, option texts, bareHelp preconditions and option identities, in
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
		checkChoiceBareHelp(scan, choice);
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

/** One alternative is not a choice: a lone free word stays the plain word
 * slot it already is, and a lone fixed word is a constant the slot shape
 * does not carry. */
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
			if (/[\s<>[\]|]/.test(value)) {
				refuse(
					`declares the choice option ${part} "${value}" — an option is rendered inside the grammar token ("<a | b>") and matched as one whole payload word, so it must be free of whitespace and <, >, [, ], |`,
				);
			}
		}
	}
}

/** The bare-input help setting answers truly bare input at this rule;
 * anywhere it would never answer, it is refused as silently ignored. */
function checkChoiceBareHelp(scan: RuleScan, choice: ChoiceScan): void {
	const { rule, refuse } = scan;
	const { slot } = choice;
	if (slot.bareHelp !== true) return;
	if (rule.sub !== undefined) {
		refuse(
			`carries sub, so its nested rules run and it never does — bareHelp would never answer; declare it on a leaf rule's choice slot`,
		);
	}
	if (rule.match.kind !== "words") {
		refuse(
			`declares bareHelp on a ${rule.match.kind} rule — truly bare input never reaches this rule: a fallback claims no empty input, a bare rule is itself the bare answer, a word-prefix rule's claimed payload always carries the glyph token, and a choice declared as the match never sees truly bare input — the level's bare rule, or absent one the first-token epilogue, answers it with the level's block — so the setting would never answer; declare it on a words rule's choice slot`,
		);
	}
	if (requiredPrefix(rule) === 0) {
		refuse(
			`declares bareHelp on a choice whose rule has no required prefix — truly bare input judges as a run, so the setting would never answer; declare it where a required slot makes bare input the missing refusal`,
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
			`is a fallback whose first slot is a choice — the level's first token is claim territory (a sibling prefix or selector takes it first) and the completer offers that position through the supplier map alone, which a choice slot never fills, so the options would be invisible in the popup at best; declare the verbs as words rules instead`,
		);
	}
	if (rule.match.kind === "word-prefix") {
		// The glyph demands a first word: its absence is already the
		// incomplete-glyph refusal, and slot 0's value is the glyph token's
		// stripped word — the completer offers slot 0 only through the
		// supplier map while the subject is typed, which a choice never
		// fills, so a choice there would never be offered.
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

/** A fallback claims the level's leftover words and binds them into slots,
 * so a fallback with no slots cannot run: its claim needs a word the slot
 * list never demands, the arity refusal precedes everything, and no input
 * reaches a handler through it. */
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

/** Every heading text is one line: the summary fills the help heading's
 * right side and the match choice's label is the heading's identity — each
 * renders on a help page. */
function checkHeadingTexts(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.summary !== undefined) {
		oneLine(
			scan,
			`a summary ${JSON.stringify(rule.summary)}`,
			rule.summary,
			"the summary fills the help heading's right side",
		);
	}
	if (rule.match.kind === "choice") {
		// Checked here rather than trusted to the type: a cast-built spec
		// suppresses the missing-property error, and the render reads `label`
		// as the block's name without a fallback.
		if (rule.match.label === undefined) {
			refuse(
				`declares a choice match without a label — the label is the rule's reader-facing heading identity on the help blocks, so the block would render without a name`,
			);
		}
		oneLine(
			scan,
			`a match label ${JSON.stringify(rule.match.label)}`,
			rule.match.label,
			"the label is the rule's reader-facing heading identity on the help blocks",
		);
	}
}

/** Refuses declared fields a rule's role never reads — the type system
 * cannot see the role, so the run-time key check does. */
function checkDeadFields(scan: RuleScan): void {
	const { rule, refuse } = scan;
	// Runtime keys include typo'd fields that are not `keyof Rule`; the
	// cast only feeds the typed set — membership in the role's set decides.
	const deadKeys = Object.keys(rule).filter(
		(key) => !RULE_KEYS[roleOf(rule)].has(key as keyof Rule),
	);
	if (deadKeys.length > 0) {
		const dead = deadKeys.map((key) => `"${key}"`).join(", ");
		const role = roleOf(rule);
		if (role === "sub") {
			refuse(
				`carries sub, so its nested rules run and it never does — declaring ${dead} would be silently ignored; declare them on the leaf rules`,
			);
		}
		if (role === "bare") {
			refuse(
				`is a bare rule and runs only on empty input, so declaring ${dead} would never apply — drop them or use a words or fallback rule`,
			);
		}
		refuse(
			`declares ${dead}, which its ${rule.match.kind} rule never reads — the field would be silently ignored at run time; drop them`,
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
	oneLine(
		scan,
		`an exclusive set labelled ${JSON.stringify(label)}`,
		label,
		"the label heads the set's help section as its identity",
	);
	if (setLabels.has(label)) {
		refuse(
			`declares two exclusive sets labelled "${label}" — the label heads the set's help section as its identity, so two sets sharing one label would render two sections under one heading; label each set uniquely`,
		);
	}
	setLabels.add(label);
}

/** A flag is declared exactly once — as a single entry, or inside one set —
 * so every identity below is unambiguous: resolution, the popup suppression
 * and the exclusive refusal all read the one declaration. */
function checkFlags(scan: RuleScan): void {
	const { rule, refuse } = scan;
	if (rule.flags === undefined) return;
	const declared = new Set<string>();
	const setLabels = new Set<string>();
	for (const entry of rule.flags) {
		const members = flagsOf(entry);
		if (entry.kind === "set") {
			if (entry.flags.length < 2) {
				refuse(
					`declares an exclusive set with fewer than two flags — one flag conflicts with nothing; declare it as a single entry`,
				);
			}
			checkSetLabel(scan, entry.label, setLabels);
		}
		for (const flag of members) {
			if (flag.name === "") {
				refuse(
					`declares an empty flag name — a flag token's name is everything after "--", so a token like "--=value" would resolve against this name instead of refusing as an unknown flag; name the flag`,
				);
			}
			if (declared.has(flag.name)) {
				refuse(
					`declares the flag "${flag.name}" twice — a flag is declared exactly once, as a single entry or inside one exclusive set; drop the repeat`,
				);
			}
			declared.add(flag.name);
			if (flag.kind === "bool" && flag.name === "help") {
				refuse(
					`declares the bool flag "help" — a bare "--help" token is classified as a help request before flags resolve, so the flag is unreachable; declare it value-taking, whose "--help=value" form is not the help token`,
				);
			}
			const description = flag.description;
			oneLine(
				scan,
				`the flag "--${flag.name}" with the description ${JSON.stringify(description)}`,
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
	if (rule.freeform.label === "") {
		refuse(
			`declares freeform with an empty label — the label is the rendered grammar token, so an empty one renders an empty bracket; declare a label or omit the field`,
		);
	}
	const label = rule.freeform.label;
	if (label !== undefined) {
		oneLine(
			scan,
			`freeform with the label ${JSON.stringify(label)}`,
			label,
			'the label is the rendered grammar token ("[-- <label>]")',
		);
	}
}

/** The sibling-claim checks over everything the level collected: contested
 * first tokens between selectors, prefixes and match choices, where
 * declaration order decides the winner and the loser could never fill or
 * be offered. Each check runs in turn — the order decides which contested
 * pair a multiply-contested level reports first. */
function checkSiblingClaims(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	checkSelectorAgainstPrefix(level, at, fail);
	checkPrefixAgainstPrefix(level, at, fail);
	checkMatchChoiceAgainstSiblings(level, at, fail);
	checkMatchChoiceAgainstMatchChoice(level, at, fail);
}

/** A selector word that starts with a sibling prefix is contested: routing
 * hands every token beginning with the prefix to the prefix rule, and the
 * completer offers the prefix rule's slot before the selector can be typed,
 * so the selector ends up unreachable in the router or unoffered in the
 * popup no matter which rule is declared first. */
function checkSelectorAgainstPrefix(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	for (const { prefix, id } of level.prefixes) {
		for (const [word, selectorId] of level.selectors) {
			if (!word.startsWith(prefix)) continue;
			fail(
				`rule "${at(selectorId)}" declares the selector word "${word}", which starts with the prefix "${prefix}" of rule "${at(id)}" — the completer offers the prefix rule's slot before the selector can be typed, and a prefix rule declared first also takes the selector's token in the router, so the selector is unaddressable; rename one of them`,
			);
		}
	}
}

/** Sibling prefixes that overlap (one starts with the other, or they are
 * equal) are contested: routing stops at the first match in declaration
 * order, so the tokens both prefixes share all go to the rule declared
 * first, and the other rule never claims them. */
function checkPrefixAgainstPrefix(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	for (const { prefix, id } of level.prefixes) {
		for (const { prefix: sibling, id: siblingId } of level.prefixes) {
			if (id === siblingId || !sibling.startsWith(prefix)) continue;
			fail(
				`rule "${at(id)}" declares the prefix "${prefix}" and rule "${at(siblingId)}" declares the prefix "${sibling}", which starts with it — routing stops at the first match in declaration order, so the tokens both prefixes share all go to the rule declared first and the other rule never claims them; rename one of them`,
			);
		}
	}
}

/** A match choice stands at the level's first token, the contested position
 * sibling selectors, prefixes and match choices claim first — so a shared
 * token leaves one option that could never fill, refused as a selector
 * word beginning with a sibling prefix is. The checks read only the match
 * form: a choice declared as a slot stands at a payload position those
 * first-token claims never reach, and meets sibling vocabulary only
 * through the tree-wide reservation of its fixed words. */
function checkMatchChoiceAgainstSiblings(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	for (const choice of level.matchChoices) {
		for (const option of choice.options) {
			if (option.kind === "fixed") {
				const selectorId = level.selectors.get(option.word);
				if (selectorId !== undefined) {
					fail(
						`rule "${at(choice.id)}" declares the fixed word "${option.word}", which rule "${at(selectorId)}" already declares as its selector word — both claim the level's first token by equality, so one could never fill; rename one of them`,
					);
				}
				for (const { prefix, id } of level.prefixes) {
					if (!option.word.startsWith(prefix)) continue;
					fail(
						`rule "${at(choice.id)}" declares the fixed word "${option.word}", which begins with the prefix "${prefix}" of rule "${at(id)}" — the prefix claims every token beginning with it, so the fixed word could never fill; rename one of them`,
					);
				}
			}
			if (option.kind === "glyph") {
				for (const { prefix, id } of level.prefixes) {
					if (!related(option.glyph, prefix)) {
						continue;
					}
					fail(
						`rule "${at(choice.id)}" declares the glyph "${option.glyph}" and rule "${at(id)}" declares the prefix "${prefix}" — one begins with the other, so the tokens one claims the other claims too and one could never fill; rename one of them`,
					);
				}
				for (const [word, selectorId] of level.selectors) {
					if (!word.startsWith(option.glyph)) continue;
					fail(
						`rule "${at(choice.id)}" declares the glyph "${option.glyph}", which the selector word "${word}" of rule "${at(selectorId)}" begins with — the token both claims goes to whichever is declared first, so one could never fill; rename one of them`,
					);
				}
			}
		}
	}
}

/** Two match choices at one level share the contested position: two fixed
 * words only when equal (a fixed word claims by equality, leaving a
 * prefix pair such as "clear" and "clear-all" both reachable), while a
 * glyph takes part in any prefix relation, its claiming being by prefix. */
function checkMatchChoiceAgainstMatchChoice(
	level: LevelScan,
	at: (id: string) => string,
	fail: (message: string) => never,
): void {
	for (const [a, first] of level.matchChoices.entries()) {
		for (const [b, second] of level.matchChoices.entries()) {
			if (b <= a) continue;
			for (const option of first.options) {
				for (const sibling of second.options) {
					if (
						option.kind === "fixed" &&
						sibling.kind === "fixed" &&
						option.word === sibling.word
					) {
						fail(
							`rules "${at(first.id)}" and "${at(second.id)}" both declare the fixed word "${option.word}" in their match choices — both claim the token by equality, so one could never fill; rename one of them`,
						);
					}
					// A glyph takes part in any prefix relation with the sibling
					// choice's fixed words and glyphs; two free options are already
					// refused by the single-tenant check.
					const glyph = option.kind === "glyph" ? option.glyph : undefined;
					const siblingGlyph =
						sibling.kind === "glyph" ? sibling.glyph : undefined;
					const pairs: [string, string, string, string][] = [];
					if (glyph !== undefined && siblingGlyph !== undefined) {
						pairs.push([glyph, siblingGlyph, "glyph", "glyph"]);
					}
					if (glyph !== undefined && sibling.kind === "fixed") {
						pairs.push([glyph, sibling.word, "glyph", "fixed word"]);
					}
					if (siblingGlyph !== undefined && option.kind === "fixed") {
						pairs.push([siblingGlyph, option.word, "glyph", "fixed word"]);
					}
					for (const [one, other, oneWhat, otherWhat] of pairs) {
						if (!related(other, one)) continue;
						fail(
							`rule "${at(first.id)}" and rule "${at(second.id)}" declare the ${oneWhat} "${one}" and the ${otherWhat} "${other}", one beginning with the other — the values one claims the other claims too and one could never fill; rename one of them`,
						);
					}
				}
			}
		}
	}
}
