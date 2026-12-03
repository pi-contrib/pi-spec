import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import piSpec from "../src/index.ts";
import { ASK_TOOL, type RequestUserInputParams } from "../src/schema.ts";

interface RegisteredTool {
  name: string;
  exposure?: string;
  defaultActive?: boolean;
  executionMode?: string;
  execute(
    toolCallId: string,
    params: RequestUserInputParams,
    signal: AbortSignal | undefined,
    onUpdate: unknown,
    ctx: unknown,
  ): Promise<{
    content: { type: string; text: string }[];
    details?: Record<string, unknown>;
    isError?: boolean;
    terminate?: boolean;
  }>;
  renderCall?(
    args: Partial<RequestUserInputParams>,
    theme: FakeTheme,
  ): { render(width: number): string[] };
  renderResult?(
    result: {
      content: { type: string; text: string }[];
      details?: Record<string, unknown>;
    },
    options: { expanded: boolean },
    theme: FakeTheme,
  ): { render(width: number): string[] };
}

interface FakeTheme {
  fg(color: string, text: string): string;
  bg(color: string, text: string): string;
  bold(text: string): string;
  italic(text: string): string;
  underline(text: string): string;
  strikethrough(text: string): string;
}

const theme: FakeTheme = {
  fg: (_c, t) => t,
  bg: (_c, t) => t,
  bold: (t) => t,
  italic: (t) => t,
  underline: (t) => t,
  strikethrough: (t) => t,
};

function setupExtension() {
  const tools = new Map<string, RegisteredTool>();
  const commands: string[] = [];
  const events: string[] = [];

  const pi = {
    registerTool(tool: RegisteredTool) {
      tools.set(tool.name, tool);
    },
    registerCommand(name: string) {
      commands.push(name);
    },
    on(event: string) {
      events.push(event);
      return () => {};
    },
  };

  piSpec(pi as unknown as ExtensionAPI);
  const tool = tools.get(ASK_TOOL);
  assert.ok(tool, "expected request_user_input to be registered");
  return { tool, tools, commands, events };
}

function scriptedTuiContext(keys: string[]) {
  return {
    mode: "tui",
    hasUI: true,
    ui: {
      custom(
        factory: (
          tui: unknown,
          t: unknown,
          kb: unknown,
          done: (value: unknown) => void,
        ) => { handleInput(key: string): void },
      ) {
        return new Promise((resolve) => {
          const panel = factory(
            { terminal: { rows: 40, columns: 90 }, requestRender() {} },
            theme,
            {},
            resolve,
          );
          queueMicrotask(() => {
            for (const key of keys) panel.handleInput(key);
          });
        });
      },
    },
  };
}

test("registers only the always-active request_user_input tool with no commands or hooks", () => {
  const { tool, tools, commands, events } = setupExtension();
  assert.equal(tools.size, 1);
  assert.deepEqual(commands, []);
  assert.deepEqual(events, []);
  assert.equal(tool.exposure, "model-only");
  assert.notEqual(tool.defaultActive, false);
  assert.equal(tool.executionMode, "sequential");
});

test("execute returns isError on invalid parameters", async () => {
  const { tool } = setupExtension();
  const res = await tool.execute(
    "call-1",
    { questions: [{ type: "select", prompt: "Pick", options: [] }] },
    undefined,
    undefined,
    { mode: "print", hasUI: false, ui: {} },
  );
  assert.equal(res.isError, true);
  assert.equal(res.details?.status, "invalid");
  assert.match(res.content[0]?.text ?? "", /at least one non-empty option/i);
});

test("execute sets terminate: true on user cancel, but not on no-ui", async () => {
  const { tool } = setupExtension();

  const cancelled = await tool.execute(
    "call-cancel",
    { questions: [{ type: "confirm", prompt: "Proceed?" }] },
    undefined,
    undefined,
    scriptedTuiContext(["\x1b", "\r"]),
  );
  assert.equal(cancelled.terminate, true);
  assert.equal(cancelled.details?.status, "cancelled");
  assert.match(cancelled.content[0]?.text ?? "", /cancelled/i);

  const noUi = await tool.execute(
    "call-noui",
    { questions: [{ type: "confirm", prompt: "Proceed?" }] },
    undefined,
    undefined,
    { mode: "print", hasUI: false, ui: {} },
  );
  assert.notEqual(noUi.terminate, true);
  assert.equal(noUi.details?.status, "unavailable");
  assert.match(noUi.content[0]?.text ?? "", /Do not pick an answer/);
});

test("execute completes multi-question form and renders call & results", async () => {
  const { tool } = setupExtension();
  const params: RequestUserInputParams = {
    title: "API choices",
    layout: "form",
    questions: [
      {
        id: "style",
        type: "select",
        badge: "Style",
        prompt: "Choose API style",
        options: [{ label: "REST", recommended: true }, { label: "GraphQL" }],
      },
      {
        id: "auth",
        type: "confirm",
        badge: "Auth",
        prompt: "Require auth?",
      },
    ],
  };

  // Enter confirms REST (moves focus to Auth), 'y' sets Auth=true, Ctrl+Enter submits form.
  const res = await tool.execute(
    "call-form",
    params,
    undefined,
    undefined,
    scriptedTuiContext(["\r", "y", "\x1b[13;5u"]),
  );

  assert.notEqual(res.isError, true);
  assert.notEqual(res.terminate, true);
  assert.equal(res.details?.status, "completed");
  assert.match(res.content[0]?.text ?? "", /Selected: "REST" \(recommended\)/);
  assert.match(res.content[0]?.text ?? "", /Confirmed: Yes \(true\)/);

  const callText = tool.renderCall?.(params, theme).render(90).join("\n") ?? "";
  assert.match(callText, /request_user_input/);
  assert.match(callText, /API choices/);
  assert.match(callText, /\(\+1 more\)/);

  const collapsed =
    tool
      .renderResult?.(res, { expanded: false }, theme)
      .render(90)
      .join("\n") ?? "";
  assert.match(collapsed, /2 answered/);
  assert.match(collapsed, /via panel/);

  const expanded =
    tool.renderResult?.(res, { expanded: true }, theme).render(90).join("\n") ??
    "";
  assert.match(expanded, /Style:/);
  assert.match(expanded, /REST/);
  assert.match(expanded, /Auth:/);
  assert.match(expanded, /Yes/);
});

test("package manifest exports the extension and skills with valid SKILL.md frontmatter", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
    name?: string;
    pi?: { extensions?: string[]; skills?: string[] };
    files?: string[];
  };

  assert.equal(manifest.name, "@pi-contrib/pi-spec");
  assert.deepEqual(manifest.pi, {
    extensions: ["./src/index.ts"],
    skills: ["./skills/grill-me", "./skills/plan", "./skills/implement"],
  });
  assert.ok(manifest.files?.includes("src/*.ts"));

  for (const name of ["grill-me", "plan", "implement"]) {
    const path = `skills/${name}/SKILL.md`;
    assert.ok(manifest.files?.includes(path), `expected ${path} in files`);
    const skill = readFileSync(path, "utf8");
    assert.match(
      skill,
      new RegExp(
        `^---\\nname: ${name}\\ndescription: .+\\ndisable-model-invocation: true\\n---\\n`,
      ),
    );
    assert.match(skill, /request_user_input/);
  }

  const planSkill = readFileSync("skills/plan/SKILL.md", "utf8");
  assert.match(planSkill, /read-only/i);
  assert.match(planSkill, /test seams?/i);
  assert.match(planSkill, /\*\*Verify:\*\*/);
  assert.match(planSkill, /\(blocking\)/);
  assert.match(planSkill, /separate request/i);
  assert.match(planSkill, /\/skill:implement/);

  const implementSkill = readFileSync("skills/implement/SKILL.md", "utf8");
  assert.match(implementSkill, /sequential/i);
  assert.match(implementSkill, /uncommitted changes/i);
  assert.match(implementSkill, /\*\*Verify:\*\*/);
  assert.match(implementSkill, /git diff/);
  assert.match(implementSkill, /### Implemented/);
});
