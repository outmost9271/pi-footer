import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const event = "pi-footer:v1:update";
  const group = (labels: string[]) => ({ badges: labels.map(text => [{ text, fg: "#94b8c4" }]) });
  const gemini = group(["[AGY-G 5h 80% 1h40m]", "[AGY-G 7d 85% 6d14h]"]);
  const third = group(["[AGY-3P 5h 100% —]", "[AGY-3P 7d 88% 6d14h]"]);
  pi.on("session_start", (_, ctx) => {
    if (!ctx.model) return;
    pi.events.emit(event, { source: "codex", model: `${ctx.model.provider}/${ctx.model.id}`, groups: [group(["[Codex 7d09h03m 23% 2]"])] });
    ctx.ui.setStatus("footer-fixture", "FOOTER-FIXTURE-STATUS");
  });
  pi.registerCommand("fixture-pool", {
    handler: (args) => { pi.events.emit(event, { source: "agy", groups: args === "g" ? [gemini] : [gemini, third] }); },
  });
}
