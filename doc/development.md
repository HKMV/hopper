# 开发与构建

[返回首页](../README.md) · [技术方案](architecture.md) · [技术探索](technical-notes.md)

## 启动

使用 [go.mod](../go.mod) 指定的 Go 1.27.5 或更高版本。以下命令均在仓库根目录运行，首次执行会下载依赖。`go tool nsgo` 使用项目声明的工具版本。

```sh
# 本机原生窗口，保存后热重载
go tool nsgo dev ./app

# Web 开发模式
go tool nsgo dev -target web ./app
```

`app/` 是 nsgo 应用目录，参数放在 `./app` 前面。进入 `app/` 后执行 nsgo 命令时省略末尾的 `./app`。模块级测试仍从仓库根目录运行。

## 验证

| 范围 | 命令 |
| --- | --- |
| 翻译目录、Go 静态检查和 TSX 类型 | `go tool nsgo check ./app` |
| 整个 Go 模块 | `go test -count=1 ./...` |
| 工作区业务包 | `go test -count=1 ./internal/workspace/...` |
| 无头界面回归 | `go tool nsgo test ./app` |
| 浏览器回归 | `go tool nsgo test -target web ./app` |
| Windows 原生窗口回归 | `go tool nsgo test -target windows ./app` |

[app_test.go](../app/app_test.go) 保留 `TestMain` 和顶层测试入口，场景按功能放在 [internal/uitest/](../internal/uitest/)。例如只验证需求池视图与滚动位置，可运行以下命令。

```sh
go tool nsgo test -run '^TestPoolSavedViewAndScroll$' ./app
```

Go 单元测试与被测代码同包。涉及数据持久化的测试使用 [testdb](../internal/workspace/testdb/) 创建隔离会话。改动响应式布局时，同时检查窄屏、平板、桌面和中英文。需要核对实际绘制效果时，使用浏览器或目标平台的窗口测试。

## 常规构建

```sh
# 构建配置文件列出的目标，需具备相应平台的工具链
go tool nsgo build ./app

# 只构建指定目标
go tool nsgo build -target windows_x64,android_arm64 ./app
```

[nsgo.yaml](../app/nsgo.yaml) 配置应用标识、图标、热重载、语言目录和目标平台。`build.output` 相对该文件解析，`../dist` 对应仓库根目录的 `dist/`，发行包位于 `dist/releases/`。Android 需要 SDK 和 NDK。`.nsgo/` 和 `dist/` 都是生成目录。

## 小体积构建

在 PowerShell 7 中运行 [build-compact.ps1](../scripts/build-compact.ps1)。默认目标为 Windows x64，脚本也支持 Android ARM64 和 Web。输出位于 `dist/compact/releases/`。

```powershell
# 生成 nsgo 标准格式的 Windows 安装包
./scripts/build-compact.ps1

# 同时生成 Inno Setup 安装包、7-Zip 免安装包和 Android、Web 产物
./scripts/build-compact.ps1 -Target windows_x64,android_arm64,web -InnoSetup ISCC.exe -SevenZip 7z.exe

# 跳过 nsgo-tsx 组件裁剪，排查运行时缺失问题
./scripts/build-compact.ps1 -FullRuntime
```

`-InnoSetup` 和 `-SevenZip` 可传入可执行文件的完整路径。Inno Setup 需支持 `x64compatible` 并提供 `Languages/ChineseSimplified.isl`，可参考 [6.3.1 对应的中文翻译](https://github.com/jrsoftware/issrc/blob/is-6_3_1/Files/Languages/Unofficial/ChineseSimplified.isl)。

项目启用了外部 `go.work` 或替换了 `nsgo-tsx` 模块时，可用 `-FullRuntime`。该参数仅跳过按需裁剪，脚本仍关闭 Go 内联。要保留默认内联优化，请使用常规构建。裁剪范围与升级检查见[技术探索](technical-notes.md#安装包体积)。

### Windows 安装与升级

| 文件名后缀 | 使用场景 |
| --- | --- |
| `windows-x64-setup.exe` | nsgo 标准安装包，已有标准版继续用这种包升级。 |
| `windows-x64-compact-setup.exe` | 首次安装可选 Inno Setup，以后用同类包升级。它会检查当前用户的 nsgo 卸载记录，避免两个卸载器管理同一程序。 |
| `windows-x64-portable.7z` | 解压后运行 `Hopper.exe`。 |

三种方式共用当前用户的应用数据目录。免安装包仍使用该目录保存数据。
