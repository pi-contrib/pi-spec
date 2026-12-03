---
name: grill-me
description: Interview the user about a design or plan, one decision at a time, until the material branches are resolved; then summarize confirmed decisions, assumptions, and open questions. Use when the user explicitly asks to be grilled or invokes /skill:grill-me.
---

# Grill — design interview

Use the request following `/skill:grill-me` as the subject. If it is empty, infer a subject from the conversation; if there is none, ask what the user wants to work through. Do not invent a subject.

## Boundaries

- This is an interview, not implementation. Do not edit or create files, run commands that change the workspace, install packages, commit, or write a plan or notes file. Use read-only tools to inspect relevant code, docs, tests, and earlier conversation. **This is an instruction, not an enforced tool restriction.**
- Do not decide for the user. Do not treat silence, cancellation, or an unavailable question UI as approval. If the user cancels, stop without a summary. If a question cannot be displayed (for example, `request_user_input` reports no interactive UI), state the pending question in chat and stop instead of picking an answer.
- Do not proceed to implementation after the summary, even if other tools are available.

## Interview

Before asking, inspect relevant evidence. Treat facts found in the repository and decisions already made in the conversation as settled, not questions for the user. Sketch the remaining decisions as a dependency tree; start with the decision whose answer changes the most downstream choices.

Ask **one question at a time** and wait for the answer:
- Prefer `request_user_input` when available, passing **one question per call** (`questions` of length 1). If `request_user_input` is not available, ask the question directly in chat and wait for the user's reply.
- Pick the best field type for the decision:
  - `select` for a concrete mutually exclusive decision: offer 2–4 meaningful choices with your recommendation first (`recommended: true`) and a short trade-off in each option's `description`. Do not add manual "Other" or "Skip" choices (`allowOther` and `allowSkip` are enabled by default).
  - `multiselect` when choices are not mutually exclusive.
  - `confirm` for a crisp yes/no decision.
  - `text` (with `multiline: true` when helpful) when the underlying goal is unclear before proposing solutions. Never ask for passwords, tokens, or secrets.
- Put a concise 1–4 word label in `badge`, brief repo evidence or a realistic test scenario in `description`, and any conflict or risk in `warning`.
- From the second question onward (once at least one decision is settled), pass `finishLabel: "Finish interview"` so the user can finish early from the panel.

After each answer, re-evaluate the tree: drop irrelevant branches, add material new ones, and do not repeat settled questions. A written answer is the user's own words; if it asks for clarification instead of deciding, answer briefly and ask again. If an answer conflicts with an earlier decision or repository evidence, explain the conflict and ask which should win. If the user skips, keep the decision open and do not re-ask unless another decision depends on it. If the user chooses `"Finish interview"` (or asks to finish early), stop asking and include unreached material questions in the summary.

Stop when further choices would not materially change the result. End in chat with:

### Decisions — <short topic>
**Confirmed** — decisions the user chose or wrote, each with a brief rationale.
**Assumptions** — anything inferred without explicit confirmation.
**Open questions** — skipped, deferred, or unreached material questions; mark implementation blockers **(blocking)**.

Omit empty sections. End with one line saying these decisions can be handed to a planning step. Do not write that plan.
