import {
	defineCommand,
	defineGroup,
	fixed,
	free,
	glyph,
	type Command,
} from "../src/command/index.ts";

// Engine fixtures for the route/help/completion suites; the cross-family
// scenario fixtures live in `fixtures.test.ts`.

function boolFlag<const Name extends string, const Description extends string>(
	name: Name,
	description: Description,
) {
	return { kind: "bool" as const, name, description };
}

function words<
	const Id extends string,
	const Word extends string,
	const Summary extends string,
>(id: Id, word: Word, summary: Summary) {
	return { id, match: { kind: "words" as const, word }, summary };
}

function bare<const Id extends string, const Summary extends string>(
	id: Id,
	summary: Summary,
) {
	return { id, match: { kind: "bare" as const }, summary };
}

// Main engine fixture: /web with two verb families.

const cookies = defineGroup({
	rules: [
		bare("home", "manage stored cookies"),
		words("list", "list", "list stored cookies"),
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: [boolFlag("confirm", "confirm without prompting")],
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
			flags: [boolFlag("confirm", "confirm without prompting")],
			summary: "remove one cookie",
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			slots: [{ kind: "word", name: "domain" }],
			flags: [boolFlag("confirm", "confirm without prompting")],
			summary: "forget a domain",
		},
	],
});

const profile = defineGroup({
	rules: [
		bare("home", "manage browser profiles"),
		words("list", "list", "list profiles"),
		{
			id: "create",
			match: { kind: "words", word: "create" },
			slots: [{ kind: "word", name: "name" }],
			summary: "create a profile",
		},
		words("none", "none", "use no profile"),
		words("session", "session", "use the session profile"),
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			slots: [{ kind: "word", name: "name" }],
			summary: "clear a profile",
		},
		{
			id: "clear-all",
			match: { kind: "words", word: "clear-all" },
			flags: [boolFlag("confirm", "confirm without prompting")],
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
			flags: [boolFlag("confirm", "confirm without prompting")],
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
		bare("home", "manage browser settings"),
		words("on", "on", "turn on"),
		words("off", "off", "turn off"),
		words("learn", "learn", "learn mode"),
		words("status", "status", "detailed status"),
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
				boolFlag("flat", "render one line per tool"),
				boolFlag("active", "list active tools only"),
				boolFlag("inactive", "list inactive tools only"),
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
		bare("home", "manage the KB scope"),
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
	rules: [words("on", "on", "turn on"), words("off", "off", "turn off")],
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
				boolFlag("confirm", "confirm without prompting"),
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
		words("list", "list", "list toolsets"),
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
		words("list", "list", "list groups"),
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
			flags: [boolFlag("quiet", "suppress output")],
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
			flags: [boolFlag("f", "the shared flag")],
			summary: "first flag command",
		},
		{
			id: "b",
			match: { kind: "words", word: "b" },
			flags: [boolFlag("f", "the shared flag")],
			summary: "second flag command",
		},
		{
			id: "c",
			match: { kind: "words", word: "c" },
			flags: [boolFlag("f", "the shared flag")],
			summary: "third flag command",
		},
		{
			id: "d",
			match: { kind: "words", word: "d" },
			flags: [boolFlag("f", "the shared flag")],
			summary: "fourth flag command",
		},
		words("e", "e", "fifth command"),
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
			flags: [boolFlag("v", "verbose output")],
			summary: "mixed level home",
		},
		words("a", "a", "a command"),
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+t" },
			slots: [{ kind: "word", name: "toolset" }],
			flags: [boolFlag("v", "verbose output")],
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
			flags: [boolFlag("loud", "verbose output")],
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
		bare("home", "print duotail state"),
		{
			id: "add",
			match: { kind: "words", word: "add" },
			summary: "add an entry",
			freeform: { label: "<message>" },
		},
	],
});

// Choice fixture for the per-option supplier protocol in `completions.test.ts`.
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
		words("list", "list", "list values"),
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
		words("list", "list", "list groups"),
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
		words("list", "list", "list toolsets"),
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
		words("xray", "xray", "x-ray vision"),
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
			flags: [boolFlag("verbose", "be verbose")],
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
			flags: [boolFlag("verbose", "be verbose")],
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
				boolFlag("flat", "render one line per tool"),
				{
					kind: "set",
					label: "Filters",
					flags: [
						boolFlag("active", "list active tools only"),
						boolFlag("inactive", "list inactive tools only"),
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
						boolFlag("one", "the first member"),
						boolFlag("two", "the second member"),
						boolFlag("three", "the third member"),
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
						boolFlag("force", "skip the confirmation prompt"),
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
