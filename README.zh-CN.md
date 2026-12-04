# Native File Drag

把鼠标移到 Obsidian「文件」面板中的笔记或附件上，拖动右侧的**文件向上箭头**，可以拖到 Finder、Windows 文件资源管理器或支持收取文件的应用。拖动**文件名**到库内文件夹则会移动笔记。两种操作都不用按键。多选后，拖动任意已选文件的手柄即可拖出整组文件。

## 安装试用版

1. 下载[安装包](../../releases/latest)，解压后把 `native-file-drag` 文件夹放进 `<笔记库>/.obsidian/plugins/`。确认里面有 `main.js`、`manifest.json` 和 `styles.css`。
2. 在 Obsidian 桌面端 1.15.1 或更新版本中，打开 **设置 → 社区插件**，刷新列表并启用 **Native File Drag**。
3. 如果装过 Windows File Drag 或本地 macOS 试用版，先停用旧插件。自定义按键可以在合并版里重新设置。

## 使用与设置

- 界面默认英文。在 **Settings → Native File Drag → Language** 选择 **简体中文**，设置和提示会立即切换。
- 默认「只用拖出手柄」。也可以为拖动文件名设置组合键；「平台快捷键」在 macOS 上使用 Option，在 Windows 上使用 Ctrl。旧版「直接拖出」自动改用手柄，普通拖拽仍由 Obsidian 处理。在 macOS 上，按住 Control 点按可能会打开右键菜单；如果影响拖拽，可改用 Option。
- 「检查原生拖拽支持」用于查看宿主接口是否可用。接收应用按自身规则处理拖入的文件。

多选时，已经滚出视区的文件也会一起拖出。如果选中了文件夹，或插件无法读取完整选集，会提示，避免只拖出一部分。可以取消选中文件夹，或清除选中状态后拖出单个文件。内联重命名时，拖拽由 Obsidian 处理。

插件使用 Obsidian 的文件列表内部接口和 Electron 桥接，两者都可能随 Obsidian 更新而变化。拖拽时会检查文件路径是否位于当前库内，再把路径交给操作系统。所有处理都在本地进行，无需账号。

[English README](README.md)
