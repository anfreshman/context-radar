# Context Radar

> **简体中文** | [English](./README.md)

**Context Radar** 是一款面向 Antigravity 的**本地优先、严格隐私的主动个人助手插件**，通过 MCP App 原生注册为 Antigravity 独立侧栏（`aux_pane`）与左侧全局页面（`global`），打通跨 Agent 会话、本地 Git 工作区、GitHub、飞书与 Google Workspace。

## 核心设计理念

1. **原生独立侧栏 + 分级信息卡片**
   - 极简三视图：**动态 / 画像 / 记忆**，内置**简体中文与英文双语**（自动跟随宿主语言，顶栏支持一键切换）。
   - 每张卡片按 **P0 需拍板 / P1 推进中 / P2 追踪 / ✓ 已自治完成** 分级，清晰标注 **来源 Tag**，固定呈现 **「做了什么」** 与 **「停在哪里」** 两行核心摘要。
2. **内部决策自主闭环到底，对外影响严格人工把关**
   - **无对外影响的本地工作**：读代码、跨会话回溯、日志排查、本地修复试错与单测复验，由助手自主循环到底；彻底解决且无需打扰时自动收纳进「已静默完成」。
   - **对外产生影响的操作**：`git push`、提交/更新/合并 PR、发飞书/邮件、发布上传作品、下单支付等均受硬门控拦截，精准停在最后一步生成待拍板卡片。
3. **本地用户画像与目标防偏离**
   - 纯本地分析工作区仓库、技术栈与跨 Agent 会话，绘制可编辑的**北极星目标**、领域投入雷达、工作偏好与节奏漂移洞察，自动规划高对齐度新任务。
4. **严格本地隐私架构**
   - 外部遥测端点为 `0`，所有 SQLite 索引、用户画像与任务轨迹均留在本地磁盘。
   - 自动排除 `.env`、`secrets.json`、`*.pem`/`*.key`、`.ssh` 等敏感路径，入库和钩子注入前自动脱敏 API Key / Token / Webhook。
   - 默认开启 `strictPrivacyMode`，除当前对话 LLM 外不向任何外部服务上传数据。

## 安装与构建

开箱即装（仓库已内置自包含构建产物，无需在用户端执行 `npm install`）：

```bash
git clone https://github.com/anfreshman/context-radar.git
cd context-radar
agy plugin validate --strict .
agy plugin install .
```

如需二次开发重新构建：

```bash
npm install
npm run typecheck
npm run build
npm test
```

安装完成后，直接在 Antigravity 右侧辅助栏 **`+`** 菜单或左侧全局导航栏打开 **Context Radar**。

## 开源协议

[MIT](./LICENSE)
