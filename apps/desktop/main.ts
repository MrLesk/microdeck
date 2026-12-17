import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  utilityProcess,
  type UtilityProcess,
} from "electron";
import { basename, join } from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, copyFile, rename, writeFile } from "node:fs/promises";
import {
  Engine,
  starter,
  slot,
  profileSchema,
  actionSchema,
  type Profile,
  type Trigger,
} from "@microdeck/core";
import {
  requestMonitoring,
  type DeviceEvent,
  type Light,
} from "@microdeck/device-codex-micro";
import { Output } from "./actions.ts";
import { controlNames } from "./labels.ts";
import { Motion } from "./motion.ts";
import { coverSender } from "./covers.ts";
import { rememberActions, remembersActions } from "./preference.ts";
import type { State } from "./api.ts";

app.setName("MicroDeck");
const root = app.getPath("userData");
const storage = join(root, "profile.json");
const audioDir = join(root, "sounds");
const engine = new Engine();
const output = new Output();
const motion = new Motion(
  coverSender(join(app.getPath("appData"), "Codex Action Bridge")),
  (detail) => log("Motion", detail),
);
let pulseTimer: ReturnType<typeof setTimeout> | undefined;
const state: State = { enabled: false, selected: [] };
let profile: Profile = starter();
let win: BrowserWindow;
let device: UtilityProcess | undefined;
let quitting = false;

function read(path: string) {
  if (statSync(path).size > 2_000_000) throw Error("Profile too large");
  const parsed = profileSchema.safeParse(
    JSON.parse(readFileSync(path, "utf8")),
  );
  if (!parsed.success) throw Error("Not a valid MicroDeck profile");
  return parsed.data;
}
async function write(path: string, p: Profile) {
  const temp = path + "." + crypto.randomUUID() + ".tmp";
  await writeFile(temp, JSON.stringify(p, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  await rename(temp, path);
}
function send(channel: string, data: unknown) {
  if (!win.isDestroyed()) win.webContents.send(channel, data);
}
function log(title: string, detail: string, trigger?: Trigger) {
  send("log", { time: Date.now(), title, detail, trigger });
}
function updateSelectors(layer: number, repeat = false) {
  const lights: Light[] = [];
  for (const [id, binding] of Object.entries(profile.bindings)) {
    if (!id.startsWith(layer + ":")) continue;
    for (const a of binding.actions) {
      if (a.type !== "toggle" || !a.color) continue;
      const on = engine.selected.has(a.key);
      lights.push({
        key: a.key,
        color: on ? a.color : "#000000",
        effect: on ? "Pulse" : "Off",
      });
    }
  }
  const sendLights = () => {
    for (const light of lights) device?.postMessage({ layer, light });
  };
  sendLights();
  clearTimeout(pulseTimer);
  if (repeat) pulseTimer = setTimeout(sendLights, 400);
}
function reset(layer = 0) {
  motion.reset();
  clearTimeout(pulseTimer);
  engine.reset(layer);
  state.selected = [];
  output.reset();
  device?.postMessage({ layer: 0 });
}
function arm(enabled: boolean) {
  reset(engine.layer);
  state.enabled = false;
  try {
    rememberActions(root, profile, enabled);
  } catch {
    send("state", state);
    dialog.showErrorBox(
      "Could not save action preference",
      "Actions are paused for this session. Check file permissions before restarting.",
    );
    return state;
  }
  state.enabled = enabled;
  if (state.status) updateSelectors(engine.layer);
  send("state", state);
  log("Actions", enabled ? "Enabled" : "Paused");
  return state;
}
function receive(
  event:
    | DeviceEvent
    | { type: "offline"; reason: string; needsPermission?: boolean },
) {
  if (quitting) return;
  if (event.type === "offline") {
    if (state.reason !== event.reason) log("Offline", event.reason);
    reset();
    state.status = undefined;
    state.reason = event.reason;
    state.needsPermission = event.needsPermission;
  } else if (event.type === "status") {
    if (!state.status && state.enabled) log("Actions", "Resumed");
    const layer = event.status.layerIndex;
    if (engine.layer !== layer) {
      reset(layer);
      if (state.enabled) updateSelectors(layer);
      log(event.transport.toUpperCase(), "Layer " + layer);
    }
    state.status = event;
    state.reason = undefined;
    state.needsPermission = false;
  } else {
    if (!state.status) return;
    const trigger = engine.input(engine.layer, event);
    if (!trigger) return;
    const binding = profile.bindings[slot(trigger)];
    const actions = state.enabled ? engine.plan(profile, trigger) : [];
    if (state.enabled) {
      motion.handle(trigger, actions, engine.selected);
      if (actions.some((a) => a.type === "toggle" && a.color))
        updateSelectors(trigger.layer, true);
    }
    const title = controlNames[trigger.control] + " · " + trigger.edge;
    const noTargets =
      actions.length > 0 &&
      actions.every((a) => a.type === "drive" && !engine.selected.has(a.key));
    log(
      title,
      !binding
        ? "Unassigned"
        : !state.enabled
          ? "Paused · " + binding.label
          : noTargets
            ? "No target selected"
            : actions.length
              ? binding.label
              : "Condition not met",
      trigger,
    );
    state.selected = [...engine.selected];
    if (actions.some((a) => a.type !== "drive" && a.type !== "toggle"))
      output.run(
        actions,
        audioDir,
        (light) => device?.postMessage({ layer: trigger.layer, light }),
        (detail) => log(title, detail),
      );
  }
  send("state", state);
}

function start() {
  if (quitting) return;
  device = utilityProcess.fork(join(__dirname, "device.cjs"));
  device.on("message", receive);
  device.once("exit", () => {
    if (quitting) return;
    receive({ type: "offline", reason: "Device process stopped. Retrying…" });
    setTimeout(start, 3000);
  });
}

function setup() {
  ipcMain.handle("permissions", async () => {
    if (!state.needsPermission) return;
    if (!(await requestMonitoring())) {
      await shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent",
      );
    }
  });
  ipcMain.handle("load", () => ({ profile, state }));
  ipcMain.handle("arm", (_, on) => {
    if (on === true && !state.status) return state;
    return arm(on === true);
  });
  ipcMain.handle("save", async (_, data) => {
    const next = profileSchema.parse(data);
    await write(storage, next);
    arm(false);
    profile = next;
    return profile;
  });
  ipcMain.handle("audio", async () => {
    const [path] = (
      await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "Audio", extensions: ["wav", "mp3", "aiff", "m4a"] }],
      })
    ).filePaths;
    if (!path) return;
    const file = basename(path);
    actionSchema.parse({ type: "sound", file });
    await mkdir(audioDir, { recursive: true });
    const dest = join(audioDir, file);
    if (existsSync(dest) && path !== dest) {
      const result = await dialog.showMessageBox(win, {
        message: "Replace the local copy of " + file + "?",
        buttons: ["Cancel", "Replace"],
      });
      if (!result.response) return;
    }
    if (path !== dest) await copyFile(path, dest);
    return file;
  });
  ipcMain.handle("import", async () => {
    const [path] = (
      await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "Profile", extensions: ["json"] }],
      })
    ).filePaths;
    if (path) return read(path);
  });
  ipcMain.handle("export", async () => {
    const choice = await dialog.showMessageBox(win, {
      message: "Export saved actions as plain text?",
      detail:
        "The file includes URLs and request bodies. Remove personal addresses and secrets before sharing it. Audio files are not included.",
      buttons: ["Cancel", "Export"],
      cancelId: 0,
    });
    if (!choice.response) return false;
    const { filePath } = await dialog.showSaveDialog(win, {
      defaultPath: "MicroDeck.json",
    });
    if (!filePath) return false;
    await write(filePath, profile);
    return true;
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => win?.focus());
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    state.enabled = false;
    reset();
    device?.kill();
    void motion.drain().finally(() => app.quit());
  });
  app.whenReady().then(async () => {
    if (existsSync(storage)) {
      try {
        profile = read(storage);
      } catch {
        dialog.showErrorBox(
          "Cannot open profile",
          "Check " + storage + ". Your file has not been changed.",
        );
        app.quit();
        return;
      }
    }
    state.enabled = remembersActions(root, profile);
    setup();
    win = new BrowserWindow({
      width: 1150,
      height: 840,
      minWidth: 930,
      minHeight: 705,
      backgroundColor: "#141519",
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 18, y: 23 },
      webPreferences: {
        preload: join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.on("render-process-gone", () => arm(false));
    await win.loadFile(join(__dirname, "index.html"));
    start();
  });
}
