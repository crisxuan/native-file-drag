"use strict";

const { FileSystemAdapter, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, setIcon, setTooltip } = require("obsidian");
const fs = require("node:fs");
const path = require("node:path");

// Embed the drag icon because community installs only fetch standard release assets.
const DRAG_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAoCAYAAACfKfiZAAAAU0lEQVR4nGNgGAVowD008z+tMNEO+Pj1J9XxqANGHTDqgFEHjDpg1AFkO0C/fg3ZeHiEwKgDRh0wmgtGHTDqgNFcMOqAUQeMOmBAHDCgQzQjDgAA7TlrOdBtGoIAAAAASUVORK5CYII=";
const EXPLORER = '.workspace-leaf-content[data-type="file-explorer"]';
const FILE_ROW = ".nav-file-title[data-path]";
const HANDLE_ROW_CLASS = "native-file-drag-handle-row";
const HANDLE_PRESSED_CLASS = "native-file-drag-handle-pressed";
const nativeDragByWindow = new WeakMap();
const TRIGGERS = { alt: "altKey", ctrl: "ctrlKey", shift: "shiftKey", command: "metaKey" };
const IS_MAC = process.platform === "darwin";
const IS_SUPPORTED = IS_MAC || process.platform === "win32";
const DEFAULT_TRIGGER = IS_MAC ? "alt" : "ctrl";
const TEXT = {
  en: {
    language: "Language",
    trigger: "Drag trigger",
    triggerDescription: "Drag the right-side handle to export a file without keys, or choose how dragging the file name behaves. Direct drag exports files to other apps while still moving files dropped on folders inside Obsidian.",
    controlHint: "On macOS, Control-click can open the context menu; try Option if it interferes.",
    default: "Handle + platform shortcut",
    ctrl: IS_MAC ? "Control + drag" : "Ctrl + drag",
    alt: IS_MAC ? "Option + drag" : "Alt + drag",
    shift: "Shift + drag",
    command: "Command + drag",
    handle: "Drag handle only (no filename shortcut)",
    none: "Direct drag (export outside, move inside Obsidian)",
    handleTitle: "Drag from here to send the original file",
    headerButton: "Note header button",
    headerButtonDescription: "Show a button in Markdown note headers to reveal the note in File Explorer on click or drag the real file out.",
    headerTitle: "Click to reveal note in File Explorer. Drag to another app.",
    check: "Check native drag support",
    ready: "The native drag interface is available.",
    unsupportedPlatform: "Native file drag is available on macOS and Windows.",
    bridgeUnavailable: "This Obsidian installation does not expose the native drag interface.",
    selectionUnavailable: "The full file selection is unavailable for native drag. Clear the selection to drag one file.",
    foldersUnsupported: "Native drag supports files only. Deselect folders and try again.",
    fileUnavailable: "A selected file is missing, unavailable, or outside this vault.",
    dragFailed: "Native file drag could not start. Use Show in system explorer to drag the file from there.",
    saveFailed: "Could not save Native File Drag settings.",
  },
  "zh-CN": {
    language: "语言",
    trigger: "拖出方式",
    triggerDescription: "拖动文件右侧的手柄无需按键即可拖出原始文件；选用「直接拖出」时，拖到外部应用会导出真实文件，拖回 Obsidian 库内文件夹仍可正常移动。",
    controlHint: "在 macOS 上，按住 Control 点按可能会打开右键菜单；如果影响拖拽，可改用 Option。",
    default: "拖出手柄 + 平台快捷键",
    ctrl: IS_MAC ? "Control + 拖拽" : "Ctrl + 拖拽",
    alt: IS_MAC ? "Option + 拖拽" : "Alt + 拖拽",
    shift: "Shift + 拖拽",
    command: "Command + 拖拽",
    handle: "只用拖出手柄（禁用文件名快捷键）",
    none: "直接拖出（拖出到外部，库内仍可移动）",
    handleTitle: "拖住此处，将原始文件拖到其他应用",
    headerButton: "笔记顶栏按钮",
    headerButtonDescription: "在 Markdown 笔记顶栏显示按钮：点击在文件列表中定位笔记，拖动直接拖出真实文件。",
    headerTitle: "点击在文件列表中显示笔记，或拖到其他应用。",
    check: "检查原生拖拽支持",
    ready: "原生拖拽接口可用。",
    unsupportedPlatform: "原生文件拖出支持 macOS 和 Windows。",
    bridgeUnavailable: "当前 Obsidian 安装未提供原生拖拽接口。",
    selectionUnavailable: "无法读取完整选集。清除选中状态后可以拖出单个文件。",
    foldersUnsupported: "原生拖拽仅支持文件。请取消选中文件夹后再试。",
    fileUnavailable: "选中的文件不存在、不可用或位于当前库之外。",
    dragFailed: "无法发起原生文件拖拽。可在系统文件管理器中显示该文件，再从那里拖出。",
    saveFailed: "无法保存 Native File Drag 的设置。",
  },
};

function loadSettings(data) {
  const trigger = data?.trigger;
  const validTrigger = typeof trigger === "string"
    && (trigger === "default" || trigger === "handle" || trigger === "none" || Object.hasOwn(TRIGGERS, trigger));
  return {
    language: data?.language === "zh-CN" ? "zh-CN" : "en",
    trigger: validTrigger ? trigger : "default",
    headerButton: data?.headerButton !== false,
  };
}

function matchesTrigger(event, trigger) {
  if (trigger === "handle") return false;
  if (trigger === "none") return true;
  const activeKey = trigger === "default" || (trigger === "command" && !IS_MAC)
    ? DEFAULT_TRIGGER
    : trigger;
  return Object.entries(TRIGGERS).every(([key, property]) => Boolean(event[property]) === (key === activeKey));
}

// Reject junctions and symlinks that would drag a file from outside the vault.
function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== "" && relative !== ".."
    && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function getDragPaths(row, view) {
  const draggedPath = row.getAttribute("data-path");
  // Obsidian keeps selected rows in the tree even when virtual scrolling detaches them.
  const selection = view?.tree?.selectedDoms;
  if (typeof selection?.[Symbol.iterator] === "function") {
    const paths = Array.from(selection, (item) => item?.file?.path);
    if (paths.includes(draggedPath)) {
      return paths.every((file) => typeof file === "string" && file.length > 0) ? paths : null;
    }
  }
  // Mounted rows alone cannot tell us whether the selection is complete.
  return row.classList.contains("is-selected") ? null : [draggedPath];
}

function resolveFiles(vault, paths) {
  const adapter = vault.adapter;
  if (!(adapter instanceof FileSystemAdapter)) return null;

  try {
    const root = path.resolve(adapter.getBasePath());
    const realRoot = fs.realpathSync(root);
    const files = [];
    const entries = [];
    for (const relative of new Set(paths)) {
      if (!relative || path.isAbsolute(relative)) return null;
      const entry = vault.getFileByPath(relative);
      if (!entry) return null;
      const absolute = path.resolve(adapter.getFullPath(entry.path));
      if (!isInside(root, absolute)) return null;
      const realFile = fs.realpathSync(absolute);
      if (!isInside(realRoot, realFile) || !fs.statSync(realFile).isFile()) return null;
      files.push(absolute);
      entries.push(entry);
    }
    return { files, entries };
  } catch {
    return null;
  }
}

function canonicalPath(filePath) {
  let resolved = path.resolve(filePath);
  try {
    resolved = fs.realpathSync(resolved);
  } catch {
    // Keep path.resolve() when the path does not exist on the test host.
  }
  resolved = resolved.normalize("NFC");
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function getDroppedFilePaths(dataTransfer, window) {
  let files = [...(dataTransfer?.files ?? [])];
  if (!files.length && dataTransfer?.items) {
    files = Array.from(dataTransfer.items)
      .filter((item) => item?.kind === "file")
      .map((item) => item.getAsFile?.())
      .filter(Boolean);
  }
  if (!files.length) return null;
  let getPathForFile = window?.electron?.webUtils?.getPathForFile;
  if (typeof getPathForFile !== "function") {
    try {
      getPathForFile = window?.require?.("electron")?.webUtils?.getPathForFile;
    } catch {
      getPathForFile = undefined;
    }
  }
  const paths = [];
  for (const file of files) {
    let filePath = "";
    if (typeof getPathForFile === "function") {
      try { filePath = getPathForFile(file) || ""; } catch { filePath = ""; }
    }
    if (!filePath && typeof file?.path === "string") filePath = file.path;
    if (!filePath) return null;
    paths.push(canonicalPath(filePath));
  }
  return paths;
}

function matchesActiveDragFiles(dataTransfer, expectedFiles, window) {
  const dropped = getDroppedFilePaths(dataTransfer, window);
  if (!dropped || dropped.length !== expectedFiles.length) return false;
  const expected = new Set(expectedFiles.map(canonicalPath));
  return new Set(dropped).size === expected.size && dropped.every((filePath) => expected.has(filePath));
}

function buildInternalDraggable(entries) {
  if (!entries?.length) return null;
  if (entries.length === 1) {
    const file = entries[0];
    const title = typeof file.getShortName === "function"
      ? file.getShortName()
      : (file.basename || file.name || file.path);
    return { source: undefined, type: "file", icon: "lucide-file", title, file };
  }
  return {
    source: undefined,
    type: "files",
    icon: "lucide-files",
    title: `${entries.length} files`,
    files: entries,
  };
}

function getNativeDrag(window) {
  if (!window) return null;
  try {
    const cached = nativeDragByWindow.get(window);
    if (cached) {
      if (!cached.contents.isDestroyed()) return cached;
      nativeDragByWindow.delete(window);
      return null;
    }
    // Use the bridge already enabled by the host and get the source window's webContents.
    const remote = window.require("@electron/remote");
    const contents = remote.getCurrentWebContents();
    if (typeof contents?.startDrag !== "function" || contents.isDestroyed()) return null;
    const nativeImage = remote.nativeImage ?? window.require("electron").nativeImage;
    const icon = nativeImage.createFromDataURL(DRAG_ICON);
    if (icon.isEmpty()) return null;
    const nativeDrag = { contents, icon };
    nativeDragByWindow.set(window, nativeDrag);
    return nativeDrag;
  } catch {
    nativeDragByWindow.delete(window);
    return null;
  }
}

class DragSettings extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl, plugin } = this;
    const strings = plugin.strings;
    const triggerOptions = {
      default: `${strings.default} (${strings[DEFAULT_TRIGGER]})`,
      none: strings.none,
      handle: strings.handle,
      alt: strings.alt,
      ctrl: strings.ctrl,
      shift: strings.shift,
    };
    if (IS_MAC) triggerOptions.command = strings.command;
    containerEl.empty();

    new Setting(containerEl)
      .setName(strings.language)
      .addDropdown((dropdown) => dropdown
        .addOptions({ en: "English", "zh-CN": "简体中文" })
        .setValue(plugin.settings.language)
        .onChange((language) => {
          const saved = plugin.saveSettings({ language });
          this.display();
          return saved;
        }));

    if (!IS_SUPPORTED) {
      new Setting(containerEl).setDesc(strings.unsupportedPlatform);
      return;
    }

    new Setting(containerEl)
      .setName(strings.trigger)
      .setDesc(IS_MAC ? `${strings.triggerDescription} ${strings.controlHint}` : strings.triggerDescription)
      .addDropdown((dropdown) => dropdown
        .addOptions(triggerOptions)
        .setValue(Object.hasOwn(triggerOptions, plugin.settings.trigger) ? plugin.settings.trigger : "default")
        .onChange((trigger) => plugin.saveSettings({ trigger })));

    new Setting(containerEl)
      .setName(strings.headerButton)
      .setDesc(strings.headerButtonDescription)
      .addToggle((toggle) => toggle
        .setValue(plugin.settings.headerButton)
        .onChange((headerButton) => plugin.saveSettings({ headerButton })));

    new Setting(containerEl)
      .setName(strings.check)
      .setDesc(plugin.getSupportMessage())
      .addButton((button) => button.setButtonText(strings.check).onClick(() => {
        new Notice(plugin.getSupportMessage());
      }));
  }
}

module.exports = class NativeFileDrag extends Plugin {
  async onload() {
    this.settings = loadSettings(await this.loadData());
    this.pendingSave = Promise.resolve();
    this.addSettingTab(new DragSettings(this.app, this));

    if (!IS_SUPPORTED) return;
    const { workspace } = this.app;
    this.dragDocuments = new Map();
    this.headerActions = new Map();
    this.activeNativeDrag = null;
    this.handleDragStart = (event) => this.onDragStart(event);
    this.showHandle = (event) => this.onRowInteraction(event);
    this.handleDragOverCapture = (event) => this.onDocumentDragOverCapture(event);
    this.handleDropCapture = (event) => this.onDocumentDropCapture(event);
    this.handleDragOverBubble = (event) => this.onWindowDragOverBubble(event);
    this.handleDropBubble = () => this.onWindowDropBubble();
    this.handleEndOnActivity = (event) => this.onWindowActivity(event);
    this.register(() => {
      this.endActiveNativeDrag();
      for (const window of this.dragDocuments.keys()) this.unregisterDragWindow(window);
      this.clearHeaderActions();
    });
    this.registerEvent(workspace.on("window-open", (_workspaceWindow, window) => this.registerDragDocument(window.document)));
    this.registerEvent(workspace.on("window-close", (_workspaceWindow, window) => this.unregisterDragWindow(window)));
    this.registerDragDocument(workspace.containerEl.ownerDocument);
    workspace.iterateAllLeaves((leaf) => this.registerDragDocument(leaf.containerEl.ownerDocument));

    const syncHeaderActions = () => this.syncHeaderActions();
    this.registerEvent(workspace.on("layout-change", syncHeaderActions));
    this.registerEvent(workspace.on("file-open", syncHeaderActions));
    syncHeaderActions();
  }

  syncHeaderActions() {
    if (!this.headerActions) return;
    if (!this.settings.headerButton) {
      this.clearHeaderActions();
      return;
    }
    const { workspace } = this.app;
    const openViews = new Set();
    for (const leaf of workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || !view.file) continue;
      openViews.add(view);
      const action = this.headerActions.get(view);
      if (action && view.containerEl.contains(action)) continue;
      action?.remove();
      this.headerActions.set(view, this.addHeaderAction(leaf, view));
    }
    for (const [view, action] of this.headerActions) {
      if (openViews.has(view)) continue;
      action.remove();
      this.headerActions.delete(view);
    }
  }

  addHeaderAction(leaf, view) {
    let dragged = false;
    const action = view.addAction("file-up", this.strings.headerTitle, (event) => {
      // A cancelled browser drag may still produce a pointer click.
      if ((dragged && event.detail !== 0) || !view.file) return;
      if (event.detail !== 0) action.blur?.();
      this.revealFileInExplorer(leaf, view.file);
    });
    action.draggable = true;
    // Obsidian's header action cancels mousedown, which prevents Chromium from starting a drag.
    action.addEventListener("mousedown", (event) => {
      if (event.button === 0) event.stopImmediatePropagation();
    }, true);
    action.addEventListener("pointerdown", () => { dragged = false; });
    action.addEventListener("dragstart", (event) => {
      dragged = true;
      event.preventDefault();
      event.stopImmediatePropagation();
      action.blur?.();
      const file = view.file;
      if (file) this.startNativeDrag(action.ownerDocument.defaultView, [file.path], { sourceEl: action });
    });
    return action;
  }

  revealFileInExplorer(leaf, file) {
    const internalPlugins = this.app.internalPlugins;
    if (typeof internalPlugins?.getEnabledPluginById === "function") {
      internalPlugins.getEnabledPluginById("file-explorer")?.revealInFolder?.(file);
    } else if (typeof this.app.commands?.executeCommandById === "function") {
      this.app.workspace.setActiveLeaf(leaf, { focus: false });
      this.app.commands.executeCommandById("file-explorer:reveal-active-file");
    }
  }

  updateHeaderActionTitles() {
    if (!this.headerActions) return;
    const title = this.strings.headerTitle;
    for (const action of this.headerActions.values()) {
      if (typeof setTooltip === "function") {
        setTooltip(action, title);
      } else {
        action.setAttribute?.("aria-label", title);
      }
    }
  }

  clearHeaderActions() {
    if (!this.headerActions) return;
    for (const action of this.headerActions.values()) action.remove();
    this.headerActions.clear();
  }

  registerDragDocument(document) {
    const window = document.defaultView;
    if (!window || this.dragDocuments.has(window)) return;
    const handle = document.createElement("span");
    handle.className = "native-file-drag-handle";
    handle.draggable = true;
    handle.setAttribute("role", "img");
    setIcon(handle, "file-up");
    const state = { document, handle, press: null };
    handle.addEventListener("pointerdown", (event) => this.onHandlePress(event, state));
    handle.addEventListener("mousedown", (event) => {
      if (event.button === 0) event.stopPropagation();
    });
    handle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    state.clearPress = () => this.clearHandlePress(state);
    for (const type of ["pointerup", "pointercancel", "dragend"]) {
      window.addEventListener(type, state.clearPress, true);
    }
    window.addEventListener("blur", state.clearPress);
    for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup", "keydown", "pointermove"]) {
      window.addEventListener(type, this.handleEndOnActivity, true);
    }
    for (const type of ["dragenter", "dragover"]) {
      window.addEventListener(type, this.handleDragOverBubble, false);
    }
    window.addEventListener("drop", this.handleDropBubble, false);
    this.dragDocuments.set(window, state);
    document.addEventListener("dragstart", this.handleDragStart, true);
    document.addEventListener("dragenter", this.handleDragOverCapture, true);
    document.addEventListener("dragover", this.handleDragOverCapture, true);
    document.addEventListener("drop", this.handleDropCapture, true);
    document.addEventListener("pointerover", this.showHandle, true);
    document.addEventListener("pointermove", this.showHandle, true);
    document.addEventListener("focusin", this.showHandle, true);
  }

  onRowInteraction(event) {
    if (event.target?.isContentEditable) return;
    const row = event.target?.closest?.(FILE_ROW);
    if (!row?.closest(EXPLORER) || row.classList.contains("is-being-renamed")) return;
    const state = this.dragDocuments.get(row.ownerDocument.defaultView);
    if (!state || state.press) return;
    const { handle } = state;
    const label = this.strings.handleTitle;
    if (handle.parentElement === row) {
      if (handle.title !== label) {
        handle.title = label;
        handle.setAttribute("aria-label", label);
      }
      return;
    }
    handle.title = label;
    handle.setAttribute("aria-label", label);
    handle.parentElement?.classList.remove(HANDLE_ROW_CLASS);
    row.classList.add(HANDLE_ROW_CLASS);
    row.appendChild(handle);
  }

  onHandlePress(event, state) {
    const row = state.handle.parentElement;
    if (event.button !== 0 || event.isPrimary === false || !row) return;
    // Keep pressing the handle from selecting or opening the note, while letting
    // Chromium fire dragstart so we can hand off cleanly to Electron's startDrag.
    event.stopPropagation();
    this.clearHandlePress(state);
    row.classList.add(HANDLE_PRESSED_CLASS);
    state.press = { row, path: row.getAttribute("data-path") };
  }

  clearHandlePress(state) {
    const press = state?.press;
    if (!press) return;
    state.press = null;
    press.row.classList?.remove(HANDLE_PRESSED_CLASS);
  }

  unregisterDragWindow(window) {
    const state = this.dragDocuments.get(window);
    if (!state) return;
    const { document, handle } = state;
    this.clearHandlePress(state);
    for (const type of ["pointerup", "pointercancel", "dragend"]) {
      window.removeEventListener(type, state.clearPress, true);
    }
    window.removeEventListener("blur", state.clearPress);
    for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup", "keydown", "pointermove"]) {
      window.removeEventListener(type, this.handleEndOnActivity, true);
    }
    for (const type of ["dragenter", "dragover"]) {
      window.removeEventListener(type, this.handleDragOverBubble, false);
    }
    window.removeEventListener("drop", this.handleDropBubble, false);
    document.removeEventListener("dragstart", this.handleDragStart, true);
    document.removeEventListener("dragenter", this.handleDragOverCapture, true);
    document.removeEventListener("dragover", this.handleDragOverCapture, true);
    document.removeEventListener("drop", this.handleDropCapture, true);
    document.removeEventListener("pointerover", this.showHandle, true);
    document.removeEventListener("pointermove", this.showHandle, true);
    document.removeEventListener("focusin", this.showHandle, true);
    handle.parentElement?.classList.remove(HANDLE_ROW_CLASS);
    handle.parentElement?.classList.remove(HANDLE_PRESSED_CLASS);
    handle.remove();
    this.dragDocuments.delete(window);
    nativeDragByWindow.delete(window);
  }

  get strings() {
    return TEXT[this.settings.language];
  }

  saveSettings(change) {
    const previousLanguage = this.settings.language;
    const previousHeaderButton = this.settings.headerButton;
    this.settings = loadSettings({ ...this.settings, ...change });
    if (this.headerActions) {
      if (this.settings.headerButton !== previousHeaderButton) {
        this.syncHeaderActions();
      } else if (this.settings.language !== previousLanguage) {
        this.updateHeaderActionTitles();
      }
    }
    const snapshot = this.settings;
    this.pendingSave = this.pendingSave
      .then(() => this.saveData(snapshot))
      .catch(() => { new Notice(this.strings.saveFailed); });
    return this.pendingSave;
  }

  getSupportMessage() {
    if (!IS_SUPPORTED) return this.strings.unsupportedPlatform;
    const window = this.app.workspace.containerEl.ownerDocument.defaultView;
    return getNativeDrag(window) ? this.strings.ready : this.strings.bridgeUnavailable;
  }

  beginActiveNativeDrag(resolved, sourceEl, view, window) {
    this.endActiveNativeDrag();
    const dragManager = this.app.dragManager;
    if (!dragManager || dragManager.draggable) return;
    const draggable = buildInternalDraggable(resolved.entries);
    if (!draggable) return;
    const selection = view?.tree?.selectedDoms;
    const selectedEls = resolved.entries.length > 1 && typeof selection?.[Symbol.iterator] === "function"
      ? Array.from(selection, (item) => item?.selfEl || item?.el).filter(Boolean)
      : (sourceEl ? [sourceEl] : []);
    dragManager.draggable = draggable;
    if (selectedEls.length) dragManager.updateSource?.(selectedEls, "is-being-dragged");
    this.activeNativeDrag = {
      draggable,
      files: resolved.files,
      dragManager,
      window: window ?? sourceEl?.ownerDocument?.defaultView ?? null,
      cleanupTimer: null,
      cleanupTimerWindow: null,
    };
  }

  clearActiveNativeDragTimer(active) {
    if (!active || active.cleanupTimer === null) return;
    const clear = active.cleanupTimerWindow?.clearTimeout ?? globalThis.clearTimeout;
    clear?.(active.cleanupTimer);
    active.cleanupTimer = null;
    active.cleanupTimerWindow = null;
  }

  scheduleEndActiveNativeDrag(active, window, delayMs) {
    if (!active || this.activeNativeDrag !== active) return;
    if (delayMs > 0 && active.cleanupTimer !== null) return;
    this.clearActiveNativeDragTimer(active);
    const timerWindow = typeof window?.setTimeout === "function"
      ? window
      : (typeof active.window?.setTimeout === "function" ? active.window : globalThis);
    if (typeof timerWindow?.setTimeout !== "function") return;
    active.cleanupTimerWindow = timerWindow;
    active.cleanupTimer = timerWindow.setTimeout(() => {
      active.cleanupTimer = null;
      active.cleanupTimerWindow = null;
      if (this.activeNativeDrag === active) this.endActiveNativeDrag();
    }, delayMs);
  }

  endActiveNativeDrag() {
    const active = this.activeNativeDrag;
    if (!active) return;
    this.clearActiveNativeDragTimer(active);
    this.activeNativeDrag = null;
    if (active.dragManager?.draggable === active.draggable) {
      if (typeof active.dragManager.onDragEnd === "function") {
        active.dragManager.onDragEnd();
      } else {
        active.dragManager.draggable = null;
        active.dragManager.updateSource?.(null, "");
      }
    }
  }

  onWindowActivity(event) {
    const active = this.activeNativeDrag;
    if (!active) return;
    if (event.type === "pointerdown" || event.type === "mousedown") {
      this.endActiveNativeDrag();
      return;
    }
    if (event.type === "keydown") {
      if (event.key === "Escape") this.endActiveNativeDrag();
      return;
    }
    if (event.type === "pointermove" && (event.buttons & 1)) return;
    // On macOS, performDragOperation hit-tests asynchronously, so mouseup/pointerup/pointermove
    // can reach the window before the DOM drop event arrives. Defer cleanup so drops stay intact.
    this.scheduleEndActiveNativeDrag(active, event.currentTarget ?? active.window, 250);
  }

  onDocumentDragOverCapture(event) {
    const active = this.activeNativeDrag;
    if (!active) return;
    const transfer = event.dataTransfer;
    if (!transfer) return;
    const types = Array.from(transfer.types ?? []);
    if (types.length > 0 && !types.includes("Files")) {
      this.endActiveNativeDrag();
      return;
    }
    const items = transfer.items;
    const fileItemCount = items
      ? Array.from(items).filter((item) => item?.kind === "file").length
      : 0;
    if (fileItemCount > 0 && fileItemCount !== active.files.length) {
      this.endActiveNativeDrag();
      return;
    }
    this.clearActiveNativeDragTimer(active);
  }

  onWindowDragOverBubble(event) {
    const active = this.activeNativeDrag;
    if (!active || !event.defaultPrevented || !event.dataTransfer) return;
    const allowed = event.dataTransfer.effectAllowed;
    if (
      event.dataTransfer.dropEffect === "move"
      && typeof allowed === "string"
      && allowed !== "all"
      && allowed !== "uninitialized"
      && !allowed.toLowerCase().includes("move")
    ) {
      event.dataTransfer.dropEffect = allowed.toLowerCase().includes("copy") ? "copy" : "link";
    }
  }

  onDocumentDropCapture(event) {
    const active = this.activeNativeDrag;
    if (!active) return;
    this.clearActiveNativeDragTimer(active);
    const window = event.target?.ownerDocument?.defaultView ?? event.currentTarget?.defaultView ?? active.window;
    if (!matchesActiveDragFiles(event.dataTransfer, active.files, window)) {
      this.endActiveNativeDrag();
      return;
    }
    // Use a macrotask fallback instead of a microtask: Chromium runs a microtask checkpoint
    // between capture and bubble listeners on native events, which would clear draggable before
    // Obsidian's folder drop handler runs.
    this.scheduleEndActiveNativeDrag(active, window, 0);
  }

  onWindowDropBubble() {
    if (this.activeNativeDrag) this.endActiveNativeDrag();
  }

  onDragStart(event) {
    this.endActiveNativeDrag();
    const target = event.target;
    if (target?.isContentEditable) return;
    const row = target?.closest?.(FILE_ROW);
    if (!row) return;
    const window = row.ownerDocument.defaultView;
    const state = this.dragDocuments.get(window);
    const pressedRow = state?.press?.row === row;
    const pressedPath = state?.press?.path;
    const fromHandle = pressedRow || Boolean(state?.handle.contains(target));
    if (fromHandle) {
      // Cancel the HTML drag immediately so a handle gesture never turns into an obsidian:// link.
      event.preventDefault();
      event.stopImmediatePropagation();
      this.clearHandlePress(state);
      if (pressedRow && (!row.isConnected || row.getAttribute("data-path") !== pressedPath)) return;
      this.startFileDrag(row);
      return;
    }
    if (state?.press) this.clearHandlePress(state);
    if (!matchesTrigger(event, this.settings.trigger)) return;
    this.startFileDrag(row, event);
  }

  startFileDrag(row, event) {
    const window = row.ownerDocument.defaultView;
    const explorer = row.closest(EXPLORER);
    if (!explorer || row.classList.contains("is-being-renamed")) return;

    const view = this.app.workspace.getLeavesOfType("file-explorer")
      .find((leaf) => leaf.view.containerEl === explorer)?.view;
    if (view?.fileBeingRenamed) return;

    const paths = getDragPaths(row, view);
    if (!paths) {
      new Notice(this.strings.selectionUnavailable);
      return;
    }
    const { vault } = this.app;
    if (paths.some((file) => file && vault.getFolderByPath(file))) {
      new Notice(this.strings.foldersUnsupported);
      return;
    }
    this.startNativeDrag(window, paths, { explorerEvent: event, sourceEl: row, view });
  }

  startNativeDrag(window, paths, { explorerEvent, sourceEl, view } = {}) {
    const resolved = resolveFiles(this.app.vault, paths);
    if (!resolved?.files.length) {
      new Notice(this.strings.fileUnavailable);
      return;
    }
    const { files } = resolved;

    const nativeDrag = getNativeDrag(window);
    if (!nativeDrag) {
      new Notice(this.strings.bridgeUnavailable);
      return;
    }

    // Cancel the HTML drag before starting the native drag so both don't run together.
    explorerEvent?.preventDefault();
    explorerEvent?.stopImmediatePropagation();
    const { contents, icon } = nativeDrag;
    // Populate Obsidian's dragManager so dropping back onto a vault folder or editor still works.
    this.beginActiveNativeDrag(resolved, sourceEl, view, window);
    try {
      const item = { file: files[0], icon };
      if (files.length > 1) item.files = files;
      contents.startDrag(item);
    } catch {
      this.endActiveNativeDrag();
      nativeDragByWindow.delete(window);
      new Notice(this.strings.dragFailed);
    }
  }
};
