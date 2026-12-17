"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../main.js"), "utf8");
const FIRST = "2026-11/中文 空格 #1.md";
const SECOND = "2026-11/second.md";

function loadPlugin(platform = "win32", modules = {}) {
  const notices = [];
  class FileSystemAdapter {}
  class MarkdownView {}
  class Plugin {}
  class PluginSettingTab {}
  class Notice {
    constructor(message) { notices.push(message); }
  }
  class Setting {
    constructor(container) { container.rows.push(this); }
    setName(name) { this.name = name; return this; }
    setDesc(description) { this.description = description; return this; }
    addDropdown(configure) {
      const row = this;
      configure({
        addOptions(options) { row.options = options; return this; },
        setValue(value) { row.value = value; return this; },
        onChange(callback) { row.change = callback; return this; },
      });
      return this;
    }
    addToggle(configure) {
      const row = this;
      configure({
        setValue(value) { row.value = value; return this; },
        onChange(callback) { row.change = callback; return this; },
      });
      return this;
    }
    addButton() { return this; }
  }
  function setTooltip(el, title) {
    el.setAttribute?.("aria-label", title);
    el.title = title;
  }

  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    process: { platform },
    require: (name) => name === "obsidian"
      ? { FileSystemAdapter, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, setIcon() {}, setTooltip }
      : (modules[name] ?? require(name)),
  }, { filename: "main.js" });
  return { FileSystemAdapter, MarkdownView, Plugin: module.exports, notices };
}

async function fixture(t, options = {}) {
  const runtime = loadPlugin(options.platform, options.modules);
  const root = options.root ?? fs.mkdtempSync(path.join(os.tmpdir(), "native-file-drag-"));
  const diskPath = options.modules?.["node:path"] ?? path;
  const files = [FIRST, SECOND];
  if (!options.root) {
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, "2026-11"));
    for (const name of files) fs.writeFileSync(path.join(root, name), "Test note\n");
  }

  const adapter = options.nonFilesystem ? {} : new runtime.FileSystemAdapter();
  adapter.getBasePath = () => root;
  adapter.getFullPath = (file) => diskPath.join(root, file);
  const calls = [];
  const listeners = [];
  const remoteRequests = [];
  const iconDecodes = [];
  const icon = { isEmpty: () => Boolean(options.emptyIcon) };
  function createWindow(config = {}) {
    const mounted = config.mounted ?? config.selected ?? [];
    const explorer = { querySelectorAll: () => mounted.map((file) => ({ getAttribute: () => file })) };
    const dragged = config.dragged ?? FIRST;
    const windowListeners = [];
    const window = {
      destroyed: Boolean(config.destroyed),
      windowListeners,
      setTimeout,
      clearTimeout,
      addEventListener(type, callback, capture) { windowListeners.push({ type, callback, capture }); },
      removeEventListener(type, callback, capture) {
        const index = windowListeners.findIndex((listener) => listener.type === type
          && listener.callback === callback && listener.capture === capture);
        assert.notEqual(index, -1);
        windowListeners.splice(index, 1);
      },
      dispatch(type, event) {
        for (const listener of [...windowListeners]) {
          if (listener.type === type) listener.callback(event);
        }
      },
      require(name) {
        if (name === "electron") return {
          nativeImage: { createFromDataURL: (data) => {
            assert.ok(data.startsWith("data:image/png;base64,"));
            iconDecodes.push({ source: "electron", window });
            return icon;
          } },
          webUtils: { getPathForFile: (file) => file?.realPath ?? file?.path ?? "" },
        };
        if (config.noBridge) throw new Error("No remote");
        const remote = { getCurrentWebContents: () => {
          remoteRequests.push(window);
          return {
            isDestroyed: () => window.destroyed,
            startDrag(item) {
              if (config.fail) throw new Error("Native failure");
              calls.push(item);
            },
          };
        } };
        if (config.remoteNativeImage) {
          remote.nativeImage = { createFromDataURL: (data) => {
            assert.ok(data.startsWith("data:image/png;base64,"));
            iconDecodes.push({ source: "remote", window });
            return icon;
          } };
        }
        return remote;
      },
    };
    const document = {
      defaultView: window,
      createElement() {
        const callbacks = new Map();
        let captured;
        return {
          setAttribute() {},
          addEventListener(type, callback) { callbacks.set(type, callback); },
          dispatch(type, event) { callbacks.get(type)?.(event); },
          setPointerCapture(id) { captured = id; },
          hasPointerCapture(id) { return captured === id; },
          releasePointerCapture() { captured = undefined; },
          contains(node) { return node === this; },
          closest(selector) { return this.parentElement?.matches(selector) ? this.parentElement : null; },
          remove() { this.parentElement = null; },
        };
      },
      addEventListener(type, callback, capture) { listeners.push({ doc: this, type, callback, capture }); },
      removeEventListener(type, callback, capture) {
        const index = listeners.findIndex((listener) => listener.doc === this
          && listener.type === type && listener.callback === callback && listener.capture === capture);
        assert.notEqual(index, -1);
        listeners.splice(index, 1);
      },
    };
    window.document = document;
    const classes = new Set(mounted.includes(dragged) ? ["is-selected"] : []);
    if (config.renamingRow) classes.add("is-being-renamed");
    const row = {
      isConnected: true,
      getAttribute: () => dragged,
      ownerDocument: document,
      closest: () => config.outsideExplorer ? null : explorer,
      matches: (selector) => selector === ".nav-file-title[data-path]",
      classList: { contains: (cls) => classes.has(cls), add: (cls) => classes.add(cls), remove: (cls) => classes.delete(cls) },
      appendChild(el) { el.parentElement = this; },
    };
    const event = {
      target: { closest: () => row, isContentEditable: Boolean(config.editable) },
      ctrlKey: options.platform !== "darwin",
      altKey: options.platform === "darwin",
      preventDefault() { this.cancelled = true; },
      stopPropagation() { this.stopped = true; },
      stopImmediatePropagation() { this.stopped = true; },
    };
    const leaf = {
      containerEl: { ownerDocument: document },
      view: {
        containerEl: explorer,
        tree: config.noTree ? undefined : { selectedDoms: new Set((config.selected ?? []).map((file) => ({
          file: typeof file === "string" ? { path: file } : file,
        }))) },
        fileBeingRenamed: config.renamingFile,
      },
    };
    return { window, document, event, leaf, row, listeners: () => listeners.filter((listener) => listener.doc === document) };
  }

  const main = createWindow(options);
  const existing = options.existingWindow ? createWindow(options.existingWindow) : null;
  const leaves = [main.leaf];
  if (existing) leaves.unshift(existing.leaf);
  const events = new Map();
  const cleanup = [];
  const reveals = [];
  const commandReveals = [];
  let activeLeaf;
  let fileExplorerEnabled = options.fileExplorerEnabled !== false;

  function createMarkdownLeaf(document, file) {
    const view = new runtime.MarkdownView();
    let actionCount = 0;
    Object.assign(view, {
      file: file ? { path: file, basename: path.basename(file, path.extname(file)), name: path.basename(file) } : null,
      containerEl: { contains: (action) => view.action === action },
      addAction(_icon, title, click) {
        actionCount++;
        const captureListeners = new Map();
        const bubbleListeners = new Map();
        const add = (map, type, handler) => {
          const list = map.get(type) ?? [];
          list.push(handler);
          map.set(type, list);
        };
        const action = {
          id: actionCount,
          ownerDocument: document,
          title,
          ariaLabel: title,
          blurred: 0,
          click,
          setAttribute(name, value) {
            if (name === "aria-label") this.ariaLabel = value;
          },
          blur() { this.blurred++; },
          addEventListener(type, handler, capture) {
            add(capture ? captureListeners : bubbleListeners, type, handler);
            this[type] = handler;
            if (type === "mousedown") this.capturesMouseDown = Boolean(capture);
          },
          // Mirror Chromium WHATWG target dispatch: capture listeners run before bubble listeners.
          dispatch(type, event) {
            let immediateStopped = false;
            const origStopImmediate = event.stopImmediatePropagation?.bind(event);
            event.stopImmediatePropagation = () => {
              immediateStopped = true;
              origStopImmediate?.();
            };
            for (const list of [captureListeners.get(type) ?? [], bubbleListeners.get(type) ?? []]) {
              for (const handler of list) {
                if (immediateStopped) return;
                handler(event);
              }
            }
          },
          remove() { view.action = null; },
        };
        // Mirror Obsidian's real view.addAction bubble mousedown preventDefault() listener.
        add(bubbleListeners, "mousedown", (event) => event.preventDefault());
        view.action = action;
        return action;
      },
    });
    const leaf = { view };
    leaves.push(leaf);
    return leaf;
  }

  const dragManager = {
    draggable: null,
    ended: 0,
    sources: [],
    updateSource(els, cls) { this.sources.push({ els, cls }); },
    onDragEnd() { this.ended++; this.draggable = null; this.sources.push({ els: null, cls: "" }); },
  };
  const saved = [];
  const plugin = new runtime.Plugin();
  const app = {
    dragManager,
    workspace: {
      containerEl: { ownerDocument: main.document },
      on(name, callback) { events.set(name, callback); return name; },
      iterateAllLeaves(callback) { leaves.forEach(callback); },
      getLeavesOfType: () => leaves,
      setActiveLeaf(leaf) { activeLeaf = leaf; },
    },
    commands: {
      executeCommandById(command) { commandReveals.push([command, activeLeaf]); },
    },
    vault: {
      adapter,
      getFileByPath: (p) => [...files, ...(options.extra ?? [])].includes(p) ? { path: p, basename: path.basename(p, path.extname(p)), name: path.basename(p) } : null,
      getFolderByPath: (p) => (options.folders ?? []).includes(p) ? { path: p } : null,
    },
  };
  if (!options.noInternalPlugins) {
    app.internalPlugins = {
      getEnabledPluginById: (id) => id === "file-explorer" && fileExplorerEnabled
        ? { revealInFolder: (file) => reveals.push(file) }
        : null,
    };
  }
  Object.assign(plugin, {
    app,
    loadData: async () => options.settings ?? { trigger: "default" },
    saveData: options.saveData ?? (async (data) => { saved.push(data); }),
    addSettingTab: (tab) => { plugin.tab = tab; },
    register: (callback) => cleanup.push(callback),
    registerEvent: (name) => cleanup.push(() => events.delete(name)),
  });
  await plugin.onload();
  plugin.tab.containerEl = { rows: [], empty() { this.rows = []; } };
  return { root, files, calls, ...main, existing, leaves, events, cleanup, createWindow, remoteRequests, iconDecodes,
    icon, saved, listeners, plugin, dragManager, reveals, commandReveals, createMarkdownLeaf,
    getActiveLeaf: () => activeLeaf,
    setFileExplorerEnabled: (enabled) => { fileExplorerEnabled = enabled; },
    notices: runtime.notices };
}

test("starts in English and persists an immediately applied Chinese selection", async (t) => {
  const f = await fixture(t, { settings: { language: "unknown", trigger: { toString: null } } });
  f.plugin.tab.display();
  const container = f.plugin.tab.containerEl;
  assert.equal(container.rows[0].name, "Language");
  assert.equal(container.rows[1].value, "default");
  assert.equal(container.rows[1].options.default, "Handle + platform shortcut (Ctrl + drag)");
  assert.equal(container.rows[2].value, true);
  const saveLanguage = container.rows[0].change("zh-CN");
  assert.equal(container.rows[0].name, "语言");
  assert.equal(container.rows[3].description, "原生拖拽接口可用。");
  await saveLanguage;
  assert.equal(f.saved[0].language, "zh-CN");
  await container.rows[1].change("none");
  assert.equal(f.saved[1].trigger, "none");
  const reloaded = await fixture(t, { settings: f.saved[1] });
  reloaded.plugin.tab.display();
  assert.equal(reloaded.plugin.tab.containerEl.rows[0].value, "zh-CN");
  assert.equal(reloaded.plugin.tab.containerEl.rows[1].value, "none");
  assert.equal(reloaded.plugin.tab.containerEl.rows[2].value, true);
  await reloaded.plugin.tab.containerEl.rows[0].change("en");
  assert.equal(reloaded.plugin.tab.containerEl.rows[0].name, "Language");
});

test("registers the managed drag handler only on Windows and macOS", async (t) => {
  for (const platform of ["win32", "darwin"]) {
    const f = await fixture(t, { platform });
    assert.deepEqual(f.listeners.map(({type}) => type), [
      "dragstart", "dragenter", "dragover", "drop", "pointerover", "pointermove", "focusin",
    ]);
    assert.ok(f.listeners.every(({capture}) => capture));
  }
  const linux = await fixture(t, { platform: "linux" });
  assert.equal(linux.listeners.length, 0);
  assert.equal(linux.events.size, 0);
  linux.plugin.tab.display();
  const { rows } = linux.plugin.tab.containerEl;
  assert.deepEqual(rows.filter((row) => row.options).map((row) => row.name), ["Language"]);
  assert.match(rows[1].description, /available on macOS and Windows/);
});

test("Ctrl hands the original file and embedded icon to Electron", async (t) => {
  const f = await fixture(t);
  f.listeners[0].callback(f.event);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].file, path.join(f.root, f.files[0]));
  assert.equal(f.calls[0].icon, f.icon);
  assert.equal(f.calls[0].files, undefined);
  assert.equal(fs.readFileSync(f.calls[0].file, "utf8"), "Test note\n");
});

test("the note header action reveals its own file on click, exports on drag, and updates cleanly", async (t) => {
  const f = await fixture(t, {
    platform: "darwin",
    settings: { trigger: "handle" },
    existingWindow: { selected: [FIRST, SECOND] },
  });
  const emptyLeaf = f.createMarkdownLeaf(f.document, null);
  const mainLeaf = f.createMarkdownLeaf(f.document, FIRST);
  const popoutLeaf = f.createMarkdownLeaf(f.existing.document, FIRST);
  f.events.get("layout-change")();
  assert.equal(emptyLeaf.view.action, undefined);
  assert.ok(mainLeaf.view.action);

  const { action } = popoutLeaf.view;
  assert.equal(action.draggable, true);
  assert.equal(action.capturesMouseDown, true);

  // Capture mousedown preempts Obsidian's bubble mousedown preventDefault() on primary press.
  const primaryPress = Object.assign(new Event("mousedown", { cancelable: true }), { button: 0 });
  action.dispatch("mousedown", primaryPress);
  assert.equal(primaryPress.defaultPrevented, false);

  // Secondary clicks still reach Obsidian's default mousedown handler.
  const secondaryPress = Object.assign(new Event("mousedown", { cancelable: true }), { button: 2 });
  action.dispatch("mousedown", secondaryPress);
  assert.equal(secondaryPress.defaultPrevented, true);

  // Clicking reveals view.file directly via File Explorer without mutating activeLeaf.
  action.click({ detail: 1 });
  assert.equal(f.reveals.length, 1);
  assert.equal(f.reveals[0].path, FIRST);
  assert.equal(f.getActiveLeaf(), undefined);
  assert.equal(action.blurred, 1);
  assert.equal(f.calls.length, 0);

  // When File Explorer core plugin is disabled, click does not mutate activeLeaf or call commands.
  f.setFileExplorerEnabled(false);
  action.click({ detail: 1 });
  assert.equal(f.reveals.length, 1);
  assert.equal(f.commandReveals.length, 0);
  assert.equal(f.getActiveLeaf(), undefined);
  f.setFileExplorerEnabled(true);

  // Switching files keeps the existing action and drags the current file via its own window + dragManager.
  popoutLeaf.view.file = { path: SECOND, basename: "second", name: "second.md" };
  f.events.get("file-open")();
  assert.equal(popoutLeaf.view.action, action);
  const event = f.existing.event;
  Object.assign(event, { altKey: false, ctrlKey: false });
  action.dragstart(event);
  action.click({ detail: 1 });
  assert.equal(f.reveals.length, 1);
  assert.equal(action.blurred, 3);
  assert.deepEqual(f.remoteRequests, [f.existing.window]);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].file, path.join(f.root, SECOND));
  assert.equal(f.calls[0].files, undefined);
  assert.equal(f.dragManager.draggable.type, "file");
  assert.equal(f.dragManager.draggable.file.path, SECOND);

  // Next pointerdown resets drag suppression so click works again (keyboard click keeps focus).
  action.pointerdown();
  action.click({ detail: 0 });
  assert.equal(f.reveals.length, 2);
  assert.equal(f.reveals[1].path, SECOND);
  assert.equal(action.blurred, 3);

  // Language change updates tooltip in place without rebuilding the DOM button.
  const originalId = action.id;
  await f.plugin.saveSettings({ language: "zh-CN" });
  assert.equal(popoutLeaf.view.action, action);
  assert.equal(action.id, originalId);
  assert.match(action.ariaLabel, /文件列表/);

  // Toggling headerButton off removes buttons; toggling back on restores them.
  await f.plugin.saveSettings({ headerButton: false });
  assert.equal(popoutLeaf.view.action, null);
  assert.equal(mainLeaf.view.action, null);
  await f.plugin.saveSettings({ headerButton: true });
  assert.ok(popoutLeaf.view.action);
  assert.ok(mainLeaf.view.action);

  // Closing a leaf or unloading the plugin cleans up header actions.
  f.leaves.splice(f.leaves.indexOf(popoutLeaf), 1);
  f.events.get("layout-change")();
  assert.equal(popoutLeaf.view.action, null);
  for (const clean of f.cleanup) clean();
  assert.equal(mainLeaf.view.action, null);
});

test("the note header action falls back to executeCommandById when internalPlugins is unavailable", async (t) => {
  const f = await fixture(t, { platform: "darwin", noInternalPlugins: true });
  const leaf = f.createMarkdownLeaf(f.document, FIRST);
  f.events.get("layout-change")();
  leaf.view.action.click({ detail: 1 });
  assert.deepEqual(f.commandReveals, [["file-explorer:reveal-active-file", leaf]]);
});

test("the macOS platform shortcut uses Option and an explicit Command trigger still works", async (t) => {
  const f = await fixture(t, { platform: "darwin" });
  f.plugin.tab.display();
  assert.equal(f.plugin.tab.containerEl.rows[1].options.default, "Handle + platform shortcut (Option + drag)");
  const handleDrag = f.listeners[0].callback;
  Object.assign(f.event, { altKey: false, ctrlKey: true });
  handleDrag(f.event);
  assert.equal(f.calls.length, 0);
  Object.assign(f.event, { altKey: true, ctrlKey: false });
  handleDrag(f.event);
  assert.equal(f.calls[0].file, path.join(f.root, f.files[0]));
  assert.equal(f.calls[0].icon, f.icon);
  await f.plugin.saveSettings({ trigger: "command" });
  handleDrag(f.event);
  assert.equal(f.calls.length, 1);
  Object.assign(f.event, { altKey: false, metaKey: true });
  handleDrag(f.event);
  assert.equal(f.calls.length, 2);
});

test("a Command preference uses the Windows default without changing the stored selection", async (t) => {
  const f = await fixture(t, { settings: { trigger: "command" } });
  f.plugin.tab.display();
  assert.equal(f.plugin.tab.containerEl.rows[1].value, "default");
  assert.equal(f.plugin.settings.trigger, "command");
  f.listeners[0].callback(f.event);
  assert.equal(f.calls.length, 1);
});

test("ordinary drags, combined modifiers, and other panes stay with Obsidian", async (t) => {
  const f = await fixture(t);
  for (const keys of [{ ctrlKey: false }, { shiftKey: true }, { altKey: true }, { metaKey: true }]) {
    const drag = { ...f.event, ...keys };
    f.listeners[0].callback(drag);
    assert.equal(drag.cancelled, undefined);
  }
  assert.equal(f.calls.length, 0);
  const outer = await fixture(t, { outsideExplorer: true });
  outer.listeners[0].callback(outer.event);
  assert.equal(outer.event.cancelled, undefined);
});

test("uses the selected group only when the drag starts on a selected file", async (t) => {
  const group = await fixture(t, { selected: [FIRST, SECOND, SECOND], mounted: [FIRST] });
  group.listeners[0].callback(group.event);
  assert.deepEqual([...group.calls[0].files], group.files.map((file) => path.join(group.root, file)));
  const single = await fixture(t, { selected: [SECOND] });
  single.listeners[0].callback(single.event);
  assert.equal(single.calls[0].file, path.join(single.root, FIRST));
  assert.equal(single.calls[0].files, undefined);
});

function pressHandle(f, options = {}) {
  const pointerOver = f.listeners.find((listener) => listener.doc === f.document && listener.type === "pointerover");
  pointerOver.callback(f.event);
  const handle = f.plugin.dragDocuments.get(f.window).handle;
  const press = { ...f.event, target: handle, isPrimary: true, pointerId: 1, button: 0, buttons: 1, clientX: 20, clientY: 30, ...options };
  handle.dispatch("pointerdown", press);
  return { handle, press };
}

test("an unmodified handle drag exports files while an unmodified filename drag stays with Obsidian", async (t) => {
  for (const [platform, settings] of [["darwin", {}], ["win32", { trigger: "handle" }]]) {
    const f = await fixture(t, { platform, settings, selected: [FIRST, SECOND], mounted: [FIRST] });
    f.event.ctrlKey = f.event.altKey = false;
    const [drag] = f.listeners;
    drag.callback(f.event);
    assert.equal(f.event.cancelled, undefined);
    assert.equal(f.calls.length, 0);

    const { handle, press } = pressHandle(f);
    assert.equal(handle.parentElement, f.row);
    assert.equal(handle.draggable, true);
    assert.equal(press.cancelled, undefined);
    assert.equal(press.stopped, true);
    assert.equal(f.row.classList.contains("native-file-drag-handle-pressed"), true);

    const handleDrag = { ...f.event, target: handle };
    drag.callback(handleDrag);
    assert.equal(handleDrag.cancelled, true);
    assert.equal(handleDrag.stopped, true);
    assert.equal(f.row.classList.contains("native-file-drag-handle-pressed"), false);
    assert.equal(f.calls.length, 1);
    assert.deepEqual([...f.calls[0].files], [FIRST, SECOND].map((file) => path.join(f.root, file)));
  }
});

test("direct drag exports files on plain filename drags without holding a key", async (t) => {
  for (const platform of ["darwin", "win32"]) {
    const f = await fixture(t, { platform, settings: { trigger: "none" } });
    assert.equal(f.plugin.settings.trigger, "none");
    f.event.ctrlKey = f.event.altKey = false;
    f.listeners[0].callback(f.event);
    assert.equal(f.event.cancelled, true);
    assert.equal(f.event.stopped, true);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].file, path.join(f.root, FIRST));
  }
});

test("when Chromium targets the draggable row during a handle press it does not export an Obsidian link", async (t) => {
  const f = await fixture(t, { platform: "darwin", settings: { trigger: "handle" } });
  pressHandle(f);
  f.event.altKey = false;
  f.listeners[0].callback(f.event);
  assert.equal(f.event.cancelled, true);
  assert.equal(f.event.stopped, true);
  assert.equal(f.row.classList.contains("native-file-drag-handle-pressed"), false);
  assert.equal(f.calls[0].file, path.join(f.root, FIRST));
});

test("release, cancellation, blur and a detached row clear handle press state", async (t) => {
  const f = await fixture(t, { settings: { trigger: "handle" } });
  f.event.ctrlKey = f.event.altKey = false;
  for (const cancel of ["pointerup", "pointercancel", "dragend", "blur"]) {
    pressHandle(f);
    assert.equal(f.row.classList.contains("native-file-drag-handle-pressed"), true);
    f.window.dispatch(cancel, {});
    assert.equal(f.row.classList.contains("native-file-drag-handle-pressed"), false);
    const drag = { ...f.event };
    f.listeners[0].callback(drag);
    assert.equal(drag.cancelled, undefined);
    assert.equal(f.calls.length, 0);
  }
  pressHandle(f);
  f.row.isConnected = false;
  const detachedDrag = { ...f.event };
  f.listeners[0].callback(detachedDrag);
  assert.equal(detachedDrag.cancelled, true);
  assert.equal(f.calls.length, 0);
});

test("a handle with an unavailable bridge does not fall through to a filename drag", async (t) => {
  const f = await fixture(t, { noBridge: true, settings: { trigger: "handle" } });
  pressHandle(f);
  f.listeners[0].callback(f.event);
  assert.equal(f.event.stopped, true);
  assert.equal(f.calls.length, 0);
  assert.match(f.notices[0], /does not expose/);
});

test("prefers remote.nativeImage when available to avoid cross-process icon serialization", async (t) => {
  const f = await fixture(t, { platform: "darwin", remoteNativeImage: true });
  f.listeners[0].callback(f.event);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.iconDecodes.map(({ source }) => source), ["remote"]);
});

test("keeps Obsidian internal folder moves working during native drag and cleans up for external drops", async (t) => {
  const f = await fixture(t, { platform: "darwin", settings: { trigger: "none" } });
  const dragOver = f.listeners.find((l) => l.doc === f.document && l.type === "dragover");
  const drop = f.listeners.find((l) => l.doc === f.document && l.type === "drop");
  f.event.altKey = false;
  f.listeners[0].callback(f.event);

  assert.equal(f.dragManager.draggable.type, "file");
  assert.equal(f.dragManager.draggable.file.path, FIRST);

  // Modifier keys during drag (e.g. Option/Shift in Obsidian) must not cancel the active drag.
  f.window.dispatch("keydown", { type: "keydown", key: "Alt" });
  assert.equal(f.dragManager.draggable.file.path, FIRST);

  // Dragging over a vault folder keeps dragManager.draggable alive even if macOS also exposes string items.
  const folderOver = { dataTransfer: { types: ["Files", "text/uri-list"], items: [{ kind: "file" }, { kind: "string" }] } };
  dragOver.callback(folderOver);
  assert.equal(f.dragManager.draggable.file.path, FIRST);

  // On macOS, mouseup/pointerup/pointermove(buttons:0) can arrive before async performDragOperation dispatches drop.
  f.window.dispatch("pointerup", { type: "pointerup", currentTarget: f.window });
  f.window.dispatch("mouseup", { type: "mouseup", currentTarget: f.window });
  f.window.dispatch("pointermove", { type: "pointermove", buttons: 0, currentTarget: f.window });
  assert.equal(f.dragManager.draggable.file.path, FIRST);

  // Dropping the exact dragged file must survive Blink's microtask checkpoint between capture and target/bubble listeners!
  const sameFileDrop = {
    currentTarget: f.document,
    dataTransfer: { items: [{ kind: "file", getAsFile: () => ({ realPath: path.join(f.root, FIRST.normalize("NFD")) }) }] },
  };
  drop.callback(sameFileDrop);
  assert.equal(f.dragManager.draggable.file.path, FIRST);
  await Promise.resolve();
  assert.equal(f.dragManager.draggable.file.path, FIRST);
  // Window bubble drop clears state right after Obsidian's folder drop handler runs.
  f.window.dispatch("drop", sameFileDrop);
  assert.equal(f.dragManager.draggable, null);
  assert.equal(f.dragManager.ended, 1);

  // Even if a drop handler calls stopPropagation(), the macrotask fallback cleans up after the drop completes.
  f.listeners[0].callback(f.event);
  drop.callback({
    currentTarget: f.document,
    dataTransfer: { files: [{ realPath: path.join(f.root, FIRST) }] },
  });
  await Promise.resolve();
  assert.equal(f.dragManager.draggable.file.path, FIRST);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(f.dragManager.draggable, null);
  assert.equal(f.dragManager.ended, 2);

  // A subsequent drag followed by dropping an unrelated external file clears draggable before Obsidian handles it.
  f.listeners[0].callback(f.event);
  assert.equal(f.dragManager.draggable.file.path, FIRST);
  drop.callback({
    currentTarget: f.document,
    dataTransfer: { files: [{ realPath: path.join(f.root, SECOND) }] },
  });
  assert.equal(f.dragManager.draggable, null);
  assert.equal(f.dragManager.ended, 3);

  // Pressing Escape or starting a new click clears stale state immediately; returning mouse clears after defer window.
  f.listeners[0].callback(f.event);
  f.window.dispatch("keydown", { type: "keydown", key: "Escape" });
  assert.equal(f.dragManager.draggable, null);
  f.listeners[0].callback(f.event);
  f.window.dispatch("pointerdown", { type: "pointerdown" });
  assert.equal(f.dragManager.draggable, null);
  f.listeners[0].callback(f.event);
  f.window.dispatch("pointermove", { type: "pointermove", buttons: 1, currentTarget: f.window });
  assert.ok(f.dragManager.draggable);
  f.window.dispatch("pointermove", { type: "pointermove", buttons: 0, currentTarget: f.window });
  assert.ok(f.dragManager.draggable);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(f.dragManager.draggable, null);
});

test("coerces move dropEffect to copy on Windows when native drag only allows copyLink", async (t) => {
  const f = await fixture(t, { platform: "win32", settings: { trigger: "none" } });
  f.event.ctrlKey = false;
  f.listeners[0].callback(f.event);
  const winOver = {
    defaultPrevented: true,
    dataTransfer: { effectAllowed: "copyLink", dropEffect: "move" },
  };
  f.window.dispatch("dragover", winOver);
  assert.equal(winOver.dataTransfer.dropEffect, "copy");
});

test("cleans up dragManager state immediately if native startDrag throws", async (t) => {
  const f = await fixture(t, { fail: true, settings: { trigger: "none" } });
  f.event.ctrlKey = false;
  f.listeners[0].callback(f.event);
  assert.equal(f.dragManager.draggable, null);
  assert.equal(f.dragManager.ended, 1);
});

test("leaves mixed and unverified selections with Obsidian rather than dragging a subset", async (t) => {
  const folder = "2026-11";
  const mixed = await fixture(t, { selected: [FIRST, folder], mounted: [FIRST], folders: [folder] });
  mixed.listeners[0].callback(mixed.event);
  assert.equal(mixed.calls.length, 0);
  assert.equal(mixed.event.cancelled, undefined);
  assert.match(mixed.notices[0], /Deselect folders/);

  for (const options of [{ noTree: true }, { selected: [FIRST, {}] }]) {
    const unknown = await fixture(t, { ...options, mounted: [FIRST] });
    unknown.listeners[0].callback(unknown.event);
    assert.equal(unknown.calls.length, 0);
    assert.equal(unknown.event.cancelled, undefined);
    assert.match(unknown.notices[0], /full file selection/);
  }

  const unselected = await fixture(t, { noTree: true });
  unselected.listeners[0].callback(unselected.event);
  assert.equal(unselected.calls[0].file, path.join(unselected.root, FIRST));
});

test("leaves text dragging and file drags during inline rename with Obsidian", async (t) => {
  for (const state of [{ editable: true }, { renamingRow: true }, { renamingFile: { path: SECOND } }]) {
    const f = await fixture(t, state);
    f.listeners[0].callback(f.event);
    assert.equal(f.calls.length, 0);
    assert.equal(f.event.cancelled, undefined);
    assert.equal(f.notices.length, 0);
  }
});

test("uses the drag source window and its selection, and removes listeners on close and unload", async (t) => {
  const f = await fixture(t, { existingWindow: { selected: [SECOND] }, selected: [FIRST, SECOND] });
  const handle = (source) => f.listeners.find((listener) => listener.doc === source.document && listener.type === "dragstart").callback(source.event);
  assert.equal(f.listeners.length, 14);
  handle(f);
  handle(f.existing);
  assert.deepEqual([...f.calls[0].files], [FIRST, SECOND].map((file) => path.join(f.root, file)));
  assert.equal(f.calls[1].files, undefined);

  const opened = f.createWindow({ dragged: SECOND });
  f.leaves.push(opened.leaf);
  f.events.get("window-open")(null, opened.window);
  f.events.get("window-open")(null, opened.window);
  assert.equal(f.listeners.length, 21);
  handle(opened);
  assert.equal(f.calls[2].file, path.join(f.root, SECOND));
  assert.deepEqual(f.remoteRequests, [f.window, f.existing.window, opened.window]);
  f.events.get("window-close")(null, opened.window);
  assert.equal(f.listeners.some(({ doc }) => doc === opened.document), false);
  assert.equal(opened.window.windowListeners.length, 0);
  for (const clean of f.cleanup) clean();
  assert.equal(f.listeners.length, 0);
  assert.equal(f.window.windowListeners.length, 0);
  assert.equal(f.events.size, 0);
});

test("reuses the native bridge and icon until the source WebContents is destroyed", async (t) => {
  const f = await fixture(t);
  f.plugin.tab.display();
  f.plugin.tab.display();
  const handle = f.listeners[0].callback;
  handle(f.event);
  assert.equal(f.calls.length, 1);
  assert.equal(f.remoteRequests.length, 1);
  assert.equal(f.iconDecodes.length, 1);

  f.window.destroyed = true;
  delete f.event.cancelled;
  handle(f.event);
  assert.equal(f.calls.length, 1);
  assert.equal(f.event.cancelled, undefined);
  assert.match(f.notices[0], /does not expose/);
});

test("reports a failed write and resumes saving later settings in order", async (t) => {
  const writes = [];
  let rejectFirstWrite;
  const f = await fixture(t, { saveData: (settings) => {
    writes.push(settings);
    if (writes.length === 1) return new Promise((_, reject) => { rejectFirstWrite = reject; });
  } });
  const first = f.plugin.saveSettings({ language: "zh-CN" });
  const later = f.plugin.saveSettings({ trigger: "shift" });
  await Promise.resolve();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].trigger, "default");
  rejectFirstWrite(new Error("Write failed"));
  await Promise.all([first, later]);
  assert.deepEqual(f.notices, ["无法保存 Native File Drag 的设置。"]);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].language, "zh-CN");
  assert.equal(writes[1].trigger, "shift");
});

test("keeps Windows drive paths and Chinese filenames intact and rejects other drives", async (t) => {
  const root = "C:\\Users\\Writer\\My Vault";
  const fsMock = { realpathSync: (value) => value, statSync: () => ({ isFile: () => true }) };
  const modules = { "node:fs": fsMock, "node:path": path.win32 };
  const f = await fixture(t, { root, modules });
  f.listeners[0].callback(f.event);
  assert.equal(f.calls[0].file, `${root}\\2026-11\\中文 空格 #1.md`);
  const otherDrive = await fixture(t, { root, modules: {
    ...modules, "node:fs": { ...fsMock, realpathSync: (p) => p === root ? p : "D:\\outside.md" },
  } });
  otherDrive.listeners[0].callback(otherDrive.event);
  assert.equal(otherDrive.calls.length, 0);
  assert.equal(otherDrive.event.cancelled, undefined);
});

test("rejects a junction or symlink that points outside the vault", async (t) => {
  const f = await fixture(t, { dragged: "linked/outside.md", extra: ["linked/outside.md"] });
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "outside-vault-"));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, "outside.md"), "Outside\n");
  fs.symlinkSync(outside, path.join(f.root, "linked"), process.platform === "win32" ? "junction" : "dir");
  f.listeners[0].callback(f.event);
  assert.equal(f.calls.length, 0);
  assert.equal(f.event.cancelled, undefined);
  assert.match(f.notices[0], /outside this vault/);
});

test("preserves regular Obsidian handling if the source file or native bridge is unavailable", async (t) => {
  const missing = await fixture(t);
  fs.unlinkSync(path.join(missing.root, missing.files[0]));
  missing.listeners[0].callback(missing.event);
  assert.equal(missing.event.cancelled, undefined);
  assert.match(missing.notices[0], /missing/);
  const noBridge = await fixture(t, { noBridge: true, settings: { language: "zh-CN", trigger: "default" } });
  noBridge.listeners[0].callback(noBridge.event);
  assert.equal(noBridge.event.cancelled, undefined);
  assert.match(noBridge.notices[0], /未提供原生拖拽接口/);
});

test("rejects a non-filesystem vault or a path that now points to a directory", async (t) => {
  const remoteVault = await fixture(t, { nonFilesystem: true });
  const changed = await fixture(t);
  const filePath = path.join(changed.root, FIRST);
  fs.unlinkSync(filePath);
  fs.mkdirSync(filePath);

  for (const f of [remoteVault, changed]) {
    f.listeners[0].callback(f.event);
    assert.equal(f.calls.length, 0);
    assert.equal(f.event.cancelled, undefined);
    assert.match(f.notices[0], /unavailable/);
  }
});

test("an empty drag icon keeps macOS on the normal drag path", async (t) => {
  const f = await fixture(t, { platform: "darwin", emptyIcon: true });
  f.listeners[0].callback(f.event);
  assert.equal(f.calls.length, 0);
  assert.equal(f.event.cancelled, undefined);
  assert.match(f.notices[0], /does not expose the native drag interface/);
});

test("reports a native failure in the selected language", async (t) => {
  const f = await fixture(t, { fail: true, settings: { language: "zh-CN", trigger: "alt" } });
  Object.assign(f.event, { ctrlKey: false, altKey: true });
  f.listeners[0].callback(f.event);
  assert.equal(f.event.cancelled, true);
  assert.match(f.notices[0], /无法发起原生文件拖拽/);
  assert.equal(fs.readFileSync(path.join(f.root, f.files[0]), "utf8"), "Test note\n");
});
