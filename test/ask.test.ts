import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { formatResultForModel, runRequest } from "../src/ask.ts";
import { buildRequest, type RequestUserInputParams } from "../src/schema.ts";

const DOWN = "\x1b[B";
const ENTER = "\r";
const ESC = "\x1b";
const TAB = "\t";
const CTRL_ENTER = "\x1b[13;5u";

const theme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
  italic: (text: string) => text,
  underline: (text: string) => text,
  strikethrough: (text: string) => text,
};

interface FakePanel {
  handleInput(data: string): void;
  render(width: number): string[];
}

function openTui(
  params: RequestUserInputParams,
  signal?: AbortSignal,
  { rows = 40, columns = 90 } = {},
) {
  const built = buildRequest(params);
  if (!built.ok) assert.fail(built.error);

  let panel: FakePanel | undefined;
  const ctx = {
    mode: "tui",
    hasUI: true,
    ui: {
      custom(
        factory: (
          tui: unknown,
          t: unknown,
          kb: unknown,
          done: (value: unknown) => void,
        ) => FakePanel,
      ) {
        return new Promise((resolve) => {
          panel = factory(
            { terminal: { rows, columns }, requestRender() {} },
            theme,
            {},
            resolve,
          );
        });
      },
      select() {
        throw new Error("unexpected dialog select in TUI mode");
      },
      input() {
        throw new Error("unexpected dialog input in TUI mode");
      },
      editor() {
        throw new Error("unexpected dialog editor in TUI mode");
      },
    },
  } as unknown as ExtensionContext;

  const pending = runRequest(ctx, built.request, signal);
  const press = (...keys: string[]) => {
    assert.ok(panel, "expected AskPanel to be mounted");
    for (const key of keys) panel.handleInput(key);
  };
  const type = (value: string) => press(...value);
  const screen = () => {
    assert.ok(panel, "expected AskPanel to be mounted");
    return panel.render(columns).join("\n");
  };

  return { request: built.request, pending, press, type, screen };
}

test("select question picks recommended option and formats cleanly for model", async () => {
  const { request, pending, press, screen } = openTui({
    finishLabel: "Finish interview",
    questions: [
      {
        id: "cache",
        type: "select",
        badge: "Cache scope",
        prompt: "Should the cache be per-user or global?",
        description: "Affects isolation across workspaces.",
        options: [
          { label: "Global", description: "Shared across users" },
          {
            label: "Per-user",
            description: "Isolated per home directory",
            recommended: true,
          },
        ],
      },
    ],
  });

  const rendered = screen();
  assert.match(rendered, /Should the cache be per-user or global\?/);
  assert.match(rendered, /Per-user/);
  assert.match(rendered, /Finish interview/);

  // Per-user was moved to index 0 (recommended) and highlighted first.
  press(ENTER);
  const { result, ui } = await pending;
  assert.equal(ui, "panel");
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.values.cache, "Per-user");
  assert.equal(result.meta.cache?.kind, "answered");

  const formatted = formatResultForModel(request, result);
  assert.match(
    formatted,
    /\[cache\] Cache scope: Should the cache be per-user or global\?/,
  );
  assert.match(formatted, /Selected: "Per-user" \(recommended\)/);
});

test("select allowOther preserves verbatim user text", async () => {
  const { request, pending, press, type } = openTui({
    questions: [
      {
        id: "mode",
        type: "select",
        prompt: "Choose rollout mode",
        options: [{ label: "Canary" }, { label: "All at once" }],
      },
    ],
  });

  // Options: 0=Canary, 1=All at once, 2=Type something.
  press(DOWN, DOWN, ENTER);
  type("  Per-repo opt-in  ");
  press(ENTER);

  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.meta.mode?.kind, "other");
  assert.equal(result.meta.mode?.otherText, "  Per-repo opt-in  ");

  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /<<<\n {2}Per-repo opt-in {2}\n>>>/);
});

test("multiselect toggles choices with Space and submits with Enter", async () => {
  const { request, pending, press } = openTui({
    questions: [
      {
        id: "formats",
        type: "multiselect",
        prompt: "Which output formats?",
        options: [
          { label: "JSON", value: "json" },
          { label: "Markdown", value: "md" },
          { label: "YAML", value: "yaml" },
        ],
        allowOther: false,
      },
    ],
  });

  press(" ", DOWN, DOWN, " ", ENTER);
  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.deepEqual(result.values.formats, ["json", "yaml"]);

  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /"JSON" \[value: "json"\], "YAML" \[value: "yaml"\]/);
});

test("confirm question responds to y/n keystrokes", async () => {
  const { request, pending, press } = openTui({
    questions: [
      {
        id: "proceed",
        type: "confirm",
        prompt: "Keep backwards compatibility?",
        yesLabel: "Keep",
        noLabel: "Drop",
      },
    ],
  });

  press("n", ENTER);
  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.values.proceed, false);

  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /Confirmed: Drop \(false\)/);
});

test("text question captures free text in verbatim markers", async () => {
  const { request, pending, press, type } = openTui({
    questions: [
      {
        id: "goal",
        type: "text",
        prompt: "What are you trying to achieve?",
      },
    ],
  });

  type("Unify skill and TUI panel");
  press(ENTER);

  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.values.goal, "Unify skill and TUI panel");

  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /<<<\nUnify skill and TUI panel\n>>>/);
});

test("form layout submits multiple fields together", async () => {
  const { request, pending, press, type } = openTui({
    title: "Preferences",
    layout: "form",
    questions: [
      {
        id: "env",
        type: "select",
        prompt: "Target environment",
        options: [{ label: "Node 22" }, { label: "Bun" }],
      },
      {
        id: "note",
        type: "text",
        prompt: "Notes",
        required: false,
      },
    ],
  });

  // Confirm first field (Node 22), move to text field, type note, submit form.
  press(ENTER);
  type("No extra deps");
  press(CTRL_ENTER);

  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.values.env, "Node 22");
  assert.equal(result.values.note, "No extra deps");

  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /\[env\] Target environment/);
  assert.match(formatted, /\[note\] Notes/);
});

test("finishLabel resolves finished status with unreached items noted", async () => {
  const { request, pending, press } = openTui({
    finishLabel: "Finish interview",
    questions: [
      {
        id: "q1",
        type: "select",
        prompt: "First decision",
        options: [{ label: "A" }],
        allowOther: false,
      },
      {
        id: "q2",
        type: "text",
        prompt: "Second decision",
      },
    ],
  });

  // Screen 1 options: 0=A, 1=Skip, 2=Finish interview
  press(DOWN, DOWN, ENTER);

  const { result } = await pending;
  assert.equal(result.status, "finished");
  const formatted = formatResultForModel(request, result);
  assert.match(formatted, /Unreached/);
  assert.match(formatted, /Finish interview/);
});

test("Esc confirms cancel before cancelling and second Esc resumes", async () => {
  const { pending, press, screen } = openTui({
    questions: [
      {
        type: "confirm",
        prompt: "Continue?",
      },
    ],
  });

  press(ESC);
  assert.match(screen(), /Cancel|Discard|Stop/i);
  // Second Esc dismisses confirmation and stays in panel.
  press(ESC);
  // Now confirm cancel with Esc -> Enter.
  press(ESC, ENTER);

  const { result } = await pending;
  assert.deepEqual(result, { status: "cancelled", reason: "user" });
});

test("AbortSignal cancels with aborted reason", async () => {
  const controller = new AbortController();
  const { pending } = openTui(
    {
      questions: [{ type: "confirm", prompt: "Wait?" }],
    },
    controller.signal,
  );
  controller.abort();
  const { result } = await pending;
  assert.deepEqual(result, { status: "cancelled", reason: "aborted" });
});

test("headless mode (hasUI: false) reports no-ui without guessing", async () => {
  const built = buildRequest({
    questions: [{ type: "confirm", prompt: "Proceed?" }],
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const ctx = {
    mode: "print",
    hasUI: false,
    ui: {},
  } as unknown as ExtensionContext;

  const { result, ui } = await runRequest(ctx, built.request);
  assert.equal(ui, undefined);
  assert.deepEqual(result, { status: "cancelled", reason: "no-ui" });

  const formatted = formatResultForModel(built.request, result);
  assert.match(formatted, /Do not pick an answer/);
});

test("RPC mode falls back to native Pi dialogs and respects skip/finish", async () => {
  const built = buildRequest({
    finishLabel: "Finish interview",
    questions: [
      {
        id: "choice",
        type: "select",
        prompt: "Pick one",
        options: [{ label: "Alpha", recommended: true }, { label: "Beta" }],
      },
    ],
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const seenOptions: string[][] = [];
  const ctx = {
    mode: "rpc",
    hasUI: true,
    ui: {
      select: async (_title: string, options: string[]) => {
        seenOptions.push(options);
        return options.find((item) => item === "Skip");
      },
      input: async () => undefined,
      editor: async () => undefined,
      confirm: async () => true,
    },
  } as unknown as ExtensionContext;

  const { result, ui } = await runRequest(ctx, built.request);
  assert.equal(ui, "dialog");
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.meta.choice?.kind, "skipped");
  assert.ok(seenOptions[0]?.includes("Finish interview"));

  const formatted = formatResultForModel(built.request, result);
  assert.match(formatted, /Skipped \(left unresolved\)/);
});

test("TAB navigation works cleanly in form layout without breaking focus", async () => {
  const { pending, press } = openTui({
    layout: "form",
    questions: [
      {
        id: "c1",
        type: "confirm",
        prompt: "First?",
      },
      {
        id: "c2",
        type: "confirm",
        prompt: "Second?",
      },
    ],
  });

  press("y", TAB, "n", CTRL_ENTER);
  const { result } = await pending;
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.equal(result.values.c1, true);
  assert.equal(result.values.c2, false);
});
