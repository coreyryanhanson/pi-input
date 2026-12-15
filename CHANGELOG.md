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
  `describeCommand`, `reservedLiterals`): every rendered string derives from the
  typed match, not the rule id, so pointers and usage lines route back when
  typed.
- Declaration-time validation (structural invariants throw at `defineCommand`),
  boundary normalization of authored choice options (the exported `Normalize`
  type mirrors the walk), the quote-aware tokenizer pinned against pi's by a
  frozen port and generated corpus, and the exported classifiers
  `classifyOption`/`optionOf`.
