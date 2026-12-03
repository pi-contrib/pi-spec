import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  type AskResult,
  askQuestions,
  type FieldMeta,
} from "@pi-contrib/pi-tui";
import type { NormalizedField, NormalizedRequest } from "./schema.ts";

export type PromptUi = "panel" | "dialog";

export type GenericAskResult = AskResult<
  Record<string, unknown>,
  Record<string, FieldMeta>
>;

export interface RunRequestResult {
  result: GenericAskResult;
  ui?: PromptUi;
}

export async function runRequest(
  ctx: ExtensionContext,
  request: NormalizedRequest,
  signal?: AbortSignal,
): Promise<RunRequestResult> {
  const ui: PromptUi | undefined = ctx.hasUI
    ? ctx.mode === "tui" && typeof ctx.ui.custom === "function"
      ? "panel"
      : "dialog"
    : undefined;

  const blockedMessage =
    request.title ?? request.fields[0]?.badge ?? "Waiting for user input";

  const result = (await askQuestions(ctx, request.questionSet, {
    layout: request.layout,
    ...(request.title ? { title: request.title } : {}),
    ...(request.description ? { description: request.description } : {}),
    allowSkip: request.allowSkip,
    ...(request.skipLabel ? { skipLabel: request.skipLabel } : {}),
    ...(request.finishLabel ? { finishLabel: request.finishLabel } : {}),
    confirmCancel: true,
    blockedMessage,
    ...(signal ? { signal } : {}),
  })) as GenericAskResult;

  return { result, ui };
}

function quoteVerbatim(text: string): string {
  return ["<<<", text, ">>>"].join("\n");
}

function formatOptionChoice(field: NormalizedField, rawValue: string): string {
  const option = field.options.find((item) => item.value === rawValue);
  if (!option) return `"${rawValue}"`;
  const rec = option.recommended ? " (recommended)" : "";
  const valueNote =
    option.value !== option.label ? ` [value: "${option.value}"]` : "";
  return `"${option.label}"${valueNote}${rec}`;
}

function formatFieldEntry(
  field: NormalizedField,
  value: unknown,
  meta: FieldMeta | undefined,
): string {
  const heading = field.badge
    ? `[${field.id}] ${field.badge}: ${field.prompt}`
    : `[${field.id}] ${field.prompt}`;

  if (!meta || meta.kind === "unreached" || meta.kind === "hidden") {
    return `${heading}\nUnreached (the user finished before answering this question).`;
  }

  if (meta.kind === "skipped") {
    return `${heading}\nSkipped (left unresolved).`;
  }

  if (meta.kind === "other") {
    const lines = [heading];
    if (
      field.type === "multiselect" &&
      meta.selected &&
      meta.selected.length > 0
    ) {
      const picked = meta.selected.map((v) => formatOptionChoice(field, v));
      lines.push(`Selected: ${picked.join(", ")}`);
    }
    const text = meta.otherText ?? (typeof value === "string" ? value : "");
    lines.push(
      "Custom answer (verbatim between the markers):",
      quoteVerbatim(text),
    );
    return lines.join("\n");
  }

  switch (field.type) {
    case "select": {
      const raw =
        meta.selected?.[0] ?? (typeof value === "string" ? value : undefined);
      if (raw === undefined) return `${heading}\nSelected: (none)`;
      return `${heading}\nSelected: ${formatOptionChoice(field, raw)}`;
    }

    case "multiselect": {
      const selected =
        meta.selected ??
        (Array.isArray(value)
          ? value.filter((item): item is string => typeof item === "string")
          : []);
      if (selected.length === 0) return `${heading}\nSelected: (none)`;
      const formatted = selected.map((v) => formatOptionChoice(field, v));
      return `${heading}\nSelected: ${formatted.join(", ")}`;
    }

    case "confirm": {
      const confirmed = Boolean(value);
      const label = confirmed ? field.yesLabel : field.noLabel;
      return `${heading}\nConfirmed: ${label} (${confirmed})`;
    }

    case "text": {
      const text = typeof value === "string" ? value : "";
      if (!text) return `${heading}\nAnswer: (empty)`;
      return [
        heading,
        "Answer (verbatim between the markers):",
        quoteVerbatim(text),
      ].join("\n");
    }
  }
}

export function formatResultForModel(
  request: NormalizedRequest,
  result: GenericAskResult,
): string {
  if (result.status === "cancelled") {
    switch (result.reason) {
      case "no-ui":
        return [
          "Interactive questions cannot be displayed because Pi has no interactive UI in this mode.",
          "Do not pick an answer on the user's behalf.",
          "State the pending question(s) in chat and wait for the user's reply.",
        ].join(" ");
      case "aborted":
        return "The prompt was aborted before the user answered. Do not assume answers.";
      case "user":
        return "The user cancelled the prompt without answering. Do not assume answers or treat cancellation as approval.";
    }
  }

  const blocks = request.fields.map((field) =>
    formatFieldEntry(field, result.values[field.id], result.meta[field.id]),
  );

  if (result.status === "finished") {
    blocks.push(
      `The user chose "${request.finishLabel ?? "Finish"}" to finish early. Do not ask more questions; use the answers above and treat unreached or skipped items as open.`,
    );
  }

  return blocks.join("\n\n");
}

function compactText(text: string): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  return singleLine.length > 60 ? `${singleLine.slice(0, 57)}...` : singleLine;
}

export function summarizeFieldOutcome(
  field: NormalizedField,
  value: unknown,
  meta: FieldMeta | undefined,
): { symbol: "check" | "edit" | "skip" | "unreached"; text: string } {
  if (!meta || meta.kind === "unreached" || meta.kind === "hidden") {
    return { symbol: "unreached", text: "Unreached" };
  }
  if (meta.kind === "skipped") {
    return { symbol: "skip", text: "Skipped" };
  }
  if (meta.kind === "other") {
    const other = compactText(
      meta.otherText ?? (typeof value === "string" ? value : ""),
    );
    if (field.type === "multiselect" && meta.labels && meta.labels.length > 0) {
      return {
        symbol: "edit",
        text: `${meta.labels.join(", ")} + "${other}"`,
      };
    }
    return { symbol: "edit", text: `wrote: ${other}` };
  }

  switch (field.type) {
    case "select": {
      const label = meta.labels?.[0] ?? String(value ?? "");
      return { symbol: "check", text: label };
    }
    case "multiselect": {
      const labels =
        meta.labels ?? (Array.isArray(value) ? value.map(String) : []);
      return {
        symbol: "check",
        text: labels.length > 0 ? labels.join(", ") : "(none)",
      };
    }
    case "confirm": {
      const confirmed = Boolean(value);
      return {
        symbol: "check",
        text: confirmed ? field.yesLabel : field.noLabel,
      };
    }
    case "text": {
      const text = typeof value === "string" ? compactText(value) : "";
      return { symbol: "edit", text: text ? `wrote: ${text}` : "(empty)" };
    }
  }
}
