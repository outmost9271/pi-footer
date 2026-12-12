import { homedir } from "node:os";
import { isAbsolute, relative, sep } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import {
  arrange, chooseRow, clean, parseRows, parseSnapshot, REQUEST, ROWS, UPDATE,
  type DetailRow, type Group, type Segment, type Snapshot,
} from "./layout.ts";

type Footer = NonNullable<Parameters<ExtensionContext["ui"]["setFooter"]>[0]>;
type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; cost: { total: number } };
const fmt = (n: number) => n < 1_000 ? String(n) : n < 10_000 ? `${(n / 1_000).toFixed(1)}k`
  : n < 1_000_000 ? `${Math.round(n / 1_000)}k` : n < 10_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1_000_000)}M`;
const keyOf = (model: ExtensionContext["model"]) => model ? `${model.provider}/${model.id}` : undefined;

function makeFooter(ctx: ExtensionContext, select: () => { primary?: Snapshot; extra: Group[]; rows: DetailRow[] },
                    auto: () => boolean, connect: (request?: () => void) => void): Footer {
  return (tui, theme, data) => {
    const off = data.onBranchChange(() => tui.requestRender());
    connect(() => tui.requestRender());
    let count = -1;
    let session = "";
    let total = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
    let hit: number | undefined;
    function usage() {
      const entries = ctx.sessionManager.getEntries();
      const id = ctx.sessionManager.getSessionId();
      if (entries.length === count && id === session) return total;
      count = entries.length;
      session = id;
      total = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
      hit = undefined;
      const add = (u: Usage) => {
        for (const key of ["input", "output", "cacheRead", "cacheWrite"] as const) total[key] += u[key];
        total.cost += u.cost.total;
      };
      for (const entry of entries) {
        if (entry.type === "message" && entry.message.role === "assistant") {
          const u = entry.message.usage;
          add(u);
          const n = u.input + u.cacheRead + u.cacheWrite;
          hit = n ? u.cacheRead / n * 100 : undefined;
        } else if (entry.type === "message" && entry.message.role === "toolResult" && entry.message.usage) {
          add(entry.message.usage);
        } else if ((entry.type === "usage" || entry.type === "compaction" || entry.type === "branch_summary") && entry.usage) {
          add(entry.usage);
        }
      }
      return total;
    }
    const paint = ({ text, fg, bold }: Segment) => {
      if (fg?.startsWith("#")) {
        const rgb = Number.parseInt(fg.slice(1), 16);
        return theme.style(text, { fg: { kind: "rgb", r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 }, bold });
      }
      if (!bold && fg && !fg.startsWith("#")) return theme.fg(fg as "accent" | "muted" | "dim" | "warning" | "error" | "success", text);
      return theme.style(text, { fg: fg as "accent" | "muted" | "dim" | "warning" | "error" | "success" | undefined, bold });
    };
    const drawGroups = (groups: Group[]) => groups.map(({ badges, optional }) => ({ optional, badges: badges.map(badge => badge.map(paint).join("")) }));
    const align = (left: string, right: string, width: number) => {
      if (!right) return truncateToWidth(left, width, "…");
      const tail = truncateToWidth(right, width, "…");
      const head = truncateToWidth(left, Math.max(0, width - visibleWidth(tail) - 2), "…");
      return head + " ".repeat(Math.max(0, width - visibleWidth(head) - visibleWidth(tail))) + tail;
    };
    return {
      dispose() { off(); connect(); },
      invalidate() { count = -1; },
      render(width) {
        if (width <= 0) return [];
        const { primary, extra, rows } = select();
        const badges = arrange(width, visibleWidth, drawGroups(primary?.groups ?? []), drawGroups(extra));
        const cwd = ctx.sessionManager.getCwd();
        const rel = relative(homedir(), cwd);
        const here = !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`) ? rel ? `~${sep}${rel}` : "~" : cwd;
        const branch = data.getGitBranch();
        const name = ctx.sessionManager.getSessionName();
        const location = theme.fg("dim", clean(here + (branch ? ` (${branch})` : "") + (name ? ` • ${name}` : "")));
        const model = ctx.model;
        const deepseek = primary?.source === "deepseek";
        const sub = primary?.source === "codex";
        const u = usage();
        const tokens = [u.input ? `↑${fmt(u.input)}` : "", u.output ? `↓${fmt(u.output)}` : "",
          u.cacheRead ? `R${fmt(u.cacheRead)}` : "", u.cacheWrite ? `W${fmt(u.cacheWrite)}` : "",
          !deepseek && (u.cacheRead || u.cacheWrite) && hit !== undefined ? `CH${hit.toFixed(1)}%` : ""].filter(Boolean).join(" ");
        const money = primary?.cost ? paint(primary.cost) : theme.fg("dim", `$${u.cost.toFixed(3)}${sub ? " (sub)" : ""}`);
        const context = ctx.getContextUsage();
        const p = context?.percent;
        const contextText = `${p === null ? "?" : `${(p ?? 0).toFixed(1)}%`}/${fmt(context?.contextWindow ?? model?.contextWindow ?? 0)}${auto() ? " (auto)" : ""}`;
        const stats = [tokens && theme.fg("dim", tokens), money, theme.fg((p ?? 0) > 90 ? "error" : (p ?? 0) > 70 ? "warning" : "dim", contextText)].filter(Boolean).join(" ");
        const thinking = ctx.thinkingLevel === "off" ? "thinking off" : ctx.thinkingLevel;
        const label = clean((model?.id ?? "no-model") + (model?.reasoning ? ` • ${thinking}` : ""));
        const labels = [model ? `(${clean(model.provider)}) ${label}` : label, label];
        const fits = (left: string, right: string) => visibleWidth(left) + visibleWidth(right) + 2 <= width;
        const chosen = labels.find(candidate => fits(stats, candidate)) ?? (deepseek
          ? [...labels, clean(model?.id ?? "")].find(candidate => fits(money, candidate)) ?? "" : label);
        const lines = [align(location, badges.heading, width),
          ...badges.overflow.map(row => primary ? align("", row, width) : truncateToWidth(row, width, "…")),
          align(deepseek && !fits(stats, chosen) ? money : stats, theme.fg("dim", chosen), width)];
        for (const row of rows) {
          const { head, tail } = chooseRow(width, visibleWidth, row, paint);
          lines.push(align(head, tail, width));
        }
        const statuses = [...data.getExtensionStatuses()].sort(([a], [b]) => a.localeCompare(b));
        if (statuses.length) lines.push(truncateToWidth(statuses.map(([, text]) => clean(text)).join(" "), width, "…"));
        return lines;
      },
    };
  };
}

export default function sharedFooter(pi: ExtensionAPI) {
  const snapshots = new Map<string, Snapshot>();
  const detail = new Map<string, DetailRow[]>();
  let context: ExtensionContext | undefined;
  let model: string | undefined;
  let mounted = false;
  let render: (() => void) | undefined;
  const select = () => {
    const applicable = [...snapshots.values()].filter(snapshot => !snapshot.model || snapshot.model === model);
    const primary = applicable.find(snapshot => snapshot.source === "codex" || snapshot.source === "deepseek");
    const extra = applicable.filter(snapshot => snapshot !== primary)
      .sort((a, b) => a.source === "agy" ? -1 : b.source === "agy" ? 1 : a.source.localeCompare(b.source))
      .flatMap(snapshot => snapshot.groups);
    return { primary, extra, rows: [...detail.values()].flat() };
  };
  const update = () => {
    if (!context) return;
    const view = select();
    const active = Boolean(view.primary || view.extra.length || view.rows.length);
    if (active && !mounted) {
      mounted = true;
      context.ui.setFooter(makeFooter(context, select, () => pi.getSettings().compaction?.enabled !== false,
                                     request => { render = request; }));
    } else if (!active && mounted) {
      mounted = false;
      context.ui.setFooter(undefined);
    }
    render?.();
  };
  pi.events.on(ROWS, (payload) => {
    const parsed = parseRows(payload);
    if (!parsed) return;
    if (parsed.rows.length) detail.set(parsed.source, parsed.rows);
    else detail.delete(parsed.source);
    pi.events.emit(`${ROWS}:ack`, parsed.source);
    update();
  });
  pi.events.on(UPDATE, (payload) => {
    const snapshot = parseSnapshot(payload);
    if (!snapshot) return;
    if (snapshot.groups.length) snapshots.set(snapshot.source, snapshot);
    else snapshots.delete(snapshot.source);
    update();
  });
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    context = ctx;
    model = keyOf(ctx.model);
    update();
    pi.events.emit(REQUEST, {});
  });
  pi.on("model_select", (event, ctx) => {
    if (ctx.mode !== "tui" || !context) return;
    model = keyOf(event.model);
    update();
  });
  pi.on("thinking_level_select", () => render?.());
  pi.on("session_shutdown", () => {
    const current = context;
    context = undefined;
    model = undefined;
    snapshots.clear();
    detail.clear();
    if (mounted) current?.ui.setFooter(undefined);
    mounted = false;
    render = undefined;
  });
}
