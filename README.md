# pi-footer

Pi 的共享终端底栏。它只排版和渲染，不读取账号凭据、不查询额度，也不计费。

```text
[Codex 7d09h03m 23% 2] [AGY-G 5h 80% 1h40m] [AGY-G 7d 85% 6d14h] [AGY-3P 5h 100% —] [AGY-3P 7d 88% 6d14h]
```

```bash
pi install git:github.com/outmost9271/pi-footer@v0.1.0
```

兼容 `pi-codex` v0.2.6、`pi-deepseek-meter` v1.0.3 和 `agy-subagent` v0.6.4。安装后执行 `/reload` 或重启。不要同时启用其他会接管整个底栏的插件；通过 `setStatus()` 写入的状态会保留。

当前模型属于 Codex 或 DeepSeek 时，服务余额在第一行，AGY 标签接在右侧。宽度不足时，AGY 按额度池移到后续行；极窄时拆成单个标签。其他模型将 AGY 显示在独立行；没有任何适用标签时使用 Pi 默认底栏。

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

## 测试

```bash
npm test
PI_BIN=/path/to/pi bash test/tui-smoke.sh
```

许可证：[MIT](LICENSE)。
