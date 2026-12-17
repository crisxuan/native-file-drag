# Native File Drag

Drag Markdown notes and attachments from Obsidian's file explorer (or the Markdown note header button) to Finder, File Explorer, and other apps that accept files. Hover over a file and drag the **file with an up arrow** on the right to another app, or click/drag the same icon in a note's header to reveal it in File Explorer or export the `.md` file directly. Drag the **file name** to a folder to move it inside Obsidian. Neither gesture needs a key. To drag several files out, select them first and use the handle on one of the selected files.

[简体中文说明](README.zh-CN.md)

## Install the preview

1. Download the [manual install ZIP](../../releases/latest) and extract the `native-file-drag` folder into `<vault>/.obsidian/plugins/`. The folder contains `main.js`, `manifest.json`, and `styles.css`.
2. In Obsidian desktop 1.15.1 or later, open **Settings → Community plugins**, refresh the installed plugins list, and enable **Native File Drag**.
3. If you installed the Windows File Drag or local macOS preview, disable it before enabling Native File Drag. Reapply any custom drag trigger in the new plugin's settings.

## Settings

- **Language** defaults to English. Select **简体中文** to switch the settings and notices to Simplified Chinese.
- **Drag trigger** defaults to **Handle + platform shortcut** (drag the right-side handle without keys, or hold Option on macOS / Ctrl on Windows while dragging the file name). Choose **Direct drag** to export files to other apps when dragging any file name while still letting drops onto folders or editors inside Obsidian move files or insert links. Choose **Drag handle only** to disable filename shortcuts. On macOS, Control-click can open the context menu; use Option if it interferes.
- **Note header button** adds a **file with an up arrow** icon to Markdown note headers (including split and pop-out windows). Click it to reveal the note in File Explorer, or drag it to export the note file. Can be turned off in Settings.
- **Check native drag support** shows whether Obsidian exposes the interface the plugin needs. The receiving app controls what it does with the file.

## Compatibility and data access

Selected files can be dragged together even when some have scrolled out of view. If the selection includes a folder or the plugin cannot read the full selection, it shows a notice instead of exporting a partial selection. Deselect folders or clear the selection to try again. Inline rename gestures stay with Obsidian.

This preview uses Obsidian's file explorer internals and an Electron bridge provided by the desktop host. Both may change in an Obsidian update. The [automated tests](https://github.com/crisxuan/native-file-drag/actions) exercise both platforms using a simulated Electron interface.

The plugin checks that each selected file resolves within the vault before passing its path to the operating system. It stores the language and trigger in the vault's plugin configuration. All processing happens locally. Native File Drag has no telemetry or account requirement.

## Development

Run `npm test` with Node.js 22 or later. There are no npm dependencies. The root `main.js` is the readable source and the exact release file. It includes the drag icon.

Native File Drag is an independent project distributed under the [MIT license](LICENSE). See the [Electron native drag documentation](https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop/) for the platform API.
