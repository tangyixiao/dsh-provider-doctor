# Release Notes — 0.1.17

适配 DSH `0.4.0-rc.1` 宿主（含 Cordis 4.3.0 关联服务键），并保留既有版本的兼容支持。

- 扩展 `engines.dsh` 至包含 `0.4.0-rc.1`。
- 兼容 Cordis 4.3.0 的 `connection:authentication` 冒号键：路由鉴权同时识别 `connection:authentication` 与 `connection.authentication` 未注入错误，优先查找冒号键并回退至旧点号键。
- 将开发依赖 `@deepseek-ai/dsh-*` 对齐至 `0.4.0-rc.1`、`@deepseek-ai/cordis` 至 `^4.3.0`，并补充兼容与鉴权回归测试。
