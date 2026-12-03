---
name: grill-me
description: Interview the user in frontier rounds to sharpen a loose idea, plan, or design until every material branch is resolved, then summarize confirmed decisions, assumptions, and open questions.
disable-model-invocation: true
---

# Grill Me — design interview

Use the request following `/skill:grill-me` as the subject. If it is empty, infer a subject from the conversation; if there is none, ask what the user wants to work through. Do not invent a subject.

This skill works on any subject — software architecture, product direction, writing, or a business call — and needs no repository to run.

## Boundaries

- This is a stateless, read-only interview, not planning or implementation. Do not edit or create files, run commands that change the workspace, install packages, commit, or write a plan or notes file. When a codebase or workspace is relevant, use read-only tools to look up facts. **This is an instruction, not an enforced tool restriction.**
- Do not decide for the user. Do not treat silence, cancellation, or an unavailable question UI as approval. If the user cancels, stop without a summary. If questions cannot be displayed (for example, `request_user_input` reports no interactive UI), present the round's questions in chat and stop instead of picking answers.
- Do not proceed to a spec, plan, or implementation after the summary, even if other tools are available.

## Interview

Before asking, gather relevant facts. Finding **facts** is your job, never the user's: inspect relevant code, docs, tests, or earlier conversation when available, and treat settled facts and prior user decisions as resolved rather than questions.

Map the remaining open decisions as a **design tree**, where each decision branches into the decisions that hang off it. Work the tree in **rounds**:
- Each round asks the whole **frontier** — every material decision whose prerequisites are already settled. Never include a question in a round if its answer depends on another question still open in that same round; leave downstream questions for a later round.
- If the user asks for one question at a time, follow that preference.
- Prefer `request_user_input` when available, passing the round's frontier questions in one call (`layout: "sequential"` by default so the user can step and go back cleanly, or `"form"` for a compact group of related fields; keep rounds focused and within the tool's 10-question limit). If `request_user_input` is unavailable, ask the round's numbered questions directly in chat with your recommended answer for each and wait for the reply.
- Pick the best field type for each decision:
  - `select` for a concrete mutually exclusive choice: offer 2–4 meaningful options with your recommendation first (`recommended: true`) and a short trade-off in each option's `description`. Do not add manual "Other" or "Skip" choices (`allowOther` and `allowSkip` are enabled by default).
  - `multiselect` when choices are not mutually exclusive.
  - `confirm` for a crisp yes/no decision.
  - `text` (with `multiline: true` when helpful) when the underlying goal is unclear before proposing solutions. Never ask for passwords, tokens, or secrets.
- Put a concise 1–4 word label in `badge`, brief evidence or a realistic scenario in `description`, and any conflict or risk in `warning`.
- From the second round onward (once at least one decision is settled), pass `finishLabel: "Finish interview"` so the user can finish early from the panel.

After each round, recompute the design tree: drop branches ruled out by the answers, add material new ones that just unblocked, and never repeat settled questions.
- A written answer is the user's own words; if it asks for clarification instead of deciding, answer briefly and include the decision in the next round.
- If an answer conflicts with an earlier decision or workspace evidence, point out the conflict plainly and ask which should win.
- Treat `"I don't know"` or a skipped question as a real signal: keep the decision open and do not push the user to guess or re-ask unless another decision cannot proceed without it.
- Recognize **ungrillable** questions — decisions that talking cannot settle (such as how an interaction should feel or visual layout taste). Do not keep rephrasing them; call them out as ungrillable, note that a throwaway prototype or concrete draft is needed to decide, and list them under **Open questions**.
- If the scope is too large for one session and rounds are ballooning, suggest splitting the work into smaller pieces to grill separately rather than grinding through low-value questions.
- If the user chooses `"Finish interview"` (or asks to finish early), stop asking and include unreached material questions in the summary.

Stop when the frontier is empty — every material branch visited and nothing left silently assumed. End in chat with:

### Decisions — <short topic>
**Confirmed** — decisions the user chose or wrote, each with a brief rationale.
**Assumptions** — anything inferred without explicit confirmation.
**Open questions** — skipped, deferred, ungrillable (flag as needing a prototype), or unreached material questions; mark implementation blockers **(blocking)**.

Omit empty sections. End with one line noting that this conversation's decisions can be carried straight into a spec or planning step when ready. Do not write that spec or plan.
