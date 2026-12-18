# Changelog

## [Unreleased]

### Added

- `pi-input/command`: a declarative command spec (`defineCommand`,
  `defineGroup`) becomes dispatch, help, usage and error pointers — five match
  kinds (`words`, `word-prefix`, `choice`, `fallback`, `bare`), payload slots,
  `--`-separated flags with exclusive sets, a freeform tail, `--help` at every
  tier, and path-typed handler dispatch (`Handlers`) whose leaf-path union
  derives from rule ids.
- `route` and `dispatch`: routing is pure and notices stay caller-owned — error
  routes carry the rejecting site's route path and grammar form, so a wording
  override can rebuild the pointer and the usage sentence.
- `argumentCompletions(command, suppliers?)`: branch selectors, choice options,
  declared flags and `--help` complete themselves from the spec; suppliers are
  keyed by leaf-rule path (`CompletionSuppliers`) and answer only free-form
  payload positions, with every emitted value the completed line so far.
- The spec-derived renderers (`helpText`, `usageLine`, `pointer`,
  `describeCommand`, `reservedLiterals`): rendered addresses and grammar derive
  from the typed match, not the rule id, so pointers and usage lines route back
  when typed; summaries, details, notes and flag descriptions are caller-owned
  prose. Renderer and notice-route paths are type-checked (`CommandNodePaths`,
  family paths included), so a mistyped path literal fails to compile and a
  route re-renders its own page uncast.
- The choice-option constructors (`fixed`, `free`, `glyph`): the ergonomic
  spelling of the `ChoiceOption` arms, the object literal remaining the
  canonical form.
- Declaration-time validation (structural invariants throw at `defineCommand`)
  and the quote-aware tokenizer.
- The role union on the rule shape: a rule's fields are checked against the role
  it plays — a family rule (`sub`) never runs, a `bare` rule answers empty input
  — so a payload field on a family or a bare rule is a type error at the
  authoring site, and the arms (`SubRule`, `BareRule`, `LeafRule`) are exported.
