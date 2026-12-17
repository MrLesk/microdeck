import type { Profile, Trigger } from "@microdeck/core";
import type { DeviceEvent } from "@microdeck/device-codex-micro";

export type State = {
  status?: Extract<DeviceEvent, { type: "status" }>;
  reason?: string;
  needsPermission?: boolean;
  // User choice. The app only dispatches with a confirmed device status.
  enabled: boolean;
  selected: string[];
};
export type Entry = {
  time: number;
  title: string;
  detail: string;
  trigger?: Trigger;
};
export type Api = {
  load(): Promise<{ profile: Profile; state: State }>;
  save(profile: Profile): Promise<Profile>;
  arm(enabled: boolean): Promise<State>;
  permissions(): Promise<void>;
  audio(): Promise<string | undefined>;
  importProfile(): Promise<Profile | undefined>;
  exportProfile(): Promise<boolean>;
  onState(fn: (state: State) => void): void;
  onLog(fn: (entry: Entry) => void): void;
};
declare global {
  interface Window {
    deck: Api;
  }
}
