<p align="center">
  <img src="internal/brand/Hopper.svg" width="80" height="80" alt="Hopper 标志">
</p>

<h1 align="center">Hopper</h1>

Hopper 是一款本地优先的需求管理工具。把订单、聊天或文档里的零散需求收进需求池，分给合适的人，再按完成日期生成周报、月报和年报。

支持桌面、手机、平板和 Web，提供中英文、明暗模式和多套主题。日常记录、拆分、排期和导出都能离线完成。

![桌面端任务看板，按待分派、进行中和已完成展示需求](doc/screenshots/desktop-board.png)

<details>
<summary>查看手机界面 · 需求池、人员负荷和周报</summary>

<p align="center">
  <a href="doc/screenshots/phone-pool.png"><img src="doc/screenshots/phone-pool.png" width="32%" alt="手机端需求池与快速收集"></a>
  <a href="doc/screenshots/phone-people.png"><img src="doc/screenshots/phone-people.png" width="32%" alt="手机端人员负荷概览"></a>
  <a href="doc/screenshots/phone-report.png"><img src="doc/screenshots/phone-report.png" width="32%" alt="手机端周报"></a>
</p>

</details>

## 录入第一条需求

以“发货单增加批次筛选”为例。

1. 在**需求池**粘贴原文，第一行默认作为标题。Windows 原生版运行时，也可在其他软件中选中文字，按 `Ctrl+Alt+H`，自动带入原文和软件名。
2. 选项目“仓储”和模块“发货”，填写**负责人**和预计工时（0.5 人天），安排到下周并保存。只想先记下需求，可以留空负责人直接保存。来源软件和来源人均为选填。
3. 在**看板**查看进度，在**人员**页检查下周负荷。周五完成的任务会出现在当周的周报中。

## 常用功能

| 想做什么 | 从哪里开始 |
| --- | --- |
| 整理需求、批量分派 | [需求池](doc/usage.md#采集与分派)支持搜索、筛选、收藏视图和暂存草稿。 |
| 细化需求、拆成子任务 | [设计与拆分](doc/usage.md#设计与拆分)支持技术方案、交互与界面设计、版本对比、查重和依赖检查。 |
| 查看谁有空、任务排在哪天 | [看板与人员](doc/usage.md#排期与负荷)提供排期建议、负荷矩阵、月历和年度热力图。 |
| 整理周报、月报和年报 | [报告](doc/usage.md#报告)可按人员、项目或模块汇总，支持编辑、复制和导出 Markdown、Excel。 |

AI 默认关闭。需要辅助设计、拆分或生成摘要时，在「设置 → AI 设置」配置模型，发送前可核对内容。

**数据按设备和浏览器站点独立保存。** 可用[本机或 WebDAV 备份](doc/usage.md#备份与恢复)迁移数据。备份文件未加密，恢复会替换本机业务数据，设备之间不会自动同步。

## 从源码运行

安装 Go 1.27.5 或更高版本，在仓库根目录任选一种方式启动。

```sh
# 本机原生应用
go tool nsgo dev ./app

# Web 开发模式
go tool nsgo dev -target web ./app
```

## 文档

- [使用指南](doc/usage.md)涵盖完整操作、快捷键、模型配置和备份恢复。
- [开发与构建](doc/development.md)列出测试命令、跨端打包和 Windows 升级方式。
- [技术方案](doc/architecture.md)介绍 nsgo TSX 与 Go 的分工、代码目录、数据迁移和排期规则。
- [技术探索](doc/technical-notes.md)记录数据库选型、Windows 选区采集和安装包体积优化的取舍。
