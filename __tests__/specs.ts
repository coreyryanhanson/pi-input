import {
	defineCommand,
	defineGroup,
	fixed,
	free,
	glyph,
} from "../src/command/index.ts";

// Engine fixtures for the route/help/completion suites; the consumer
// grammars live in `fixtures.test.ts`.

// Main engine fixture: /web with two verb families.

const cookies = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list stored cookies",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "clear stored cookies",
		},
		{
			id: "import",
			match: { kind: "words", word: "import" },
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "import cookies",
		},
		{
			id: "export",
			match: { kind: "words", word: "export" },
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "export cookies",
		},
		{
			id: "remove",
			match: { kind: "words", word: "remove" },
			slots: [{ kind: "word", name: "name" }],
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "remove one cookie",
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			slots: [{ kind: "word", name: "domain" }],
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "forget a domain",
		},
	],
});

const profile = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list profiles",
		},
		{
			id: "create",
			match: { kind: "words", word: "create" },
			slots: [{ kind: "word", name: "name" }],
			summary: "create a profile",
		},
		{
			id: "none",
			match: { kind: "words", word: "none" },
			summary: "use no profile",
		},
		{
			id: "session",
			match: { kind: "words", word: "session" },
			summary: "use the session profile",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			slots: [{ kind: "word", name: "name" }],
			summary: "clear a profile",
		},
		{
			id: "clear-all",
			match: { kind: "words", word: "clear-all" },
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "clear all profiles",
		},
		{
			id: "delete",
			match: { kind: "words", word: "delete" },
			slots: [{ kind: "word", name: "name" }],
			summary: "delete a profile",
		},
		{
			id: "prune",
			match: { kind: "words", word: "prune" },
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "prune profiles",
		},
		{
			id: "switch",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "name" }],
			summary: "switch to a profile",
		},
	],
});

export const web = defineCommand({
	name: "web",
	notes: ["Focus mode: /web on|off are refused while focus holds the line."],
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", word: "off" },
			summary: "turn off",
		},
		{
			id: "learn",
			match: { kind: "words", word: "learn" },
			summary: "learn mode",
		},
		{
			id: "status",
			match: { kind: "words", word: "status" },
			summary: "detailed status",
		},
		{
			id: "install",
			match: { kind: "words", word: "install" },
			slots: [
				{
					kind: "choice",
					options: [fixed("chromium"), fixed("firefox")],
					optional: true,
				},
			],
			summary: "install a browser",
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profile,
			summary: "manage browser profiles",
		},
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies,
			summary: "manage stored cookies",
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "verb" }],
		},
	],
});

// A tbox-shaped spec: word-prefix heads, subject rules, per-rule flags.

export const tboxish = defineCommand({
	name: "tboxish",
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			flags: [
				{ kind: "bool", name: "flat", description: "render one line per tool" },
				{ kind: "bool", name: "active", description: "list active tools only" },
				{
					kind: "bool",
					name: "inactive",
					description: "list inactive tools only",
				},
			],
			summary: "list tools",
		},
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [
				{ kind: "word", name: "toolset" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
					optional: true,
				},
			],
		},
		{
			id: "group",
			match: { kind: "words", word: "group" },
			slots: [
				{ kind: "word", name: "name" },
				{
					kind: "choice",
					options: [fixed("edit"), fixed("remove")],
					optional: true,
				},
			],
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "group" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
					optional: true,
				},
			],
		},
	],
});

// A kb-shaped spec: a words rule whose selector own-claims a token a like-named
// fallback subject slot would absorb, and a required choice slot behind a word.

export const kbish = defineCommand({
	name: "kbish",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "all",
			match: { kind: "words", word: "all" },
			slots: [
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
				},
			],
			summary: "toggle all KBs",
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "name" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
				},
			],
		},
	],
});

// A level with no bare rule: bare input renders the menu, flags-only input
// resolves against an empty declared set.

export const bareless = defineCommand({
	name: "bareless",
	rules: [
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", word: "off" },
			summary: "turn off",
		},
	],
});

// A value-flag rule for the `=` grammar and the no-quoting-inside-a-value trio.

export const valish = defineCommand({
	name: "valish",
	rules: [
		{
			id: "grab",
			match: { kind: "words", word: "grab" },
			slots: [
				{ kind: "word", name: "a" },
				{ kind: "word", name: "b", optional: true },
			],
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
				{ kind: "value", name: "code", description: "the authorization code" },
			],
		},
	],
});

// A glyph option fills from a value typed behind its own leading glyph, the
// value the handler receives as typed — and a bare `list` sibling word makes
// "list" tree-reserved, so a glyph value that spells it stays routable.

export const glyphish = defineCommand({
	name: "glyphish",
	rules: [
		{
			id: "solo",
			match: { kind: "words", word: "solo" },
			slots: [
				{
					kind: "choice",
					options: [fixed("all"), glyph("+", "toolset")],
				},
			],
		},
		{ id: "list", match: { kind: "words", word: "list" } },
	],
});

// A free option fills any value the fixed words and glyphs leave, received
// as typed — and it makes the choice value-aware for the reserved-word
// refusal: the fixed words and glyph-prefixed values stay grammar, while a
// word only the free option would fill is data. A sibling `list` word makes
// "list" tree-reserved, so the data side of that line is testable.

export const freeish = defineCommand({
	name: "freeish",
	rules: [
		{
			id: "solo",
			match: { kind: "words", word: "solo" },
			slots: [
				{
					kind: "choice",
					options: [fixed("all"), free("group")],
				},
			],
		},
		{ id: "list", match: { kind: "words", word: "list" } },
	],
});

// The bare-input help setting: truly bare input renders the rule's own help
// block instead of the missing refusal.

export const soloCmd = defineCommand({
	name: "solo",
	rules: [
		{
			id: "solo",
			match: { kind: "words", word: "solo" },
			slots: [
				{
					kind: "choice",
					options: [fixed("all"), glyph("+", "toolset")],
				},
			],
			bareHelp: true,
			details: ["Everything off, one unit on."],
			flags: [{ kind: "bool", name: "quiet", description: "suppress output" }],
		},
	],
});

// A required choice behind a required word: the required prefix is two, so
// a one-word line stops as missing while a continuation is possible, and a
// reserved word in the word slot is refused — the static reading the slots
// shape judges by.

export const tailish = defineCommand({
	name: "tailish",
	rules: [
		{
			id: "set",
			match: { kind: "words", word: "set" },
			slots: [
				{ kind: "word", name: "key" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
				},
			],
		},
	],
});

// Four words siblings declare --f, a fifth does not: the cap case.

export const manyish = defineCommand({
	name: "manyish",
	rules: [
		{
			id: "a",
			match: { kind: "words", word: "a" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
		},
		{
			id: "b",
			match: { kind: "words", word: "b" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
		},
		{
			id: "c",
			match: { kind: "words", word: "c" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
		},
		{
			id: "d",
			match: { kind: "words", word: "d" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
		},
		{ id: "e", match: { kind: "words", word: "e" } },
	],
});

// A bare sibling that declares the flag a words sibling rejects: enumerated,
// its address — the level itself — typeable with the token.

export const mixedish = defineCommand({
	name: "mixedish",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			flags: [{ kind: "bool", name: "v", description: "verbose output" }],
		},
		{ id: "a", match: { kind: "words", word: "a" } },
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+t" },
			slots: [{ kind: "word", name: "toolset" }],
			flags: [{ kind: "bool", name: "v", description: "verbose output" }],
		},
	],
});

// The freeform tail: after a `--` separator the raw remainder is one text
// field — unsplit, undecoded, flag-free — amputated at the entry before any
// rule is consulted. A bare `--` on a rule without the field refuses with
// the `Unknown flag --.` sentence; the head's own errors outrank it.

export const notish = defineCommand({
	name: "notish",
	rules: [
		{
			id: "add",
			match: { kind: "words", word: "add" },
			flags: [{ kind: "bool", name: "loud", description: "verbose output" }],
			freeform: { label: "<message>" },
		},
	],
});

export const wideish = defineCommand({
	name: "wideish",
	rules: [
		{
			id: "hold",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "a" },
				{ kind: "word", name: "b" },
				{ kind: "word", name: "c" },
			],
		},
	],
});

export const sendish = defineCommand({
	name: "sendish",
	rules: [
		{
			id: "send",
			match: { kind: "words", word: "send" },
			slots: [
				{ kind: "word", name: "target" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
					optional: true,
				},
			],
			freeform: { label: "<note>" },
		},
	],
});

export const fallbackish = defineCommand({
	name: "fallbackish",
	rules: [
		{
			id: "say",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "group" }],
			freeform: { label: "<message>" },
		},
	],
});

export const prefixish = defineCommand({
	name: "prefixish",
	rules: [
		{
			id: "tool",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [{ kind: "word", name: "toolset" }],
			freeform: { label: "<message>" },
		},
	],
});

export const notebare = defineCommand({
	name: "notebare",
	rules: [
		{
			id: "note",
			match: { kind: "bare" },
			freeform: { label: "<message>" },
		},
	],
});

// A bare rule beside a tail-carrying words rule: the collapsed line opens
// with the address and gains no entry for the bare rule's form, so the bare
// form is stated only by the bare rule's block — the page's expansion of
// the line's own prefix.
export const duotail = defineCommand({
	name: "duotail",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "add",
			match: { kind: "words", word: "add" },
			summary: "add an entry",
			freeform: { label: "<message>" },
		},
	],
});

// The per-option supplier protocol at a choice position: each call names the
// option it answers in `option`, the fixed words never reach a supplier, and
// the consultation follows the partial token's state — the free option's
// supplier at every partial that does not begin with a glyph, the empty one
// included; from a choice glyph's complete glyph, that glyph option alone,
// answered the stripped partial.

export const choicy = defineCommand({
	name: "choicy",
	rules: [
		{
			id: "pick",
			match: { kind: "words", word: "pick" },
			slots: [
				{
					kind: "choice",
					options: [fixed("on"), free("value"), glyph("+", "toolset")],
				},
				{ kind: "word", name: "name" },
			],
		},
		{ id: "list", match: { kind: "words", word: "list" } },
	],
});

// An absorber-first level: a free-carrying match choice declared before its
// own-claimant siblings, a words literal and an unrelated word-prefix.

export const actuatish = defineCommand({
	name: "actuatish",
	rules: [
		{
			id: "actuate",
			match: {
				kind: "choice",
				label: "actuate",
				options: [fixed("all"), free("group"), glyph("+", "toolset")],
			},
		},
		{ id: "list", match: { kind: "words", word: "list" } },
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "@" },
			slots: [{ kind: "word", name: "toolset" }],
		},
	],
});
