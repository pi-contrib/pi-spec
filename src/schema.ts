import {
  type AnyField,
  type AskLayout,
  defineQuestions,
  type QuestionSchema,
  type QuestionSet,
  question,
  type SelectOption,
  splitRecommended,
} from "@pi-contrib/pi-tui";
import { type Static, Type } from "typebox";

export const ASK_TOOL = "request_user_input";

export type QuestionType = "select" | "multiselect" | "confirm" | "text";
export type ToolLayout = Extract<AskLayout, "sequential" | "form">;

const optionSchema = Type.Object({
  label: Type.String({
    description: "Short choice label.",
  }),
  value: Type.Optional(
    Type.String({
      description: "Optional machine value; defaults to the normalized label.",
    }),
  ),
  description: Type.Optional(
    Type.String({
      description: "Short trade-off or detail shown while highlighted.",
    }),
  ),
  recommended: Type.Optional(
    Type.Boolean({
      description: "Mark this choice as recommended.",
    }),
  ),
});

const questionItemSchema = Type.Object({
  id: Type.Optional(
    Type.String({
      description:
        "Short unique key for this question (defaults to q1, q2, ...).",
    }),
  ),
  type: Type.Union(
    [
      Type.Literal("select"),
      Type.Literal("multiselect"),
      Type.Literal("confirm"),
      Type.Literal("text"),
    ],
    {
      description:
        "Field type: select (one option), multiselect (many options), confirm (yes/no), or text (free text).",
    },
  ),
  prompt: Type.String({
    description: "The question to ask the user.",
  }),
  badge: Type.Optional(
    Type.String({
      description: "Short 1–4 word label/header for this question.",
    }),
  ),
  description: Type.Optional(
    Type.String({
      description: "Short context, evidence, or realistic scenario.",
    }),
  ),
  warning: Type.Optional(
    Type.String({
      description: "Optional caution or conflict note shown with the question.",
    }),
  ),
  required: Type.Optional(
    Type.Boolean({
      description: "Default true. Set false to allow an empty answer.",
    }),
  ),
  allowSkip: Type.Optional(
    Type.Boolean({
      description: "Overrides top-level allowSkip for this question.",
    }),
  ),
  options: Type.Optional(
    Type.Array(optionSchema, {
      maxItems: 12,
      description:
        "Choices for select or multiselect. Do not add manual Other or Skip choices.",
    }),
  ),
  allowOther: Type.Optional(
    Type.Boolean({
      description:
        "Allow a custom written answer on select/multiselect (default true).",
    }),
  ),
  otherLabel: Type.Optional(
    Type.String({
      description: "Custom label for the Other option.",
    }),
  ),
  otherPlaceholder: Type.Optional(
    Type.String({
      description: "Placeholder shown inside the inline Other input.",
    }),
  ),
  minSelections: Type.Optional(
    Type.Integer({
      minimum: 0,
      description: "Minimum selections required on multiselect.",
    }),
  ),
  maxSelections: Type.Optional(
    Type.Integer({
      minimum: 1,
      description: "Maximum selections allowed on multiselect.",
    }),
  ),
  yesLabel: Type.Optional(
    Type.String({
      description: "Custom affirmative label for confirm (default Yes).",
    }),
  ),
  noLabel: Type.Optional(
    Type.String({
      description: "Custom negative label for confirm (default No).",
    }),
  ),
  multiline: Type.Optional(
    Type.Boolean({
      description: "Use a multiline editor on text questions (default false).",
    }),
  ),
  placeholder: Type.Optional(
    Type.String({
      description: "Placeholder text shown in text inputs.",
    }),
  ),
});

export const requestUserInputParameters = Type.Object({
  title: Type.Optional(
    Type.String({
      description: "Optional panel or dialog header.",
    }),
  ),
  description: Type.Optional(
    Type.String({
      description: "Optional subtitle beneath the header.",
    }),
  ),
  layout: Type.Optional(
    Type.Union([Type.Literal("sequential"), Type.Literal("form")], {
      description:
        'Presentation layout: "sequential" (one question per screen, default) or "form" (all questions on one screen).',
    }),
  ),
  allowSkip: Type.Optional(
    Type.Boolean({
      description: "Allow skipping questions by default (default true).",
    }),
  ),
  skipLabel: Type.Optional(
    Type.String({
      description: 'Custom label for the skip action (default "Skip").',
    }),
  ),
  finishLabel: Type.Optional(
    Type.String({
      description:
        'Optional early-finish action label (e.g. "Finish interview").',
    }),
  ),
  questions: Type.Array(questionItemSchema, {
    minItems: 1,
    maxItems: 10,
    description: "One or more questions to ask the user.",
  }),
});

export type RequestUserInputParams = Static<typeof requestUserInputParameters>;
export type QuestionItemParam = RequestUserInputParams["questions"][number];

export interface NormalizedOption {
  value: string;
  label: string;
  description?: string;
  recommended: boolean;
}

export interface NormalizedField {
  id: string;
  type: QuestionType;
  prompt: string;
  badge?: string;
  description?: string;
  warning?: string;
  options: NormalizedOption[];
  yesLabel: string;
  noLabel: string;
  multiline: boolean;
}

export interface NormalizedRequest {
  questionSet: QuestionSet<QuestionSchema>;
  fields: NormalizedField[];
  layout: ToolLayout;
  title?: string;
  description?: string;
  allowSkip: boolean;
  skipLabel?: string;
  finishLabel?: string;
}

export type BuildRequestResult =
  | { ok: true; request: NormalizedRequest }
  | { ok: false; error: string };

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function uniqueKey(
  raw: string | undefined,
  fallback: string,
  used: Set<string>,
): string {
  const base = clean(raw) ?? fallback;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  const key = `${base}_${suffix}`;
  used.add(key);
  return key;
}

function normalizeOptions(
  rawOptions: QuestionItemParam["options"],
  moveRecommendedFirst: boolean,
): NormalizedOption[] {
  const seenValues = new Set<string>();
  const normalized: NormalizedOption[] = [];

  for (const raw of rawOptions ?? []) {
    const parsed = splitRecommended(raw.label);
    if (!parsed.label) continue;
    const baseValue = clean(raw.value) ?? parsed.label;
    let value = baseValue;
    if (seenValues.has(value)) {
      let suffix = 2;
      while (seenValues.has(`${baseValue}_${suffix}`)) {
        suffix += 1;
      }
      value = `${baseValue}_${suffix}`;
    }
    seenValues.add(value);
    const description = clean(raw.description);
    normalized.push({
      value,
      label: parsed.label,
      ...(description ? { description } : {}),
      recommended: raw.recommended === true || parsed.recommended,
    });
  }

  if (moveRecommendedFirst) {
    const recIndex = normalized.findIndex((option) => option.recommended);
    if (recIndex > 0) {
      const [recommended] = normalized.splice(recIndex, 1);
      if (recommended) normalized.unshift(recommended);
    }
  }

  return normalized;
}

function toSelectOptions(options: NormalizedOption[]): SelectOption<string>[] {
  return options.map((option) => ({
    value: option.value,
    label: option.label,
    ...(option.description ? { description: option.description } : {}),
    ...(option.recommended ? { recommended: true } : {}),
  }));
}

export function buildRequest(
  params: RequestUserInputParams,
): BuildRequestResult {
  if (!Array.isArray(params.questions) || params.questions.length === 0) {
    return {
      ok: false,
      error: "request_user_input requires at least one question.",
    };
  }

  const usedIds = new Set<string>();
  const entries: [string, AnyField][] = [];
  const fields: NormalizedField[] = [];

  for (const [index, item] of params.questions.entries()) {
    const id = uniqueKey(item.id, `q${index + 1}`, usedIds);
    const prompt = clean(item.prompt);
    if (!prompt) {
      return {
        ok: false,
        error: `Question "${id}" must have a non-empty prompt.`,
      };
    }

    const badge = clean(item.badge);
    const description = clean(item.description);
    const warning = clean(item.warning);
    const common = {
      prompt,
      ...(badge ? { badge } : {}),
      ...(description ? { description } : {}),
      ...(warning ? { warning } : {}),
      ...(item.required !== undefined ? { required: item.required } : {}),
      ...(item.allowSkip !== undefined ? { allowSkip: item.allowSkip } : {}),
    };

    switch (item.type) {
      case "select": {
        const options = normalizeOptions(item.options, true);
        if (options.length === 0) {
          return {
            ok: false,
            error: `Question "${id}" (select) must include at least one non-empty option, or use type "text" for free-text input.`,
          };
        }
        const allowOther = item.allowOther ?? true;
        const otherLabel = clean(item.otherLabel);
        const otherPlaceholder = clean(item.otherPlaceholder);
        entries.push([
          id,
          question.select({
            ...common,
            options: toSelectOptions(options),
            allowOther,
            ...(otherLabel ? { otherLabel } : {}),
            ...(otherPlaceholder ? { otherPlaceholder } : {}),
          }),
        ]);
        fields.push({
          id,
          type: "select",
          prompt,
          ...(badge ? { badge } : {}),
          ...(description ? { description } : {}),
          ...(warning ? { warning } : {}),
          options,
          yesLabel: "Yes",
          noLabel: "No",
          multiline: false,
        });
        break;
      }

      case "multiselect": {
        const options = normalizeOptions(item.options, false);
        if (options.length === 0) {
          return {
            ok: false,
            error: `Question "${id}" (multiselect) must include at least one non-empty option, or use type "text" for free-text input.`,
          };
        }
        const allowOther = item.allowOther ?? true;
        const min = item.minSelections;
        const max = item.maxSelections;
        if (min !== undefined && (!Number.isInteger(min) || min < 0)) {
          return {
            ok: false,
            error: `Question "${id}": minSelections must be a non-negative integer.`,
          };
        }
        if (max !== undefined && (!Number.isInteger(max) || max < 1)) {
          return {
            ok: false,
            error: `Question "${id}": maxSelections must be a positive integer.`,
          };
        }
        if (min !== undefined && max !== undefined && min > max) {
          return {
            ok: false,
            error: `Question "${id}": minSelections (${min}) cannot exceed maxSelections (${max}).`,
          };
        }
        const maxPossible = options.length + (allowOther ? 1 : 0);
        if (min !== undefined && min > maxPossible) {
          return {
            ok: false,
            error: `Question "${id}": minSelections (${min}) exceeds available choices (${maxPossible}).`,
          };
        }

        const otherLabel = clean(item.otherLabel);
        const otherPlaceholder = clean(item.otherPlaceholder);
        entries.push([
          id,
          question.multiselect({
            ...common,
            options: toSelectOptions(options),
            allowOther,
            ...(otherLabel ? { otherLabel } : {}),
            ...(otherPlaceholder ? { otherPlaceholder } : {}),
            ...(min !== undefined ? { minSelections: min } : {}),
            ...(max !== undefined ? { maxSelections: max } : {}),
          }),
        ]);
        fields.push({
          id,
          type: "multiselect",
          prompt,
          ...(badge ? { badge } : {}),
          ...(description ? { description } : {}),
          ...(warning ? { warning } : {}),
          options,
          yesLabel: "Yes",
          noLabel: "No",
          multiline: false,
        });
        break;
      }

      case "confirm": {
        const yesLabel = clean(item.yesLabel);
        const noLabel = clean(item.noLabel);
        entries.push([
          id,
          question.confirm({
            ...common,
            ...(yesLabel ? { yesLabel } : {}),
            ...(noLabel ? { noLabel } : {}),
          }),
        ]);
        fields.push({
          id,
          type: "confirm",
          prompt,
          ...(badge ? { badge } : {}),
          ...(description ? { description } : {}),
          ...(warning ? { warning } : {}),
          options: [],
          yesLabel: yesLabel ?? "Yes",
          noLabel: noLabel ?? "No",
          multiline: false,
        });
        break;
      }

      case "text": {
        const multiline = item.multiline === true;
        const placeholder = clean(item.placeholder);
        // `secret` is intentionally never forwarded so masked values cannot enter tool transcripts.
        entries.push([
          id,
          question.text({
            ...common,
            multiline,
            ...(placeholder ? { placeholder } : {}),
          }),
        ]);
        fields.push({
          id,
          type: "text",
          prompt,
          ...(badge ? { badge } : {}),
          ...(description ? { description } : {}),
          ...(warning ? { warning } : {}),
          options: [],
          yesLabel: "Yes",
          noLabel: "No",
          multiline,
        });
        break;
      }
    }
  }

  const title = clean(params.title);
  const description = clean(params.description);
  const skipLabel = clean(params.skipLabel);
  const finishLabel = clean(params.finishLabel);

  return {
    ok: true,
    request: {
      questionSet: defineQuestions(Object.fromEntries(entries)),
      fields,
      layout: params.layout === "form" ? "form" : "sequential",
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      allowSkip: params.allowSkip ?? true,
      ...(skipLabel ? { skipLabel } : {}),
      ...(finishLabel ? { finishLabel } : {}),
    },
  };
}
