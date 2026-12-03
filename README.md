# Pi Spec

> Design interviews, read-only planning, sequential implementation, and structured questions for [Pi](https://pi.dev): `/skill:grill-me` sharpens any loose idea in frontier rounds, `/skill:plan` turns a settled goal into a read-only implementation plan, and `/skill:implement` executes that plan step by step — all powered by a general-purpose `request_user_input` tool built on [pi-contrib/pi-tui](https://github.com/pi-contrib/pi-tui).

[![CI](https://github.com/pi-contrib/pi-spec/actions/workflows/ci.yml/badge.svg)](https://github.com/pi-contrib/pi-spec/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pi-contrib/pi-spec)](https://github.com/pi-contrib/pi-spec/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## How it works

Pi Spec ships these pieces together in one package:

- **`/skill:grill-me` (`skills/grill-me/SKILL.md`)** — A stateless, user-invoked (`disable-model-invocation: true`) interview skill that works on any subject (software architecture, product direction, writing, or business decisions) and needs no repository to run. When a workspace is relevant, the model looks up facts itself instead of asking you. It maps open decisions as a design tree and asks in **frontier rounds** — every currently-unblocked independent decision at once, never asking a question that depends on an open answer in the same round. After each round it prunes ruled-out branches, calls out **ungrillable** questions (such as interaction feel or layout taste) for prototyping rather than guessing, and ends with **Confirmed**, **Assumptions**, and **Open questions** (with blockers marked) ready to carry straight into a spec or planning step.
- **`/skill:plan` (`skills/plan/SKILL.md`)** — A user-invoked (`disable-model-invocation: true`), read-only planning skill. It synthesizes what the conversation already settled (such as a `/skill:grill-me` summary), explores the workspace itself, and asks only the targeted clarifications needed for a credible plan. It picks the highest existing **test seam**, then presents an adaptive implementation plan **in chat** — no file or issue — pairing each meaningful change with a concrete **Verify:** step and separating **Confirmed** decisions, **Assumptions**, and **Open questions** (blockers marked). It then stops; implementation needs a separate request (such as `/skill:implement`).
- **`/skill:implement` (`skills/implement/SKILL.md`)** — A user-invoked (`disable-model-invocation: true`), sequential execution skill that carries out a settled chat plan directly in the current workspace (no Spec Kit artifacts, tickets, subagents, branches, or automatic commits). Before editing, it inspects target files, preserves existing uncommitted edits, and resolves any blocking open questions, material plan–code conflicts, or unplanned high-impact actions inline via `request_user_input`. It runs each step's **Verify:** check as it goes, adds focused tests where meaningful, finishes with the full verification suite and a final `git diff` audit against the plan, and reports exact changes, deviations, verification results, and follow-ups in chat.
- **`request_user_input` (`src/index.ts`)** — A thin, always-active Pi tool backed by `@pi-contrib/pi-tui` `v0.2.1` (`AskPanel` in the TUI with plain-dialog fallbacks in RPC mode). It supports `select`, `multiselect`, `confirm`, and `text` (single-line and `multiline`) fields across `"sequential"` and `"form"` layouts (1–10 questions per call), so `/skill:grill-me`, `/skill:plan`, `/skill:implement`, other skills, and normal chat turns all share one interactive question UI. `secret` text inputs are intentionally omitted so credentials never land in tool results or session transcripts.
- **Boundaries** — Read-only discipline during `/skill:grill-me` and `/skill:plan`, as well as workspace-safety boundaries during `/skill:implement`, are instructions in each `SKILL.md`, **not** enforced `tool_call` blocks. The extension intentionally carries no workflow state, slash commands, or tool-blocking hooks.

## Requirements

- Pi 1.6.1 (the version checked in CI); Node.js 22+

## Installation

Install the latest code from GitHub without a registry login:

```sh
pi install git:github.com/pi-contrib/pi-spec
```

Or, after configuring npm authentication for `npm.pkg.github.com` and the `@pi-contrib` scope, install the latest release from GitHub Packages:

```sh
pi install npm:@pi-contrib/pi-spec
```

For a reproducible install, append a release tag (for GitHub) or a version (for npm). Restart Pi or run `/reload`.

## Usage

```text
/skill:grill-me Should the cache be per-user or global?
/skill:grill-me Define pi-fusion’s fallback when its classifier times out
/skill:grill-me
/skill:plan Add a per-tier classifier timeout to pi-fusion
/skill:plan
/skill:implement
/skill:implement only steps 1–2, skip docs
```

With no topic, `/skill:grill-me` uses the current conversation when its subject is clear, or asks what you want to work through in an empty session. Likewise, `/skill:plan` with no argument plans the goal the conversation already settled (for example, right after `/skill:grill-me`), or asks what to plan. `/skill:implement` executes the settled chat plan (treating optional arguments as scope constraints or overrides, or as a plan path / inline plan if no chat plan exists) and stops if no concrete plan is available. Because all three skills set `disable-model-invocation: true`, the agent will not trigger them on its own.

Outside these skills, `request_user_input` stays available whenever Pi needs structured input (such as a multi-field `"form"` to gather preferences).

### Answering questions

Questions appear in the bottom-docked `AskPanel` from [pi-contrib/pi-tui](https://github.com/pi-contrib/pi-tui):

```text
 Timeout fallback · 1 / 2

 What should happen when the classifier times out?
 src/fusion.ts choose() bounds routing by config.timeoutMs.
 Example: A High task times out after 15 s.

→ 1. Stop and report the timeout · recommended
  2. Call a fallback model

  Type something.
  Skip
  Finish interview

 No provider contacted

 ↑↓ move • Enter confirm • ← back • Esc cancel
```

- **Enter** confirms the highlighted choice (or advances focus on `"form"` screens; **Ctrl+Enter** / **Ctrl+S** submits a form). On `select`, the recommended option is normalized first and highlighted, with its trade-off shown below the list.
- **Space** toggles options on `multiselect`; **y** / **n** + **Enter** answers `confirm`; **←** / **Shift+Tab** moves back to an earlier question in the round.
- **Type something.** opens an inline editor (`Shift+Enter` adds a line). Your text is passed to the model verbatim.
- **Skip** leaves the decision open and continues; the model lists it under **Open questions**.
- **Finish interview** (shown from round 2 onward during `/skill:grill-me`) stops asking and summarizes what was settled so far.
- **Esc** asks for confirmation before cancelling. Confirming cancels the prompt and stops the current turn without a summary.

In RPC mode, the same questions fall back to Pi's native dialogs. Print and JSON modes (`hasUI: false`) cannot collect answers: `request_user_input` reports `no-ui` so the model states the pending questions in chat and stops instead of guessing.

### Worked example

```text
/skill:grill-me Define pi-fusion’s fallback when its classifier times out
```

The model reads `choose()`, the timeout handling, and the routing tests, then opens round 1 with the root frontier decisions:

```text
Round 1 (2 independent frontier questions):
  1. Timeout fallback — What should happen when the classifier times out?
     → Run the default author · recommended
       Stop and report the timeout
  2. Timeout budget — Keep the 15 s classifier timeout or make it per-tier?
     → Keep 15 s globally · recommended
       Per-tier timeouts
```

Round 2 recomputes the tree from your answers:

- Picking **Run the default author** opens the fallback-selection branch (which author/model to call, and whether Max still pins the strong author).
- Picking **Stop and report the timeout** prunes the entire fallback branch and moves directly to edge cases (such as whether overrides that only need a tier pick also stop).

When the frontier is empty — or after choosing **Finish interview** — the model outputs **Confirmed**, **Assumptions**, and **Open questions** (flagging any ungrillable choices that need a prototype and marking blockers **(blocking)**), ready to hand straight into a spec or planning step in the same conversation.

Running `/skill:plan` next turns those decisions into a read-only implementation plan in chat: ordered changes with a **Verify:** step each, the chosen test seams, and the remaining assumptions and blockers. It stops there; running `/skill:implement` executes the plan sequentially in your working tree, verifies each step, audits the final diff against the plan, and leaves the changes uncommitted for your review.

## Development

Use Node.js 22 locally or enter the Nix dev shell with `nix develop`:

```sh
npm ci --ignore-scripts
npm run check
npm run lint
npm test
npm pack --dry-run
nix flake check
pi -e .
```

Run `npm run format` to apply Biome formatting, import sorting, and safe lint fixes. The tests drive `buildRequest`, the `request_user_input` tool, and `@pi-contrib/pi-tui`'s `AskPanel` / RPC fallback with a fake Pi and simulated keystrokes, so they need neither a model nor a terminal.

Release Please opens release PRs from conventional commits on `main`. Merging one updates the manifest and changelog, tags `vX.Y.Z`, creates a GitHub Release, and publishes `@pi-contrib/pi-spec` to GitHub Packages after CI passes. Configure Actions to create pull requests and allow `GITHUB_TOKEN` package publication in the organization.

## License

MIT. The `/skill:grill-me` instructions draw on Matt Pocock's [grill-me](https://github.com/mattpocock/skills/blob/main/docs/productivity/grill-me.md) and [grilling](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md) skills (frontier rounds over a design tree, facts vs. decisions, ungrillable questions) and Superpowers' [brainstorming](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md) skill, and follow Antigravity's [`/grill-me`](https://antigravity.google/docs/commands/grill-me/) naming. The `/skill:plan` instructions borrow synthesis and test-seam guidance from Matt Pocock's `to-spec` skill and take cues from Antigravity's [`/plan`](https://antigravity.google/docs/plan/). The `/skill:implement` instructions adapt phased execution and post-implementation plan audits from GitHub's [`spec-kit`](https://github.com/github/spec-kit) and context grounding, verify-as-you-go checks, and diff self-review from Matt Pocock's [`implement-spec`](https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md) skill. Interactive questions use [pi-contrib/pi-tui](https://github.com/pi-contrib/pi-tui).
