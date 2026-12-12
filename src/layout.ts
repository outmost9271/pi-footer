export const UPDATE = "pi-footer:v1:update";
export const REQUEST = "pi-footer:v1:request";
export const ROWS = "pi-footer:v1:rows";

const TONES = ["accent", "muted", "dim", "warning", "error", "success"] as const;
type Tone = typeof TONES[number];
export type Segment = { text: string; fg?: Tone | `#${string}`; bold?: boolean };
export type DetailRow = { variants: Segment[][]; right?: Segment };
export type Badge = Segment[];
export type Group = { badges: Badge[]; optional?: boolean };
export type Snapshot = { source: string; model?: string; groups: Group[]; cost?: Segment };

const object = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
export const clean = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ").replace(/ +/g, " ").trim();

function segment(value: unknown): Segment | undefined {
  const row = object(value);
  if (!row || typeof row.text !== "string" || !row.text || row.text.length > 256 || /[\x00-\x1f\x7f-\x9f]/.test(row.text)) return;
  const fg = typeof row.fg === "string" && (TONES.some(t => t === row.fg) || /^#[0-9a-f]{6}$/i.test(row.fg))
    ? row.fg as Segment["fg"] : undefined;
  return { text: row.text, fg, bold: row.bold === true };
}

const validSource = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(value);

function segments(value: unknown): Segment[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 16) return;
  const parts: Segment[] = [];
  for (const item of value) {
    const part = segment(item);
    if (!part) return;
    parts.push(part);
  }
  return parts;
}

export function parseSnapshot(value: unknown): Snapshot | undefined {
  const row = object(value);
  if (!row || !validSource(row.source) || !Array.isArray(row.groups) || row.groups.length > 8) return;
  const groups: Group[] = [];
  for (const rawGroup of row.groups) {
    const group = object(rawGroup);
    if (!group || !Array.isArray(group.badges) || !group.badges.length || group.badges.length > 8) return;
    const badges: Badge[] = [];
    for (const rawBadge of group.badges) {
      const badge = segments(rawBadge);
      if (!badge) return;
      badges.push(badge);
    }
    groups.push({ badges, optional: group.optional === true });
  }
  const model = typeof row.model === "string" && row.model.length <= 256 ? row.model : undefined;
  if (groups.length && (row.source === "codex" || row.source === "deepseek") && !model) return;
  return { source: row.source, groups, model, cost: segment(row.cost) };
}

// Additional rows live below usage, independently of the account badge pools.
export function parseRows(value: unknown): { source: string; rows: DetailRow[] } | undefined {
  const data = object(value);
  if (!data || !validSource(data.source) || !Array.isArray(data.rows) || data.rows.length > 8) return;
  const rows: DetailRow[] = [];
  for (const item of data.rows) {
    const row = object(item);
    if (!row || !Array.isArray(row.variants) || !row.variants.length || row.variants.length > 6) return;
    const variants: Segment[][] = [];
    for (const line of row.variants) {
      const parts = segments(line);
      if (!parts) return;
      variants.push(parts);
    }
    const right = segment(row.right);
    if (row.right !== undefined && !right) return;
    rows.push({ variants, right });
  }
  return { source: data.source, rows };
}

// Prefer the first variant that preserves the right column. If none fits,
// leave the final variant to the renderer for width-aware truncation.
export function chooseRow(width: number, measure: (text: string) => number,
                          { variants, right }: DetailRow, paint: (part: Segment) => string) {
  const tail = right ? paint(right) : "";
  const available = right ? width - measure(tail) - 2 : width;
  let head = "";
  for (const parts of variants) {
    head = parts.map(paint).join("");
    if (measure(head) <= available) return { head, tail };
  }
  return { head, tail: "" };
}

export type RenderedGroup = { badges: string[]; optional?: boolean };
const join = (groups: RenderedGroup[]) => groups.flatMap(group => group.badges).join(" ");

// A primary label owns the heading; only put supplementary groups there if
// they fit in order. Keep complete pools on one overflow row where possible.
export function arrange(width: number, measure: (text: string) => number,
                        primary: RenderedGroup[], extra: RenderedGroup[]) {
  const headingBudget = Math.max(0, width - 3);
  let selected = "";
  let used = 0;
  if (primary.length) {
    const optional = primary.filter(group => group.optional);
    const variants = [primary, ...optional.map(group => primary.filter(item => item !== group)), primary.filter(group => !group.optional)];
    let best = -1;
    for (const variant of variants) {
      if (!variant.length || measure(join(variant)) > headingBudget) continue;
      let count = 0;
      while (count < extra.length && measure(join([...variant, ...extra.slice(0, count + 1)])) <= headingBudget) count++;
      if (count > best) {
        best = used = count;
        selected = join([...variant, ...extra.slice(0, count)]);
      }
    }
  }
  const overflow: string[] = [];
  let row = "";
  const push = (piece: string) => {
    if (row && measure(`${row} ${piece}`) > width) { overflow.push(row); row = ""; }
    row = row ? `${row} ${piece}` : piece;
  };
  const remaining = selected ? extra.slice(used) : [...primary.filter(group => !group.optional), ...extra];
  for (const group of remaining) {
    const all = group.badges.join(" ");
    if (measure(all) <= width) push(all);
    else group.badges.forEach(push);
  }
  if (row) overflow.push(row);
  return { heading: selected, overflow };
}
