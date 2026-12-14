# DSH Provider Doctor 0.1.13

连接体检现已支持在 DSH `0.3.0-rc.2` 中加载并提供只读诊断。

- 扩展 `engines.dsh` 至 `0.2.2-rc.1 || 0.2.2-rc.3 || 0.2.2-rc.5 || 0.3.0-rc.2`，并将 `peerDependencies.react` 扩展为 `^18.2.0 || ^19.0.0` 以适配 DSH 0.3.0 的 React 19 客户端运行时。
- 对齐 DSH `0.3.0-rc.2` 开发依赖（`@deepseek-ai/cordis@^4.2.0`、`@deepseek-ai/dsh-*@0.3.0-rc.2`、React 19.3 类型与运行库）并通过全套类型检查、单元测试与构建。
- 继续保持只读诊断边界，不修改配置、不代为登录，也不发送消耗额度的模型请求。

[发行版本与安装方式](https://github.com/tangyixiao/dsh-provider-doctor/releases/tag/v0.1.13)
