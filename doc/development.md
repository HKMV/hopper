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

## GitHub 发布

[Release 工作流](../.github/workflows/release.yml)在推送 `vX.Y.Z` 标签时发布正式版。`vX.Y.Z-rc.1` 等带后缀的标签会标为预发布版。两者都要求 [nsgo.yaml](../app/nsgo.yaml) 的 `version` 为对应的三段数字 `X.Y.Z`。安装包沿用这个数字版本。

先提交版本修改，再给该提交打标签。以下以 `0.2.0` 为例，`notes.md` 是本地准备的发布说明，`--cleanup=verbatim` 会保留 Markdown 标题。

```sh
git tag -a v0.2.0 -F notes.md --cleanup=verbatim
git push origin v0.2.0
```

在 GitHub 的 **Actions → Release → Run workflow** 输入已有标签可重跑。工作流按标签检出代码，依次使用附注标签全文、提交正文或提交标题作为说明。重跑会覆盖同名附件并更新说明。仓库早期的 `v0.1.0` 使用旧目录结构，无法用这套流程重建。

`nsgo check`、Go 测试和所有平台构建通过后，工作流校验产物并发布 `SHA256SUMS.txt`。只有发布任务使用 `GITHUB_TOKEN` 的 `contents: write` 权限，无需个人访问令牌。

| 平台 | 发布文件 |
| --- | --- |
| Windows x64 | 标准安装包、精简安装包、免安装 7z 和供更新使用的独立 EXE |
| Linux x64 | Debian、Arch Linux、AppImage 及其 zsync 索引 |
| macOS ARM64 | DMG，应用使用临时签名，未经 Apple 公证 |
| Android ARM64 | APK，未配置签名时文件名以 `-debug.apk` 结尾 |
| iOS | `-ios-unsigned.ipa`，自行签名后才能安装 |
| Web | 静态站点 ZIP |

### 更新签名

正式版在所有平台产物汇总后，使用 `go tool nsgo sign updates` 生成 `nsgo-update.yaml`。安装包与清单一起发布，应用从 `releases/latest/download/` 读取清单。`updates.automatic: false` 关闭框架的每日轮询，由 Hopper 根据本机偏好在每次启动时检查一次。开发和测试构建不会在启动时请求 GitHub。

[nsgo.yaml](../app/nsgo.yaml) 只保存 Ed25519 公钥。仓库的 Actions Secret `HOPPER_UPDATES_KEY` 仅注入正式版签名步骤，缺失或与公钥不符时停止发布。私钥无法从 GitHub 读回。请勿删除或直接覆盖，已安装的客户端只信任内置的公钥。独立分叉项目请用 `go tool nsgo keygen` 生成自己的密钥对，单独保管私钥，并同步修改仓库和更新地址。

独立 EXE 供 Windows 免安装版替换自身。Inno Setup 精简版需手动升级。只有使用固定签名的 Android APK 会进入清单。构建阶段可能提示单个平台的清单未签名，这是预期行为，工作流仅发布最后汇总签名的清单。

### Android 签名

正式分发前，在仓库 **Settings → Secrets and variables → Actions** 配置以下仓库密钥。保管好原始签名库，后续版本必须沿用同一签名才能覆盖安装。未配置时，每次构建使用临时测试签名。卸载测试版前先备份数据。

| Secret | 内容 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | PKCS#12 或 JKS 文件的 Base64 内容 |
| `ANDROID_KEYSTORE_PASSWORD` | 签名库密码 |
| `ANDROID_KEY_ALIAS` | 多个密钥时指定别名，只有一个时可省略 |
| `ANDROID_KEY_PASSWORD` | 私钥密码，与签名库密码相同时可省略 |

本地构建可通过 `-AndroidKeystore` 和 `-AndroidKeyAlias` 指定签名库路径和别名。nsgo 从环境变量 `NSGO_KEYSTORE_PASSWORD` 和 `NSGO_KEY_PASSWORD` 读取密码。不要把签名库、Base64 内容或密码提交到仓库。
