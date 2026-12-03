---
name: implement
description: Execute a settled implementation plan sequentially in the current workspace, resolving blockers via request_user_input, verifying each step, auditing the final diff, and reporting exact results.
disable-model-invocation: true
---

# Implement — sequential plan execution

Use the concrete plan already settled in this conversation (for example, from `/skill:plan`) as the source of truth.
- If text follows `/skill:implement` and a chat plan exists, treat that text as scope constraints or overrides on the plan (such as `"only steps 1–2"` or `"skip docs"`).
- If no chat plan exists, accept a plan file path or concrete inline plan passed after `/skill:implement`.
- If no concrete plan is available in the conversation or invocation, say so, suggest running `/skill:plan` first, and stop. Do not invent a plan.

## Boundaries

- Execute directly and sequentially in the current workspace. Do not spawn subagents or create git branches, worktrees, commits, pull requests, tickets, or external spec artifacts unless explicitly requested.
- Preserve existing uncommitted changes unless they conflict with the plan. Never revert or overwrite unrelated user edits.
- Do not decide material trade-offs on the user's behalf, and never treat silence, cancellation, or an unavailable question UI as approval. If the user cancels `request_user_input`, stop cleanly. If `request_user_input` reports no interactive UI, state the blocking questions in chat and stop instead of guessing.
- Ask for confirmation via `request_user_input` before taking unplanned high-impact actions (such as installing or upgrading dependencies, deleting files, editing CI/config outside the plan, or running destructive commands).

## Pre-flight check

Before editing any file:
1. Read the full plan: confirmed decisions, ordered steps, target files/symbols, test seams, verification commands, assumptions, and open questions.
2. Inspect the target files and current workspace state (`git status` / `git diff`) to ground yourself in the live codebase.
3. Follow the plan's listed **Assumptions** unless workspace evidence contradicts them.
4. Check for blockers: unresolved **(blocking)** open questions, material conflicts between the plan and current code or existing edits, or missing prerequisites.
   - If any blockers exist, resolve them in one `request_user_input` call (`layout: "sequential"` by default, `select` with 2–4 concrete options and your recommendation first with `recommended: true`, or `confirm`/`text` as appropriate; put codebase evidence in `description` and risks in `warning`). If `request_user_input` is unavailable, list the blockers in chat with your recommendation and stop.
   - Do not begin editing until all pre-flight blockers are resolved.

## Execution & verification

Work through the plan's ordered steps sequentially, dependencies first:
1. Re-read any file you are about to modify if you have not already read its current contents.
2. Apply minimal, focused edits for the current step. If implementation reveals a small, necessary, non-blocking adjustment (such as a missing import, type export, or test fixture update), make the minimal fix and record it as a deviation. If a discovery changes the architecture, public contract, or scope, stop and resolve it via `request_user_input` before continuing.
3. Follow the plan's test seams and add focused tests for behavioral changes where meaningful.
4. Run the step's **Verify:** check right after completing the step. Fix failures caused by your changes; report pre-existing or unrelated failures clearly without expanding scope to fix them.
5. If a mid-flight blocker or unfixable failure stops progress after earlier steps already modified files, keep the completed edits in place, stop, and report exactly what is done, what remains, and the failure details.

## Final audit & report

After completing all steps:
1. Run the plan's full verification suite (typecheck, lint, tests, and build/pack checks as applicable). Never claim a check passed unless you actually ran it after your final edit and observed it succeed.
2. Audit your diff (`git status` and `git diff`) against every item in the plan to confirm nothing was missed, no unintended edits or stray files remain, and existing user edits were preserved.

End in chat with:

### Implemented — <short topic>

- **Changes** — concise list of files created, modified, or deleted and what changed.
- **Deviations** — minimal unplanned adjustments made during execution (and why).
- **Verification** — exact commands run and their observed results (distinguishing passed, failed, skipped, or unrelated pre-existing failures).
- **Follow-ups** — remaining steps, unresolved blockers, or manual checks still needed.

Omit empty sections (for example, omit **Deviations** or **Follow-ups** when there are none). Note that changes are left uncommitted in the working tree for review.
