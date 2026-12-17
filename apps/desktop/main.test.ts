import { EventEmitter } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import type { State } from "./api.ts";
import { starter } from "@microdeck/core";
import { rememberActions } from "./preference.ts";

const mac = {
  directory: "",
  device: new EventEmitter(),
  ipc: new Map<string, Function>(),
  lifecycle: new EventEmitter(),
};

vi.mock("electron", () => ({
  app: {
    setName() {},
    getPath: () => mac.directory,
    requestSingleInstanceLock: () => true,
    on: mac.lifecycle.on.bind(mac.lifecycle),
    whenReady: () => Promise.resolve(),
    quit() {},
  },
  BrowserWindow: class {
    webContents = { send: vi.fn(), on: vi.fn(), setWindowOpenHandler() {} };
    isDestroyed() {
      return false;
    }
    async loadFile() {}
  },
  dialog: { showErrorBox: vi.fn() },
  ipcMain: { handle: (name: string, fn: Function) => mac.ipc.set(name, fn) },
  utilityProcess: {
    fork: () =>
      Object.assign(mac.device, { postMessage: vi.fn(), kill: vi.fn() }),
  },
}));

async function launch() {
  vi.resetModules();
  mac.ipc.clear();
  mac.device.removeAllListeners();
  mac.lifecycle.removeAllListeners();
  await import("./main.ts");
  await vi.waitFor(() => expect(mac.device.listenerCount("message")).toBe(1));
}

function call(name: string, value?: unknown) {
  return mac.ipc.get(name)!(null, value);
}
function state(): State {
  return call("load").state;
}
const status = {
  type: "status",
  transport: "ble",
  status: { layerIndex: 2, firmware: "test" },
  roundTripMs: 60,
};
const offline = { type: "offline", reason: "disconnected" };
const select = { type: "key", key: "AG04", pressed: true };

beforeEach(async () => {
  mac.directory = mkdtempSync(join(tmpdir(), "microdeck-preference-"));
  await launch();
});

it("resumes only after fresh status, without restoring selections or held keys", async () => {
  mac.device.emit("message", status);
  expect(state().enabled).toBe(false);
  call("arm", true);
  mac.device.emit("message", select);
  expect(state().selected).toEqual(["AG04"]);
  mac.device.emit("message", offline);
  mac.device.emit("message", select);
  expect(state().status).toBeUndefined();
  expect(state().selected).toEqual([]);
  mac.device.emit("message", status);
  expect(state().enabled).toBe(true);
  expect(state().selected).toEqual([]);
  mac.device.emit("message", select);
  expect(state().selected).toEqual(["AG04"]);
  mac.lifecycle.emit("before-quit", { preventDefault() {} });
  await launch();
  mac.device.emit("message", status);
  expect(state()).toMatchObject({ enabled: true, selected: [] });
});

it("honors Pause while offline across reconnect and restart", async () => {
  mac.device.emit("message", status);
  call("arm", true);
  mac.device.emit("message", offline);
  call("arm", false);
  mac.device.emit("message", status);
  expect(state().enabled).toBe(false);
  await launch();
  mac.device.emit("message", status);
  expect(state().enabled).toBe(false);
});

it("saving even an identical profile clears the opt-in", async () => {
  mac.device.emit("message", status);
  call("arm", true);
  await call("save", starter());
  await launch();
  mac.device.emit("message", status);
  expect(state().enabled).toBe(false);
});

it("fails closed on a different profile or damaged preference", async () => {
  rememberActions(mac.directory, starter(), true);
  writeFileSync(
    join(mac.directory, "profile.json"),
    JSON.stringify({ version: 1, bindings: {}, enabled: true }),
  );
  await launch();
  expect(state().enabled).toBe(false);
  writeFileSync(join(mac.directory, "actions.json"), "{");
  await launch();
  expect(state().enabled).toBe(false);
});
