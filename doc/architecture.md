# 技术方案

[返回首页](../README.md) · [开发与构建](development.md) · [技术探索](technical-notes.md)

## 一条需求如何保存

桌面、平板、手机和 Web 共用一套 nsgo TSX 界面。Go 负责校验、任务状态、排期、统计和持久化。

1. [main.go](../app/main.go) 创建窗口，`compiler.App` 加载 [App.tsx](../app/ui/App.tsx)。根视图创建 `hopper/native` 的 `Workspace`，加载本机数据后挂载页面。
2. 用户在[编辑器](../app/ui/features/editor/Editor.tsx)中填写草稿。Windows 快捷键通过[独立浮窗](../internal/workspace/capture/panel.go)展示[采集表单](../app/ui/features/editor/CaptureForm.tsx)，带入选区和来源软件。浮窗与主窗口各自管理草稿，共用工作区的保存和刷新逻辑。来源人独立于负责人，不加入人员目录。
3. [Workspace](../internal/workspace/workspace.go) 通过 Go 结构体嵌入向 TSX 暴露功能方法。保存经过 [tasks](../internal/workspace/tasks/editor.go) 和 [planner](../internal/planner/task.go) 校验，拆分时再校验依赖和重复项。
4. 各功能共享一个 [store.Session](../internal/workspace/store/session.go)。写入方持有 `Writer`，覆盖读取、校验和提交全过程。提交成功后发布新快照并递增工作区版本。读取方将快照视为只读。
5. [views](../internal/workspace/views/) 从快照生成任务卡、日历和排期矩阵。TSX 刷新受影响的视图。

## 数据存储与迁移

| 数据 | 保存位置 |
| --- | --- |
| 需求、设计版本、项目、模块、人员、主题和模型配置 | SQLite。原生端使用应用数据目录下的 `hopper.sqlite3`，Web 在内存中运行 SQLite，将镜像写入当前站点的 IndexedDB。 |
| 暂存草稿、列表密度、动效偏好、视图收藏、AI 报告摘要和报告编辑草稿 | nsgo 本机键值存储。 |
| 本机业务备份 | 原生端应用数据目录的 `backups/`，Web 使用当前站点的 IndexedDB。 |
| AI API Key | 按平台使用受保护的凭据存储或仅在当前会话中保留，独立于 SQLite 和备份。 |

[数据库初始化](../internal/workspace/store/database.go) 在事务中读取 `PRAGMA user_version`、应用[迁移语句](../internal/workspace/store/schema.go)并加载初始快照。无表结构时尝试导入旧键 `hopper.tasks` 和 `hopper.preferences`，Web 还会查找同一站点、当前应用命名空间的 localStorage。旧键保留，建库成功后以 SQLite 为准。导入失败时先排查空间和数据格式，再重新启动。

已有数据库按版本补齐字段。版本 3 引入模型配置、标题和设计，版本 4 加入拆分及依赖，版本 5 加入可选的 `source_person`，旧记录默认空字符串。Web 在升级和写事务后还要保存镜像。若写入 IndexedDB 失败，会话会记录错误，阻止在内存和持久化数据不一致时继续提交。

### 备份与恢复

[备份归档](../internal/workspace/backup/archive.go) 仅序列化业务记录，使用 `hopper/1` 格式，包含创建时间和 SHA-256 校验值。校验用于发现损坏，文件内容仍是明文。设备偏好、凭据和本机草稿不会被导出。

[恢复流程](../internal/workspace/backup/restore.go) 先校验归档与依赖，保存预览对应的数据和工作区版本。确认时重新核对版本，创建安全副本，再调用 `Session.Replace` 事务替换业务记录。设备设置和凭据继续使用本机值。操作步骤见[备份与恢复](usage.md#备份与恢复)。

## 排期与统计口径

[排期推荐](../internal/workspace/dispatch/recommendation.go) 在本机计算。用户填写的正数人天优先。未填写时取最多 5 条相似已完成任务的记录人天中位数，无样本时暂按 1 人天。

从今天和指定日期中较晚的一天开始，结合依赖确定最早可开工日。[工作量计算](../internal/planner/recommendation.go) 排除正在编辑的任务和拆分后的父需求，在 52 周内查找可用的工作日。超过单周容量的工作需先拆分。最多返回 3 人，指定负责人优先，其余按预计完成日期、相似经验和周负荷等条件排序。

| 场景 | 时间口径 |
| --- | --- |
| 周负荷与排期建议 | 将全部预计人天计入任务开始周。 |
| 人员周矩阵 | 按工作日展开，可跨周展示。 |
| 人员月矩阵、年矩阵 | 按开始日期分别归入对应周、月。 |
| 周报、月报、年报及报告日历 | 按实际完成日期汇总执行任务，排除拆分后的父需求。 |

分派预览和提交共用 `Apply`。分派与看板移动共用撤销记录，撤销前校验工作区版本，防止覆盖后续修改。

## 模型与凭据

[模型设置](../internal/workspace/studio/settings.go) 管理接口根地址、模型列表和默认模型。获取模型调用 `GET /models`，生成调用 `POST /chat/completions`，要求服务能返回 JSON 文本。Web 端要求服务允许浏览器跨域请求。

Windows 使用 DPAPI，Android 使用 Keystore，苹果平台使用 Keychain。Web 和 Linux 的 API Key 仅保留在当前会话。密钥与接口地址关联，更换地址需要重新输入。

设计、拆分和报告共用 [assistant.Requests](../internal/assistant/requests.go) 管理模型请求与取消。各功能分别组装待发送字段，设计版本历史保存在本机。报告的完成数、人天和引用编号由本机计算或校验。发送范围见[使用指南](usage.md#ai-摘要的发送范围)。

## 代码导航

表中的 TSX 目录相对 [app/ui/features/](../app/ui/features/)，Go 功能目录相对 [internal/workspace/](../internal/workspace/)。跨功能的业务规则集中在 [internal/planner/](../internal/planner/)。

| 功能 | TSX 页面 | Go 实现 |
| --- | --- | --- |
| 需求池、编辑、拆分、目录维护 | `pool/`、`editor/`、`directory/` | `tasks/`、`store/` |
| 看板与人员负荷 | `board/`、`people/` | `dispatch/`、`views/` |
| 需求与设计 | `studio/` | `studio/`、`history/`、[模型接口](../internal/assistant/) |
| 报告预览与导出 | `reports/` | `reports/`、`history/`、[Excel 编码](../internal/xlsx/) |
| 设置、快捷采集与备份 | `settings/`、`editor/` | `capture/`、`backup/`、[系统选区](../internal/selection/) |

[shell](../app/ui/shell/) 处理窗口、导航和全局查找，[state](../app/ui/state/) 管理共享状态与布局，[shared](../app/ui/shared/) 提供跨页面控件。中英文文案通过 `nsgo/i18n` 读取 [locales](../app/ui/locales/) 下的分组 YAML。

[internal/embed/](../internal/embed/) 选择资源模式，[internal/icons/](../internal/icons/) 注册图标，[internal/brand/](../internal/brand/) 提供标志与配色。测试入口和打包脚本见[开发与构建](development.md)。
