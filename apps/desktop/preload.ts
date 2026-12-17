import { contextBridge, ipcRenderer } from "electron";
import type { Api } from "./api.ts";

const api: Api = {
  load: () => ipcRenderer.invoke("load"),
  save: (profile) => ipcRenderer.invoke("save", profile),
  arm: (enabled) => ipcRenderer.invoke("arm", enabled),
  permissions: () => ipcRenderer.invoke("permissions"),
  audio: () => ipcRenderer.invoke("audio"),
  importProfile: () => ipcRenderer.invoke("import"),
  exportProfile: () => ipcRenderer.invoke("export"),
  onState: (fn) => {
    ipcRenderer.on("state", (_, state) => fn(state));
  },
  onLog: (fn) => {
    ipcRenderer.on("log", (_, entry) => fn(entry));
  },
};
contextBridge.exposeInMainWorld("deck", api);
