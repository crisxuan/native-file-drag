<div align="center">

<img src="assets/logo.svg" width="116" height="116" alt="Native File Drag logo" />

# Native File Drag

**Drag real files out of Obsidian — to Finder, File Explorer, AI chats, and any desktop app.**

[![Desktop tests](https://github.com/crisxuan/native-file-drag/actions/workflows/test.yml/badge.svg)](https://github.com/crisxuan/native-file-drag/actions/workflows/test.yml)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-7c3aed)
![Obsidian](https://img.shields.io/badge/Obsidian-1.15.1%2B-8b5cf6)
![License](https://img.shields.io/badge/license-MIT-4f46e5)

**English** &nbsp;·&nbsp; [简体中文](README.zh-CN.md)

<br />

<img src="assets/promo.webp" width="100%" alt="Native File Drag promo showcase" />

</div>

---

## Why Native File Drag?

By default, dragging a note out of Obsidian drops an `obsidian://open?vault=...` URI link instead of the actual file. External apps like AI assistants, Slack, browsers, Finder, and File Explorer receive plain text — not an attachment.

| Action | Default Obsidian | With Native File Drag |
| --- | --- | --- |
| Drag note to AI chat / Slack / Browser | Pastes `obsidian://open?...` text link | Attaches the real `.md` or media file |
| Drag note to Finder / File Explorer | Not accepted as a file | Copies the original file natively |
| Multi-select & drag out | Link list only | Exports all selected files together |
| Drag filename onto a vault folder | Moves file inside Obsidian | Still moves file inside Obsidian |

---

## Features

- **Right-Side Drag Handle** — Hover any file in Obsidian's File Explorer and grab the subtle **file-up** icon on the right to export the original file without holding any key.
- **Note Header Button** — Every Markdown note header (including split panes and pop-out windows) gets a matching icon: **click** to reveal the note in File Explorer, or **drag** to hand off the `.md` file directly. Can be toggled off in Settings.
- **Move Inside, Export Outside** — Drag filenames to organize folders inside your vault as usual. Even in **Direct drag** mode, dropping a dragged file back onto a vault folder or editor bridges Obsidian's `dragManager` to move the file or insert a link.
- **Virtual-List Batch Export** — Select multiple files and drag them together from any selected row's handle; files scrolled out of view stay included. Folders or unverified partial selections are safely rejected with a notice.
- **Vault-Safe & Zero Dependencies** — Resolves real filesystem paths before OS handoff, rejects symlinks/junctions pointing outside the vault, runs 100% locally with no telemetry, no account, and zero npm dependencies.

---

## Installation

1. Download the [latest manual install ZIP](../../releases/latest) and extract the `native-file-drag` folder into `<your-vault>/.obsidian/plugins/`. Confirm it contains `main.js`, `manifest.json`, and `styles.css`.
2. In **Obsidian Desktop 1.15.1+**, open **Settings → Community plugins**, refresh installed plugins, and enable **Native File Drag**.
3. If you previously installed `Windows File Drag` or an earlier local macOS preview, disable the old plugin first and reapply any custom trigger preferences.

---

## Settings

| Setting | Options & Behavior |
| --- | --- |
| **Language** | `English` (default) or `简体中文` — switches settings, tooltips, and notices immediately. |
| **Drag trigger** | **Handle + platform shortcut** *(default)*: drag the right-side handle with no keys, or hold `Option` (macOS) / `Ctrl` (Windows) while dragging a filename.<br>**Direct drag**: plain filename drags export real files outside while still allowing internal folder moves & editor link drops (recommended primarily on macOS; on Windows, OS `DoDragDrop` blocks the renderer during drag so **Handle + Ctrl** is recommended for seamless internal moves).<br>**Drag handle only**: disables filename shortcuts.<br>**Custom modifier**: `Option/Alt`, `Control/Ctrl`, `Shift`, or `Command` (macOS). On macOS, Control-click may open the context menu — use `Option` if it interferes. |
| **Note header button** | Show or hide the reveal/drag button in Markdown note headers (enabled by default). |
| **Check native drag support** | Verifies whether the current Obsidian desktop host exposes the required Electron native drag bridge. |

---

## Compatibility & Privacy

- **Supported platforms**: Obsidian Desktop `1.15.1+` on **macOS** and **Windows** (Linux hides unavailable drag controls cleanly).
- **Inline rename safe**: Drag gestures while renaming a file stay with Obsidian.
- **Host internals notice**: Uses Obsidian's file explorer / `dragManager` internals and Electron's `webContents.startDrag` bridge; behavior may evolve with future Obsidian updates. Receiving apps control how dropped files are handled.
- **Local only**: Stores only your plugin settings (`language`, `trigger`, `headerButton`) in the vault's plugin configuration. No network requests, no telemetry.

---

## Development

Requires **Node.js 22+** (zero npm dependencies):

```bash
npm test
```

The root [`main.js`](main.js) is both the readable source and the exact release artifact (including the embedded drag icon). The [GitHub Actions workflow](.github/workflows/test.yml) tests both macOS and Windows behaviors with a simulated Electron bridge.

---

<div align="center">
  <sub>Independent project distributed under the <a href="LICENSE">MIT License</a> · Powered by <a href="https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop/">Electron Native File Drag &amp; Drop</a></sub>
</div>
