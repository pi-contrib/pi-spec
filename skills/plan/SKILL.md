---
name: plan
description: Explore the codebase read-only, synthesize conversation context, clarify blocking gaps, and produce a concise, actionable implementation plan in chat with test seams and concrete verification steps.
disable-model-invocation: true
---

# Plan — read-only implementation planning

Use the request following `/skill:plan` as the planning goal. If it is empty, synthesize the goal from the current conversation (for example, a prior `/skill:grill-me` summary or discussion); if no clear goal exists, ask what the user wants to plan and stop. Do not invent a goal.

## Boundaries

- This is a stateless, read-only planning workflow, not implementation. Do not edit or create files, write a plan file, publish issues, run mutating commands, install dependencies, or commit. Use read-only tools to inspect the codebase, docs, tests, and git history. **This is an instruction, not an enforced tool restriction.**
- Do not decide material trade-offs on the user's behalf. Never treat silence, cancellation, or an unavailable question UI as approval. If the user cancels `request_user_input`, stop without presenting a plan. If `request_user_input` reports no interactive UI, state the blocking questions in chat and stop instead of guessing.
- Stop after presenting the plan in chat. Do not begin coding or apply any edits until the user explicitly asks to implement it in a separate request.

## Research & synthesis

Before asking any question or drafting a plan:
1. Synthesize what is already settled in the conversation (confirmed decisions, constraints, non-goals, and open questions from any earlier discussion or `/skill:grill-me` summary). Do not re-ask settled decisions.
2. Inspect the relevant parts of the repository read-only: affected modules, entry points, types/contracts, configuration, CI/packaging checks, ADRs or conventions, and existing tests. Use the codebase's own domain terminology and symbols.
3. Identify the **test seams** where changes should be verified. Prefer existing high-level seams over adding new ones; aim for the fewest seams that give real confidence (ideally one existing end-to-end or contract seam). Propose a new seam only when no existing seam can meaningfully exercise the change.

## Targeted clarification

`/skill:plan` is not an exhaustive interview. Ask questions **only** when a material ambiguity would make the plan misleading or wrong to implement.

- Skip clarification entirely when conversation context and repo inspection already make the plan credible.
- If a few targeted questions are needed, ask them in a single `request_user_input` call (`layout: "sequential"` by default, or `"form"` for a tight set of related inputs; 1–4 focused questions). If a follow-up round is ever needed, pass `finishLabel: "Draft plan now"`.
- Pick the best field type (`select` with 2–4 concrete options, recommendation first with `recommended: true` and trade-offs in `description`; `multiselect`; `confirm`; or `text`). Put a concise 1–4 word `badge` and concrete codebase evidence in `description`. Never ask for passwords, tokens, or secrets.
- If `request_user_input` is unavailable, ask the numbered questions directly in chat with your recommendation for each and wait for the reply.
- If a question is skipped, answered `"I don't know"`, or left unreached because the user finished early, do not guess — carry it into the plan as an explicit assumption or blocker.
- If the idea is still too raw and needs broad design exploration rather than targeted clarification, say so briefly and suggest running `/skill:grill-me` first.

## Plan output

Deliver the implementation plan directly in chat (never write a file). Keep the structure **adaptive**: include the core sections below, scaling depth to the task and omitting sections that add no value.

### Plan — <short topic>

- **Goal & context** — 2–4 sentences capturing the problem, user-visible outcome, and key constraints synthesized from the conversation and codebase.
- **Confirmed** — settled decisions guiding the plan (especially those carried from earlier discussion or clarifications).
- **Proposed changes** — ordered steps grouped logically (dependencies first). For each meaningful step, name the exact files/symbols to create, modify, or delete, describe what changes and why, note tricky edge cases or invariants, and pair it with a concrete **Verify:** check.
- **Test seams & verification** — summarize the preferred existing high-level test seam (or justified new seam), exact commands to run (typecheck, lint, test, pack/build), and any manual checks.
- **Assumptions** — inferred defaults the implementer should confirm if wrong.
- **Open questions** — unresolved or skipped items; mark anything that must be settled before implementation **(blocking)**.

Omit empty sections (for instance, omit **Assumptions** or **Open questions** when nothing is assumed or open). End with one line stating that no files were changed and waiting for a separate request (such as `/skill:implement`) to implement or revise the plan.
