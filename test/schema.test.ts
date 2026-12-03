import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRequest, type RequestUserInputParams } from "../src/schema.ts";

test("normalizes select options with splitRecommended and moves recommended first", () => {
  const built = buildRequest({
    questions: [
      {
        type: "select",
        prompt: "  Which storage layer?  ",
        badge: "Storage",
        options: [
          { label: "SQLite", description: "Single local file" },
          { label: "PostgreSQL (Recommended)", description: "Shared cluster" },
        ],
      },
    ],
  });

  assert.equal(built.ok, true);
  if (!built.ok) return;

  assert.equal(built.request.layout, "sequential");
  assert.equal(built.request.allowSkip, true);
  assert.deepEqual(built.request.questionSet.fieldOrder, ["q1"]);

  const field = built.request.questionSet.fields.q1;
  assert.ok(field && field.kind === "select");
  assert.equal(field.prompt, "Which storage layer?");
  assert.equal(field.badge, "Storage");
  assert.equal(field.allowOther, true);
  assert.deepEqual(
    field.options.map((o) => ({
      value: o.value,
      label: o.label,
      recommended: o.recommended ?? false,
    })),
    [
      { value: "PostgreSQL", label: "PostgreSQL", recommended: true },
      { value: "SQLite", label: "SQLite", recommended: false },
    ],
  );
});

test("supports multiselect, confirm, and multiline text without secret", () => {
  const built = buildRequest({
    title: "Setup",
    layout: "form",
    allowSkip: false,
    finishLabel: "Finish interview",
    questions: [
      {
        id: "targets",
        type: "multiselect",
        prompt: "Which targets?",
        options: [
          { label: "TUI", value: "tui" },
          { label: "RPC", value: "rpc" },
        ],
        minSelections: 1,
        maxSelections: 2,
        allowOther: false,
      },
      {
        id: "strict",
        type: "confirm",
        prompt: "Enable strict mode?",
        yesLabel: "Enable",
        noLabel: "Disable",
      },
      {
        id: "notes",
        type: "text",
        prompt: "Any extra constraints?",
        multiline: true,
        required: false,
        placeholder: "Write details...",
      },
    ],
  });

  assert.equal(built.ok, true);
  if (!built.ok) return;

  assert.equal(built.request.title, "Setup");
  assert.equal(built.request.layout, "form");
  assert.equal(built.request.allowSkip, false);
  assert.equal(built.request.finishLabel, "Finish interview");
  assert.deepEqual(built.request.questionSet.fieldOrder, [
    "targets",
    "strict",
    "notes",
  ]);

  const targets = built.request.questionSet.fields.targets;
  assert.ok(targets && targets.kind === "multiselect");
  assert.equal(targets.allowOther, false);
  assert.equal(targets.minSelections, 1);
  assert.equal(targets.maxSelections, 2);

  const strict = built.request.questionSet.fields.strict;
  assert.ok(strict && strict.kind === "confirm");
  assert.equal(strict.yesLabel, "Enable");
  assert.equal(strict.noLabel, "Disable");

  const notes = built.request.questionSet.fields.notes;
  assert.ok(notes && notes.kind === "text");
  assert.equal(notes.multiline, true);
  assert.equal(notes.required, false);
  assert.equal(notes.secret, undefined);
});

test("deduplicates repeated question ids and option values cleanly", () => {
  const built = buildRequest({
    questions: [
      {
        id: "scope",
        type: "select",
        prompt: "First scope?",
        options: [{ label: "Local" }, { label: "Local" }],
      },
      {
        id: "scope",
        type: "confirm",
        prompt: "Second scope?",
      },
    ],
  });

  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.deepEqual(built.request.questionSet.fieldOrder, ["scope", "scope_2"]);
  const first = built.request.questionSet.fields.scope;
  assert.ok(first && first.kind === "select");
  assert.deepEqual(
    first.options.map((o) => o.value),
    ["Local", "Local_2"],
  );
});

test("rejects invalid question inputs with clear error messages", () => {
  const cases: {
    name: string;
    params: RequestUserInputParams;
    match: RegExp;
  }[] = [
    {
      name: "empty questions",
      params: { questions: [] },
      match: /at least one question/i,
    },
    {
      name: "blank prompt",
      params: { questions: [{ type: "text", prompt: "   " }] },
      match: /non-empty prompt/i,
    },
    {
      name: "select without options",
      params: {
        questions: [{ type: "select", prompt: "Pick one", options: [] }],
      },
      match: /at least one non-empty option/i,
    },
    {
      name: "multiselect minSelections > maxSelections",
      params: {
        questions: [
          {
            type: "multiselect",
            prompt: "Pick some",
            options: [{ label: "A" }, { label: "B" }],
            minSelections: 3,
            maxSelections: 2,
          },
        ],
      },
      match: /cannot exceed maxSelections/i,
    },
    {
      name: "multiselect minSelections > available choices",
      params: {
        questions: [
          {
            type: "multiselect",
            prompt: "Pick some",
            options: [{ label: "A" }],
            allowOther: false,
            minSelections: 2,
          },
        ],
      },
      match: /exceeds available choices/i,
    },
  ];

  for (const item of cases) {
    const built = buildRequest(item.params);
    assert.equal(built.ok, false, `expected failure for ${item.name}`);
    if (!built.ok) assert.match(built.error, item.match);
  }
});

test("ignores any extra secret property on text input at runtime", () => {
  const params = {
    questions: [
      {
        type: "text" as const,
        prompt: "Token?",
        secret: true,
      },
    ],
  } as unknown as RequestUserInputParams;
  const built = buildRequest(params);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  const field = built.request.questionSet.fields.q1;
  assert.ok(field && field.kind === "text");
  assert.equal(field.secret, undefined);
});
