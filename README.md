# pi-footer

Pi 的共享终端底栏。它只排版和渲染，不读取账号凭据、不查询额度，也不计费。

```text
[Codex 7d09h03m 23% 2] [AGY-G 5h 80% 1h40m] [AGY-G 7d 85% 6d14h] [AGY-3P 5h 100% —] [AGY-3P 7d 88% 6d14h]
```

```bash
pi install git:github.com/outmost9271/pi-footer@v0.2.0
```

兼容 `pi-codex` v0.2.6、`pi-deepseek-meter` v1.0.3 和 `agy-subagent` v0.6.4。安装后执行 `/reload` 或重启。不要同时启用其他会接管整个底栏的插件；通过 `setStatus()` 写入的状态会保留。

当前模型属于 Codex 或 DeepSeek 时，服务余额在第一行，AGY 标签接在右侧。宽度不足时，AGY 按额度池移到后续行；极窄时拆成单个标签。其他模型将 AGY 显示在独立行。底栏依次显示路径和账号标签、用量统计、共享明细行、`setStatus()` 状态。没有适用标签且没有明细行时，恢复 Pi 默认底栏。

## 发布标签

提供方通过 Pi 的 `pi.events` 在更新时发布完整快照。`source` 是插件独有标识，`model` 可选，用 `${provider}/${id}` 把显示限制到一个主模型（Codex 和 DeepSeek 必填）。`groups` 按显示顺序排列，同一组在窄屏时尽量保持完整；`optional: true` 表示布局允许省略该组。`cost` 可选，主提供方可用它替换底栏会话费用的显示，例如人民币费用。

```typescript
const publish = () => pi.events.emit("pi-footer:v1:update", {
  source: "my-extension",
  groups: [{ badges: [[{ text: "[Example 50%]", fg: "accent" }]] }],
});
pi.events.on("pi-footer:v1:request", publish);
```

每个标签是一组 `{ text, fg?, bold? }` 片段，支持 `accent`、`muted`、`dim`、`warning`、`error`、`success` 和 `#rrggbb`。请发送纯文本，不要发送终端转义序列。用 `{source, groups: []}` 清除该提供方的数据，结束会话时应清除。只在终端交互模式发布，不发送内部身份或原始接口响应。

## 发布明细行：`pi-footer:v1:rows`

在终端交互模式下通过 `pi.events` 发布 `{ source, rows }` 完整快照。明细行不按模型过滤，也不依赖账号标签。即使 `source` 相同，`rows` 和 `update` 也分别更新、分别清除。

```typescript
const source = "my-tasks";
const publish = () => pi.events.emit("pi-footer:v1:rows", {
  source,
  rows: [
    {
      variants: [
        [{ text: "构建 ", fg: "accent", bold: true }, { text: "正在运行单元测试" }],
        [{ text: "测试中" }],
      ],
      right: { text: "00:42", fg: "dim" },
    },
    { variants: [[{ text: "排队：2" }]] },
  ],
});
pi.events.on("pi-footer:v1:request", publish);
pi.on("session_start", (_, ctx) => { if (ctx.mode === "tui") publish(); });
pi.on("session_shutdown", (_, ctx) => {
  if (ctx.mode === "tui") pi.events.emit("pi-footer:v1:rows", { source, rows: [] });
});
```

- `source` 匹配 `^[a-z][a-z0-9-]{0,39}$`。每个来源最多 8 行，按发布的数组顺序显示。来源按首次加入顺序排列；再次发布会原位替换该来源的全部行。`rows: []` 仅移除该来源的明细行。
- 每行包含 1–6 个 `variants`，按偏好从详到简排列。每个变体有 1–16 个片段，直接拼接，空格自行加在 `text` 中。`right` 可选，是单个右对齐片段。样式同标签；每段 `text` 长度为 1–256 个 UTF-16 代码单元，不含换行或其他控制字符。
- 每行独立按终端可见列数选第一个放得下的变体。有 `right` 时为它和至少两列间距留位；没有时可用整行。都放不下时，省略 `right`，用最后一个变体，必要时截断并加 `…`，不折行。
- 数据变化和收到 `pi-footer:v1:request` 时重发最新快照。底栏接受快照（包括清除）后发出 `pi-footer:v1:rows:ack`，载荷为 `source` 字符串，表示已接收而非已绘制。结构或文本无效时整份忽略，保留原内容且不回执。

## 测试

```bash
npm test
for mode in regular fullscreen; do
  for cols in 70 150; do
    PI_BIN=/path/to/pi SMOKE_TUI_MODE=$mode SMOKE_COLS=$cols bash test/tui-smoke.sh
  done
done
```

伪终端测试使用临时 Pi 目录和空项目，离线加载本工作区与测试提供方。测试检查账号额度、统计、明细行和 `setStatus()` 的显示顺序，并验证变体切换、回执、替换、清除和默认底栏恢复。可用 95 和 96 列测试变体切换的临界宽度。

许可证：[MIT](LICENSE)。
