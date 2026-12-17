<div align="center">

<img src="assets/logo.png" width="124" height="124" alt="Native File Drag logo" />

# Native File Drag

**把 Obsidian 里的真实文件直接拖出去 —— 支持 Finder、Windows 资源管理器、AI 对话框与任意桌面应用。**

[![Desktop tests](https://github.com/crisxuan/native-file-drag/actions/workflows/test.yml/badge.svg)](https://github.com/crisxuan/native-file-drag/actions/workflows/test.yml)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-7c3aed)
![Obsidian](https://img.shields.io/badge/Obsidian-1.15.1%2B-8b5cf6)
![License](https://img.shields.io/badge/license-MIT-4f46e5)

[English](README.md) &nbsp;·&nbsp; **简体中文**

<br />

<img src="assets/promo.webp" width="100%" alt="Native File Drag 宣传演示" />

</div>

---

## 为什么需要 Native File Drag？

默认情况下，从 Obsidian 往外部应用拖动笔记，落下的只是一个 `obsidian://open?vault=...` 链接文本，而不是本地真实文件。拖进 AI 助手、Slack、浏览器或桌面文件夹时，只能先右键「在系统资源管理器中显示」，再切出去二次拖拽。

| 操作场景 | Obsidian 默认行为 | 安装 Native File Drag 后 |
| --- | --- | --- |
| 拖笔记到 AI 对话框 / 微信 / 浏览器 | 只粘贴 `obsidian://open?...` 链接 | 直接上传真实的 `.md` 或附件原文件 |
| 拖笔记到 Finder / 资源管理器 | 无法作为文件接收 | 原生拖出并复制真实本地文件 |
| 多选批量拖出 | 只有多行链接文本 | 整组真实文件一次性拖出 |
| 拖文件名到库内其他文件夹 | 库内移动文件 | 依然正常移动，互不冲突 |

---

## 核心特性

- **右侧无键拖出手柄** — 鼠标移到「文件」面板任意条目上，拖住右侧出现的**文件向上箭头**即可直接拖出原文件，无需按住任何快捷键。
- **笔记顶栏快捷按钮** — 每个 Markdown 笔记顶栏（含分屏和独立弹出窗口）都会显示同名图标：**单击**在文件列表中定位当前笔记，**按住拖动**直接拖出当前 `.md` 文件（可在设置中随时关闭）。
- **库内移动 + 外部导出两不误** — 拖文件名仍按 Obsidian 原生逻辑整理文件夹；即便开启「直接拖出」模式，拖回库内其他文件夹或编辑器也会桥接 `dragManager`，继续正常移动文件或插入双链。
- **支持虚拟滚动的批量多选** — 多选笔记后拖动任意已选条目的手柄即可整组导出，滚出视区的已选文件也会一并带上；如果误选了文件夹或无法读取完整选集，会给出提示而不会只拖出一部分。
- **库内边界校验 · 零依赖纯本地** — 移交系统前校验真实路径，自动拦截指向库外的符号链接与目录联接（Junction）；零 npm 依赖、零遥测、无需账号。

---

## 安装指南

1. 前往 [Releases 最新版本](../../releases/latest) 下载安装包 ZIP，解压后把 `native-file-drag` 文件夹放进 `<你的笔记库>/.obsidian/plugins/`（确保包含 `main.js`、`manifest.json` 和 `styles.css`）。
2. 在 **Obsidian 桌面端 1.15.1 及以上版本**中，打开 **设置 → 社区插件**，刷新列表并启用 **Native File Drag**。
3. 如果之前装过旧版 `Windows File Drag` 或本地 macOS 试用版，请先停用旧插件，再在合并版中重新配置习惯的触发方式。

---

## 设置说明

| 设置项 | 说明 |
| --- | --- |
| **语言（Language）** | 默认英文，选择 **简体中文** 后设置页、顶栏提示与通知会立即切换。 |
| **拖出方式（Drag trigger）** | **拖出手柄 + 平台快捷键** *(默认)*：拖动右侧手柄无需按键；或在文件名上按住 `Option`（macOS）/ `Ctrl`（Windows）拖出。<br>**直接拖出**：直接拖动文件名即可拖出真实文件，拖回库内文件夹或编辑器仍可移动或插链（最推荐 macOS 使用；Windows 下系统 `DoDragDrop` 拖拽时会阻塞渲染进程，建议保持默认的「手柄 + Ctrl」以兼顾库内移动）。<br>**只用拖出手柄**：禁用文件名快捷键。<br>**自定义修饰键**：可选 `Option/Alt`、`Control/Ctrl`、`Shift`、`Command`（macOS）。macOS 下 Control 点按可能呼出右键菜单，建议改用 `Option`。 |
| **笔记顶栏按钮** | 控制是否在 Markdown 笔记顶栏显示定位/拖出图标（默认开启）。 |
| **检查原生拖拽支持** | 检测当前 Obsidian 宿主环境是否开放了所需的 Electron 原生拖拽接口。 |

---

## 兼容性与隐私

- **支持平台**：Obsidian 桌面端 `1.15.1+`（**macOS** 与 **Windows**；Linux 下会自动隐藏不可用的拖拽选项）。
- **不干扰内联重命名**：文件处于重命名状态时，拖拽完全交还给 Obsidian。
- **接口说明**：插件依赖 Obsidian 文件列表 / `dragManager` 内部接口与 Electron `webContents.startDrag` 桥接，后续可能随 Obsidian 更新调整；拖入后的具体行为由目标接收应用决定。
- **纯本地运行**：仅在当前笔记库的插件配置中保存 `language`、`trigger`、`headerButton` 三项偏好，无任何联网请求或数据上传。

---

## 本地开发

需要 **Node.js 22+**（零外部依赖）：

```bash
npm test
```

根目录的 [`main.js`](main.js) 即为可读源码与最终发布文件（内嵌拖拽图标）。[GitHub Actions](.github/workflows/test.yml) 会在 macOS 与 Windows 上自动运行全套测试。

---

<div align="center">
  <sub>本项目基于 <a href="LICENSE">MIT 协议</a>开源 · 基于 <a href="https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop/">Electron Native File Drag &amp; Drop</a></sub>
</div>
