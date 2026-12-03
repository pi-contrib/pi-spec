/**
 * pi-spec — thin `request_user_input` Pi extension backed by `@pi-contrib/pi-tui`.
 *
 * Ships alongside `./skills/grill-me`, `./skills/plan`, and `./skills/implement` so
 * `/skill:grill-me` interviews, `/skill:plan` clarifications, `/skill:implement`
 * blocker resolution, other skills, and regular Pi turns can ask structured questions
 * through Pi's interactive TUI panel (with plain-dialog RPC fallback).
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import {
  formatResultForModel,
  type GenericAskResult,
  type PromptUi,
  runRequest,
  summarizeFieldOutcome,
} from "./ask.ts";
import {
  ASK_TOOL,
  buildRequest,
  type NormalizedField,
  type RequestUserInputParams,
  requestUserInputParameters,
} from "./schema.ts";

interface AskToolDetails {
  status: "completed" | "finished" | "cancelled" | "unavailable" | "invalid";
  reason?: string;
  ui?: PromptUi;
  finishLabel?: string;
  fields?: NormalizedField[];
  result?: GenericAskResult;
}

function textContent(text: string) {
  return [{ type: "text" as const, text }];
}

export default function piSpec(pi: ExtensionAPI): void {
  pi.registerTool({
    name: ASK_TOOL,
    label: "Ask",
    description:
      "Ask the user one or more structured questions in Pi's interactive TUI panel (with plain-dialog RPC fallback). Supports select, multiselect, confirm, and text (including multiline) fields in sequential or form layouts. Never use this tool to collect passwords, tokens, or secrets.",
    promptSnippet:
      "Ask the user structured questions in Pi's interactive panel",
    promptGuidelines: [
      `Use ${ASK_TOOL} when gathering structured choices, clarifying blocking gaps in /skill:plan, resolving blockers in /skill:implement, or running a /skill:grill-me interview (during /skill:grill-me, pass each frontier round's independent questions in one call and pass finishLabel: "Finish interview" from the second round onward).`,
      'Choose the best field type: "select" (mutually exclusive choices, recommended first), "multiselect" (multiple choices), "confirm" (yes/no), or "text" (open-ended; set multiline: true for longer input).',
      `Never use ${ASK_TOOL} to ask for passwords, API keys, or secrets.`,
    ],
    parameters: requestUserInputParameters,
    exposure: "model-only",
    executionMode: "sequential",

    async execute(
      _toolCallId,
      params: RequestUserInputParams,
      signal,
      _onUpdate,
      ctx,
    ) {
      const built = buildRequest(params);
      if (!built.ok) {
        return {
          content: textContent(built.error),
          details: {
            status: "invalid",
            reason: built.error,
          } satisfies AskToolDetails,
          isError: true,
        };
      }

      const { request } = built;
      const { result, ui } = await runRequest(ctx, request, signal);
      const output = formatResultForModel(request, result);

      if (result.status === "cancelled") {
        if (result.reason === "no-ui") {
          return {
            content: textContent(output),
            details: {
              status: "unavailable",
              reason: "No interactive UI available",
              fields: request.fields,
              result,
            } satisfies AskToolDetails,
          };
        }
        return {
          content: textContent(output),
          details: {
            status: "cancelled",
            reason: result.reason,
            ui,
            fields: request.fields,
            result,
          } satisfies AskToolDetails,
          ...(result.reason === "user" ? { terminate: true } : {}),
        };
      }

      return {
        content: textContent(output),
        details: {
          status: result.status,
          ui,
          ...(request.finishLabel ? { finishLabel: request.finishLabel } : {}),
          fields: request.fields,
          result,
        } satisfies AskToolDetails,
      };
    },

    renderCall(args, theme) {
      const params = args as Partial<RequestUserInputParams>;
      const questions = Array.isArray(params.questions) ? params.questions : [];
      const first = questions[0];
      const title = params.title?.trim();
      const badge = first?.badge?.trim();
      const prompt = first?.prompt?.trim();

      let line = theme.fg("toolTitle", theme.bold(ASK_TOOL));
      if (title) line += ` ${theme.fg("accent", title)}`;
      else if (badge) line += ` ${theme.fg("accent", badge)}`;

      if (prompt) {
        const sep = title || badge ? " —" : "";
        line += theme.fg("muted", `${sep} ${prompt}`);
      }
      if (questions.length > 1) {
        line += theme.fg("dim", ` (+${questions.length - 1} more)`);
      }
      return new Text(line, 0, 0);
    },

    renderResult(result, options, theme) {
      const details = result.details as AskToolDetails | undefined;
      const firstText = result.content[0];
      const fallback = firstText?.type === "text" ? firstText.text : "";

      if (!details) {
        return new Text(theme.fg("muted", fallback), 0, 0);
      }

      const via = details.ui ? theme.fg("dim", ` · via ${details.ui}`) : "";

      if (details.status === "invalid") {
        return new Text(theme.fg("error", details.reason ?? fallback), 0, 0);
      }
      if (details.status === "unavailable") {
        return new Text(theme.fg("warning", details.reason ?? fallback), 0, 0);
      }
      if (details.status === "cancelled") {
        const label =
          details.reason === "aborted" ? "✕ Aborted" : "✕ Cancelled";
        return new Text(`${theme.fg("muted", label)}${via}`, 0, 0);
      }

      const fields = details.fields ?? [];
      const askResult = details.result;
      if (
        !askResult ||
        askResult.status === "cancelled" ||
        fields.length === 0
      ) {
        return new Text(theme.fg("muted", fallback), 0, 0);
      }

      if (fields.length === 1) {
        const field = fields[0];
        if (!field) return new Text(theme.fg("muted", fallback), 0, 0);
        const meta = askResult.meta[field.id];
        if (
          details.status === "finished" &&
          (!meta || meta.kind === "unreached")
        ) {
          return new Text(
            `${theme.fg("accent", `■ ${details.finishLabel ?? "Finished early"}`)}${via}`,
            0,
            0,
          );
        }
        const summary = summarizeFieldOutcome(
          field,
          askResult.values[field.id],
          meta,
        );
        return new Text(`${formatSummaryLine(summary, theme)}${via}`, 0, 0);
      }

      let answered = 0;
      let skipped = 0;
      let unreached = 0;
      for (const field of fields) {
        const kind = askResult.meta[field.id]?.kind;
        if (kind === "answered" || kind === "other") answered += 1;
        else if (kind === "skipped") skipped += 1;
        else unreached += 1;
      }

      const parts: string[] = [];
      if (answered > 0) parts.push(`${answered} answered`);
      if (skipped > 0) parts.push(`${skipped} skipped`);
      if (unreached > 0) parts.push(`${unreached} unreached`);
      const icon =
        details.status === "finished"
          ? theme.fg("accent", "■ ")
          : theme.fg("success", "✓ ");
      const header = `${icon}${parts.join(" · ") || "Completed"}${via}`;

      if (!options.expanded) {
        return new Text(header, 0, 0);
      }

      const lines = [header];
      for (const field of fields) {
        const summary = summarizeFieldOutcome(
          field,
          askResult.values[field.id],
          askResult.meta[field.id],
        );
        const name = field.badge ?? field.id;
        lines.push(
          `  ${theme.fg("dim", `${name}:`)} ${formatSummaryLine(summary, theme)}`,
        );
      }
      return new Text(lines.join("\n"), 0, 0);
    },
  });
}

function formatSummaryLine(
  summary: ReturnType<typeof summarizeFieldOutcome>,
  theme: {
    fg(color: "success" | "muted" | "accent" | "dim", text: string): string;
  },
): string {
  switch (summary.symbol) {
    case "check":
      return `${theme.fg("success", "✓ ")}${summary.text}`;
    case "edit":
      return `${theme.fg("success", "✎ ")}${summary.text}`;
    case "skip":
      return theme.fg("muted", `↷ ${summary.text}`);
    case "unreached":
      return theme.fg("dim", `· ${summary.text}`);
  }
}
