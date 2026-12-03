# Pi Spec

A hybrid [Pi](https://pi.dev) package for pre-implementation design and planning workflows, combining:

- **`/skill:grill-me`** ([`skills/grill-me/SKILL.md`](./skills/grill-me/SKILL.md)) — a stateless, user-invoked (`disable-model-invocation: true`) frontier-round interview skill that sharpens any loose idea, design, or plan before writing a spec or code.
- **`request_user_input`** ([`src/index.ts`](./src/index.ts)) — a thin, general-purpose Pi extension tool backed by [`@pi-contrib/pi-tui`](https://github.com/pi-contrib/pi-tui) `v0.2.0` (`AskPanel` in the TUI with plain-dialog fallbacks in RPC mode).

## Try it

From this checkout:

```sh
pi -e .
```

Start a design interview:

```text
/skill:grill-me Should the cache be per-user or global?
/skill:grill-me
```

`request_user_input` is always active once the package is loaded, so `/skill:grill-me`, future planning/spec skills, other skills, and normal chat turns can all present interactive questions through Pi's TUI panel without workflow or lifecycle boilerplate.

## `request_user_input` capabilities

- **Field types**: `select` (single choice, recommendation normalized first), `multiselect` (multiple choices with optional `minSelections`/`maxSelections`), `confirm` (fast `y`/`n`), and `text` (single-line or `multiline: true`).
- **Layouts**: `"sequential"` (default, one question per screen with back-navigation) or `"form"` (all questions on one scrollable screen) for 1–10 questions per call — matching `/skill:grill-me`'s frontier rounds natively.
- **Controls**: `allowOther` defaults to `true` on `select`/`multiselect`, `allowSkip` defaults to `true`, `confirmCancel` is always enabled (`Esc` confirms before cancelling and stops the turn on user cancel), and callers can pass `finishLabel` (e.g. `"Finish interview"`) for early finish.
- **No secrets**: `q.text({ secret: true })` is intentionally omitted because tool results are returned into the LLM context and session transcript.
- **Graceful fallback**: in RPC mode, `@pi-contrib/pi-tui` falls back to Pi's native dialogs; in headless/print modes (`hasUI: false`), `request_user_input` reports `no-ui` so the model presents the pending question in chat instead of guessing.

## Boundaries

Read-only discipline during `/skill:grill-me` is an instruction in [`skills/grill-me/SKILL.md`](./skills/grill-me/SKILL.md), **not** an enforced `tool_call` block. The thin extension intentionally keeps zero workflow state or tool-blocking hooks.

## Development

```sh
npm install
npm run check       # TypeScript strict check
npm run lint        # Biome lint & format check
npm test            # Node test suite (schema, AskPanel/RPC, extension)
npm pack --dry-run  # Inspect package contents
```

## License

MIT. The interview instructions borrow the decision-dependency technique from Matt Pocock's [grilling](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md) skill.
