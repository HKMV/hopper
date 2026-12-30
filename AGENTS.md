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

- `app/main.go` 启动窗口，通过 `compiler.App` 加载 `ui/App.tsx`。`app/source.go` 嵌入完整 UI 供源码模式使用，预编译构建由 `app/source_bundled.go` 仅嵌入语言资源和配置。`app/icons.go` 注册界面图标。
- `app/nsgo.yaml` 配置应用标识、热重载、构建目标、语言目录和 TSX 插件。`app/tsconfig.json` 继承 nsgo 生成的 TypeScript 配置。
- `app/ui/App.tsx` 负责根视图、安全区和页面切换。`app/ui/state.ts` 管理信号、导航、快捷键、主题和语言。
- `app/ui/shell/Workspace.tsx` 负责桌面无边框窗口的侧栏和紧凑布局的底部导航。手机和窄窗口共用紧凑布局，切换规则见 `state.ts`。
- `app/ui/features/` 按需求池、看板、人员和报告、编辑器、设置拆分页面。`app/ui/shared/` 放任务卡片、时间轴和文字样式等跨页面组件。
- `app/ui/locales/` 存放按功能分组的 `en.yml` 和 `zh-Hans.yml`。新增界面文案用 `nsgo/i18n` 的 `t()`，两种语言同步补键并保持占位符一致。nsgo-tsx 从 `App.tsx` 同级的 `locales/` 加载翻译，移动入口时同步检查 `i18n.dir` 和 `go:embed`。
- `internal/selection/` 按平台封装前台选区和应用名称。`internal/workspace/capture.go` 管理全局快捷键、超时和采集请求。只在触发时读取选区，保留密码框检查和草稿保护。
- `internal/workspace/` 通过 `hopper/native` 向 TSX 注册 `Workspace`，处理本地持久化、编辑保存、负荷预览和视图数据组装。原生端使用应用数据目录下的 `hopper.sqlite3`，Web 端通过 IndexedDB 保存 SQLite 镜像。调整表结构时需升级 `user_version` 并兼容旧版 `hopper.tasks` 和 `hopper.preferences` 的首次导入。
- `internal/workspace/backup*.go`、`webdav.go` 负责本机与 WebDAV 业务快照、恢复前安全副本及事务替换。勿把凭据、设备设置或本机草稿写入快照。`export*.go` 负责报告分组、Markdown 和 XLSX 生成及各平台交付。
- `internal/planner/` 放任务校验、周期运算、排期、人员负荷与报表计算。业务规则写在 Go，TSX 负责展示与交互，通用控件优先复用 `nsgo/ui` 和 `nsgo/base`。
- `app/app_test.go` 覆盖业务流程、手机布局和桌面窗口。`app/ux_continuity_test.go` 覆盖筛选、多选、分派保护和备份恢复。`internal/planner/planner_test.go` 验证排期和报告规则。
- `doc/` 存放设计规范、打磨记录和 `design-demos/` 下的早期 HTML 原型及截图。

## 本机环境

- Go 必须 >= 1.27.5。`D:\dev\env\go\bin\go.exe` 是 1.27.4，直接用会被 nsgo 拒（`GOTOOLCHAIN=local`）；可用工具链在
  `D:\dev\crates\go\mod\golang.org\toolchain@v0.0.1-go1.27.5.windows-amd64\bin`，跑命令前把它加到 PATH 前面。
- `nsgo.exe` 装在 `C:\Users\HP\go\bin`，不在 PATH。
