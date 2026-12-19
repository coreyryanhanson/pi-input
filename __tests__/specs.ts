import {
	defineCommand,
	defineGroup,
	fixed,
	free,
	glyph,
	type Command,
} from "../src/command/index.ts";

// Engine fixtures for the route/help/completion suites; the migration sketches
// and cross-family scenarios live in `fixtures.test.ts`.

// Main engine fixture: /web with two verb families.

const cookies = defineGroup({
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage stored cookies",
		},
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
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage browser profiles",
		},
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
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage browser settings",
		},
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
			summary: "handle unknown verbs",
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
			summary: "toggle a toolset",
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
			summary: "edit or remove a group",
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
			summary: "toggle a group",
		},
	],
});

// A kb-shaped spec: a words rule whose selector own-claims a token a like-named
// fallback subject slot would absorb, and a required choice slot behind a word.

export const kbish = defineCommand({
	name: "kbish",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage the KB scope",
		},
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
			summary: "toggle a KB",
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
			summary: "grab a code",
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
			summary: "pick a toolset",
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list toolsets",
		},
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
			summary: "pick a group",
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list groups",
		},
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
			summary: "run a single unit",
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
			summary: "set a key to on or off",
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
			summary: "first flag command",
		},
		{
			id: "b",
			match: { kind: "words", word: "b" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
			summary: "second flag command",
		},
		{
			id: "c",
			match: { kind: "words", word: "c" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
			summary: "third flag command",
		},
		{
			id: "d",
			match: { kind: "words", word: "d" },
			flags: [{ kind: "bool", name: "f", description: "the shared flag" }],
			summary: "fourth flag command",
		},
		{
			id: "e",
			match: { kind: "words", word: "e" },
			summary: "fifth command",
		},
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
			summary: "mixed level home",
		},
		{ id: "a", match: { kind: "words", word: "a" }, summary: "a command" },
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+t" },
			slots: [{ kind: "word", name: "toolset" }],
			flags: [{ kind: "bool", name: "v", description: "verbose output" }],
			summary: "toggle a toolset",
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
			summary: "add a note",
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
			summary: "hold three values",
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
			summary: "send a note",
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
			summary: "say a message",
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
			summary: "message a toolset",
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
			summary: "take a note",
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
		{
			id: "home",
			match: { kind: "bare" },
			summary: "print duotail state",
		},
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
			summary: "pick a value",
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list values",
		},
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
				options: [fixed("all"), free("group"), glyph("+", "toolset")],
			},
			summary: "actuate a group or toolset",
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list groups",
		},
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "@" },
			slots: [{ kind: "word", name: "toolset" }],
			summary: "toggle a toolset",
		},
	],
});

// An optional choice carrying a free option beside fixed words, after a
// word-prefix subject: the fixed words stay offered and rendered beside the
// free placeholder, and a reserved word only the free option would fill is
// data.
export const optfree = defineCommand({
	name: "optfree",
	rules: [
		{
			id: "tool",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [
				{ kind: "word", name: "toolset" },
				{
					kind: "choice",
					options: [fixed("on"), fixed("off"), free("value")],
					optional: true,
				},
			],
			summary: "flip or set one toolset",
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list toolsets",
		},
	],
});

// A two-character glyph, for mid-glyph states the one-character `+` glyph of
// tboxish cannot reach: `x` is a strict prefix of `xx`, and an x-prefixed
// selector stands beside the completing glyph.
export const twoglyph = defineCommand({
	name: "twoglyph",
	rules: [
		{
			id: "xx",
			match: { kind: "word-prefix", prefix: "xx" },
			slots: [{ kind: "word", name: "toolset" }],
			summary: "apply a glyph subject",
		},
		{
			id: "xray",
			match: { kind: "words", word: "xray" },
			summary: "x-ray vision",
		},
	],
});

// The same two-character reach for a choice glyph: `+` is a strict prefix of
// `++`, so mid-glyph the bare row stands while the free option's supplier waits
// for the complete glyph.
export const plusplus = defineCommand({
	name: "plusplus",
	rules: [
		{
			id: "pick",
			match: {
				kind: "choice",
				options: [fixed("on"), free("value"), glyph("++", "toolset")],
			},
			summary: "pick a value",
		},
	],
});

// A single-dash word-prefix: its `-` partial also prefixes every flag and
// `--help`, while a `--` partial is engine-only and never reaches the supplier.
export const dashprefix = defineCommand({
	name: "dashprefix",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			flags: [{ kind: "bool", name: "verbose", description: "be verbose" }],
			summary: "print status",
		},
		{
			id: "subject",
			match: { kind: "word-prefix", prefix: "-" },
			slots: [{ kind: "word", name: "subject" }],
			summary: "apply a single-dash subject",
		},
	],
});

// A single-dash choice glyph with the same flag-namespace overlap.
export const dashchoice = defineCommand({
	name: "dashchoice",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			flags: [{ kind: "bool", name: "verbose", description: "be verbose" }],
			summary: "print status",
		},
		{
			id: "pick",
			match: {
				kind: "choice",
				options: [fixed("on"), glyph("-", "subject")],
			},
			summary: "pick a single-dash subject",
		},
	],
});

// An exclusive-set flag surface shared by routing and completion tests.
export const excl = defineCommand({
	name: "excl",
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list with exclusive filters",
			flags: [
				{
					kind: "bool",
					name: "flat",
					description: "render one line per tool",
				},
				{
					kind: "set",
					label: "Filters",
					flags: [
						{
							kind: "bool",
							name: "active",
							description: "list active tools only",
						},
						{
							kind: "bool",
							name: "inactive",
							description: "list inactive tools only",
						},
					],
				},
			],
		},
		{
			id: "all",
			match: { kind: "words", word: "all" },
			summary: "all members",
			flags: [
				{
					kind: "set",
					label: "Members",
					flags: [
						{ kind: "bool", name: "one", description: "the first member" },
						{ kind: "bool", name: "two", description: "the second member" },
						{ kind: "bool", name: "three", description: "the third member" },
					],
				},
			],
		},
		{
			id: "grab",
			match: { kind: "words", word: "grab" },
			slots: [{ kind: "word", name: "a" }],
			summary: "grab with switches",
			flags: [
				{
					kind: "set",
					label: "Switches",
					flags: [
						{
							kind: "bool",
							name: "force",
							description: "skip the confirmation prompt",
						},
						{
							kind: "value",
							name: "code",
							description: "the authorization code",
						},
					],
				},
			],
		},
	],
});

/** Every engine fixture, so the offer sweep enrolls a new fixture in one place. */
export const allSpecs: readonly Command[] = [
	web,
	tboxish,
	kbish,
	bareless,
	valish,
	glyphish,
	freeish,
	soloCmd,
	tailish,
	manyish,
	mixedish,
	notish,
	wideish,
	sendish,
	fallbackish,
	prefixish,
	notebare,
	duotail,
	choicy,
	actuatish,
	optfree,
	twoglyph,
	plusplus,
	dashprefix,
	dashchoice,
	excl,
];
