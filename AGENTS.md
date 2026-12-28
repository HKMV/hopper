# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## 项目

Hopper（料斗）：个人用的桌面端需求收集与任务分配工具。把钉钉聊天等来源里的需求倒进一个池子，归一化成需求条目，再分派到人，最后导出周报/月报。

- 来源插件化：`Feeder` 负责「从某处取原始消息 → 产出需求候选」，后续按来源各写一个（钉钉、禅道、GitHub、手工粘贴）。
- 数据层两层：`Item`（需求条目，未分派）和 `Task`（已分派到人、带工时）。
- 手工流程的历史产物在 `D:\dev\project\comp\report`（每周一个 md、每月一个 xlsx、`zt_fill.js` 回填禅道），导出格式要对齐它。

当前状态：只有 `nsgo init -template desktop` 生成的骨架，业务代码未开始写。

## 命令

```bash
go tool nsgo dev          # 本机运行，保存即热重载
go tool nsgo dev -target web
go tool nsgo test         # 无头测试
go tool nsgo build        # 出包到 dist/
```

也可以用装好的 `nsgo` 命令（`go tool nsgo` 在没装 nsgo 的机器上也能跑）。

## 本机环境

- Go 必须 >= 1.27.5。`D:\dev\env\go\bin\go.exe` 是 1.27.4，直接用会被 nsgo 拒（`GOTOOLCHAIN=local`）；可用工具链在
  `D:\dev\crates\go\mod\golang.org\toolchain@v0.0.1-go1.27.5.windows-amd64\bin`，跑命令前把它加到 PATH 前面。
- `nsgo.exe` 装在 `C:\Users\HP\go\bin`，不在 PATH。

## 结构

- `main.go`：`App` 建应用级 `state`（信号 + 持久化）、设应用菜单、`nsgo.SetMainView`；`state.root` 返回 `ui.SidebarShell`。
- `sidebar.go`：侧边栏数据（目前是模板的占位 item）与 `Sidebar` 组件。
- `detail.go`：右侧详情面板。
- `app_test.go`：按文本找控件、模拟点击的测试，`nsgo test` 跑。
- `nsgo.yaml`：应用名、id（`dev.hkmv.hopper`）、版本、构建目标。
