import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const event = "pi-footer:v1:update";
  const group = (labels: string[]) => ({ badges: labels.map(text => [{ text, fg: "#94b8c4" }]) });
  const gemini = group(["[AGY-G 5h 80% 1h40m]", "[AGY-G 7d 85% 6d14h]"]);
  const third = group(["[AGY-3P 5h 100% —]", "[AGY-3P 7d 88% 6d14h]"]);
  pi.on("session_start", (_, ctx) => {
    if (ctx.mode !== "tui" || !ctx.model) return;
    pi.events.emit(event, { source: "codex", model: `${ctx.model.provider}/${ctx.model.id}`, groups: [group(["[Codex 7d09h03m 23% 2]"])] });
    ctx.ui.setStatus("footer-fixture", "FOOTER-FIXTURE-STATUS");
  });
  pi.registerCommand("fixture-pool", {
    handler: async (args) => {
      pi.events.emit(event, { source: "agy", groups: args === "g" ? [gemini] : [gemini, third] });
    },
  });

  const rows = (source: string, rows: unknown[]) => pi.events.emit("pi-footer:v1:rows", { source, rows });
  const line = (text: string) => ({ variants: [[{ text }]] });
  const acks: unknown[] = [];
  pi.events.on("pi-footer:v1:rows:ack", source => { acks.push(source); });
  pi.registerCommand("fixture-rows", {
    handler: async (args, ctx) => {
      acks.length = 0;
      switch (args) {
        case "show":
          // Same source as the account snapshot; the two channels are independent.
          rows("codex", [{
            variants: [
              [{ text: "ROW-WIDE ", fg: "accent", bold: true }, { text: "宽".repeat(40) }],
              [{ text: "ROW-SHORT" }],
            ],
            right: { text: "00:42", fg: "dim" },
          }, line("ROW-TWO")]);
          rows("other", [line("ROW-OTHER")]);
          break;
        case "invalid":
          rows("codex", [line("ROW-BAD"), line("bad\nline")]);
          break;
        case "replace":
          rows("codex", [line("ROW-REPLACED")]);
          break;
        case "clear":
          rows("codex", []);
          break;
        case "empty":
          rows("other", []);
          break;
        case "solo":
          for (const source of ["codex", "agy"]) pi.events.emit(event, { source, groups: [] });
          rows("other", [line("ROW-SOLO")]);
          break;
        case "reset":
          rows("other", []);
          break;
      }
      ctx.ui.setStatus("footer-fixture", `FOOTER-FIXTURE-STATUS ${args}:${acks.join(",")}`);
    },
  });
}
