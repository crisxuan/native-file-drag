# Native File Drag 0.3.1

- Add a native file drag button to Markdown note headers (click to reveal in File Explorer, drag to export the `.md` file; works across split and pop-out windows, and can be toggled in Settings).
- Bridge Obsidian's `dragManager` during native drags so dropping a dragged file back onto another folder or editor inside Obsidian still moves the file or inserts a link (including in **Direct drag** mode), while automatically clearing state for external drops from Finder / File Explorer.
- Fix handle dragging by intercepting `dragstart` whenever the handle is pressed (including when Chromium retargets the parent file row) and keeping the handle visible while pressed so pointer movement across the sidebar edge cannot cancel it.
- Default to **Handle + platform shortcut** so both the right-side handle and Option (macOS) / Ctrl (Windows) work out of the box, and restore the **Direct drag** option.
- Prefer `@electron/remote`'s main-process `nativeImage` when available.

## 0.3.0

- Drag the new handle on the right of a file row to export files without holding a key. Drag the file name to move files inside Obsidian.
- The old Any drag preference now uses the handle. Explicit shortcuts still work, and new installs use the handle by default.

## 0.2.1

- Include selected files that have scrolled out of view. If the full selection is unavailable or includes a folder, show a notice and leave the drag to Obsidian.
- Listen for file drags in popout windows, including windows open when the plugin is enabled, and leave inline rename gestures to Obsidian.
- Clarify the macOS Control-click conflict and the behavior of Any drag. Hide unavailable drag controls on Linux and keep the language selector.

## 0.2.0

One preview build for Obsidian desktop 1.15.1 or later on macOS and Windows.

- Hold Option on macOS or Ctrl on Windows to drag an original file from the file explorer. Multiple selected files can be dragged together.
- Set a different modifier or enable drag without a modifier in the plugin settings.
- Use English by default or switch to Simplified Chinese.
- The combined build uses the plugin ID `native-file-drag`. Disable the previous Windows-only or local macOS preview before you enable this build, then reapply any custom settings.

The automated tests exercise both operating systems and simulate Electron drag calls. Native drop behavior depends on the desktop host and receiving application.
