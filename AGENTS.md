# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## 项目

Hopper 是个人用的跨端需求收集与任务分配工具。用户在需求池录入需求，分派负责人、安排日期和人天，再通过看板、人员负荷和周报、月报、年报跟踪进度。Windows 原生端支持通过 Ctrl+Alt+H 采集选区和来源软件。各端都可手动粘贴、分派、排期和复制报告。

## 后续需求

- 手工流程的历史产物在 `D:\dev\project\comp\report`（每周一个 md、每月一个 xlsx、`zt_fill.js` 回填禅道），导出格式要对齐它。

## 启动与验证

仓库根目录是 Go 模块根目录，`app/` 是 nsgo 应用目录。使用 `go.mod` 指定的 Go 1.27.5 或更高版本。以下命令均从仓库根目录执行，nsgo 参数放在 `./app` 前面。

```bash
go tool nsgo dev ./app                 # 本机原生应用，保存即热重载
go tool nsgo dev -target web ./app     # Web 开发模式
go tool nsgo check ./app               # 检查翻译目录、Go 和 TSX
go test -count=1 ./...                 # 执行整个 Go 模块的测试
go tool nsgo test ./app                # 无头界面测试
go tool nsgo test -target web ./app    # 浏览器回归
go tool nsgo test -target windows ./app  # Windows 原生窗口回归
go tool nsgo build ./app               # 按 app/nsgo.yaml 的 targets 构建
go tool nsgo build -target windows_x64,android_arm64 ./app
```

进入 `app/` 后执行上述 nsgo 命令时省略末尾的 `./app`。构建输出 `../dist` 相对于 `app/nsgo.yaml`，对应仓库根目录的 `dist/`。`.nsgo/` 和 `dist/` 由工具生成，均已忽略。

## 目录与职责

- `app/` 保留 nsgo 入口、配置、资源和 TSX 界面。Go 内部实现和界面测试场景统一放在仓库根目录的 `internal/` 下。
- `app/main.go` 启动窗口，保留 `compiler.App` 和 `ui/App.tsx` 字面量入口供 nsgo-tsx 扫描。`//go:embed` 的路径相对于当前包，因此资源声明保留在这里。
- `internal/embed/` 用 `nsgo_bundled` 构建标签选择资源模式，源码模式包含整个 `app/ui/` 和配置，预编译模式仅保留语言资源和配置。`internal/icons/register.go` 注册界面图标。
- `app/nsgo.yaml` 配置应用标识、热重载、构建目标、语言目录和 TSX 插件。`app/tsconfig.json` 继承 nsgo 生成的 TypeScript 配置。
- `app/ui/App.tsx` 负责根视图、安全区和页面切换。`app/ui/shell/Workspace.tsx` 负责桌面无边框窗口的侧栏和紧凑布局的底部导航，`shell/Finder.tsx` 负责全局查找。
- `app/ui/state/workspace.ts` 组装共享状态、导航与快捷键。`layout.ts` 管理手机、平板和桌面布局判断，`preferences.ts` 管理主题、语言和本机显示偏好，`pool.ts` 保留跨页筛选和选择，`columnWidth.ts` 统一保存需求池和人员页的栏宽。
- `app/ui/features/` 按功能分目录。`pool/` 是需求池和分派，`board/` 是看板，`people/` 是人员负荷与排期，`reports/` 是报告预览和导出，`editor/` 是需求编辑、草稿与拆分，`studio/` 是 AI 设计工作台，`directory/` 是项目、模块及人员维护，`settings/` 是设置与备份。页面专用组件和逻辑与页面放在一起。
- `app/ui/shared/` 存放跨页面控件和样式。对话框放 `dialogs/`，任务卡、筛选与操作放 `tasks/`，日历与时间轴放 `schedule/`。`shared/` 和 `state/` 均不导入具体功能页面。
- `app/ui/locales/` 存放按功能分组的 `en.yml` 和 `zh-Hans.yml`。新增界面文案用 `nsgo/i18n` 的 `t()`，两种语言同步补键并保持占位符一致。nsgo-tsx 从 `App.tsx` 同级的 `locales/` 加载翻译，移动入口时同步检查 `i18n.dir` 和 `go:embed`。
- `internal/workspace/` 根目录只保留 `workspace.go` 和 `theme.go`。`workspace.go` 注册 `hopper/native` 的 `Workspace`，组装功能对象并管理应用生命周期与偏好。`theme.go` 应用原生控件配色。各功能包通过 Go 结构体嵌入向 TSX 提供方法，子包不反向依赖根包。新增导出方法前检查是否应暴露给 TSX，避免同名方法相互遮蔽。
- `internal/workspace/store/` 负责 SQLite 事务、表结构迁移、目录数据及旧数据导入。各功能共享一个 `store.Session`，读取时将快照视为只读，写入时用 `Writer` 保护从读取、校验到提交的整个过程。原生端使用应用数据目录下的 `hopper.sqlite3`，Web 端通过 IndexedDB 保存 SQLite 镜像。调整表结构时需升级 `user_version` 并兼容旧版 `hopper.tasks` 和 `hopper.preferences` 的首次导入。
- `internal/workspace/tasks/` 负责编辑保存、项目和人员目录维护、检索和相似需求查找。`split_proposal.go` 生成离线和 AI 拆分提案，`split.go` 校验依赖和创建子任务。`internal/workspace/views/` 组装任务卡、页面快照、日历和排期矩阵。
- `internal/workspace/dispatch/` 负责批量分派、看板移动、撤销、负荷预览和排期推荐。分派预览与提交共用 `Apply`。看板移动与分派共用撤销记录，恢复前复核工作区版本。
- `internal/workspace/backup/` 负责本机与 WebDAV 快照、校验、差异、自动备份和恢复前安全副本。`restore.go` 保存已验证的预览，确认时检查版本并事务替换。勿把凭据、设备设置或本机草稿写入快照。
- `internal/workspace/reports/` 负责周报、月报和年报的分组、快照、变更统计、AI 摘要、Markdown 和 Excel 导出与跨端交付。`internal/xlsx/` 编码 OOXML 工作簿，用户文本始终作为内联字符串写入。
- `internal/workspace/studio/` 管理模型设置、凭据及 AI 设计提案。设计、拆分和报告共用一个 `assistant.Requests`，由 `internal/assistant/` 负责模型调用和请求取消。`internal/workspace/history/` 负责设计版本对比与报告草稿合并。
- `internal/workspace/capture/` 管理全局快捷键、超时和采集请求。`internal/selection/` 按平台封装前台选区和应用名称。只在触发时读取选区，保留密码框检查和草稿保护。
- `internal/planner/` 放任务校验、周期运算、排期、人员负荷与报表计算。`similarity.go` 提供查重、拆分和推荐共用的文本归一化和相似度算法。业务规则写在 Go，TSX 负责展示与交互，通用控件优先复用 `nsgo/ui` 和 `nsgo/base`。
- `app/app_test.go` 保留 `TestMain` 与界面测试入口。nsgo 在目标包查找顶层 `TestXxx`，新增场景时在此按功能补一个入口，传入 `t`、`App` 和所需尺寸。保留现有测试名称，支持 `-run` 筛选。
- `internal/uitest/` 存放界面测试实现。页面场景按 `app/ui/features/` 同名目录归类，窗口与通用交互放 `shell/`，跨页流程放 `workflow/`。供入口调用的场景用普通 `.go` 文件，仅由测试入口引入。复用 `controls.go` 和 `navigation.go` 的操作，保留各场景的等待时限与动画时序。
- Go 测试与被测功能同包，跨功能场景放在发起操作的包中。`internal/workspace/testdb/` 提供隔离的 SQLite 测试会话，仅供测试引用。`backup/webdav_integration_test.go` 验证远程备份与恢复，`backup/webdav_test.go` 验证地址与协议诊断。用 `go test -count=1 ./internal/workspace/...` 覆盖所有功能包，按需指定单个子包。平台限定的测试保留相应构建约束。
- `scripts/` 存放安装包与小体积构建脚本，`scripts/compact/` 递归扫描 `app/ui/` 的 nsgo 导入并在临时工作区裁剪运行时。
- `README.md` 保留项目简介、快速上手和文档入口。`doc/usage.md` 写用户操作，`doc/development.md` 写开发、验证与构建命令，`doc/architecture.md` 说明现有架构和数据流，`doc/technical-notes.md` 记录方案取舍和验证方法。`doc/ai-planning.md` 保留早期 AI 规划与验收示例，`doc/branding/hopper-logos.png` 展示标志配色。

## 本机环境

- Go 必须 >= 1.27.5。`D:\dev\env\go\bin\go.exe` 是 1.27.4，直接用会被 nsgo 拒（`GOTOOLCHAIN=local`）；可用工具链在
  `D:\dev\crates\go\mod\golang.org\toolchain@v0.0.1-go1.27.5.windows-amd64\bin`，跑命令前把它加到 PATH 前面。
- `nsgo.exe` 装在 `C:\Users\HP\go\bin`，不在 PATH。
