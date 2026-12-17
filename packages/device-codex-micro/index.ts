import { randomInt } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import {
  controlEvent,
  encode,
  readStatus,
  ReportDecoder,
  type ControlEvent,
  type Status,
  type Transport,
} from "@microdeck/protocol";

export type DeviceInfo = { devices: Transport[]; inputMonitoring: string };
export class InputMonitoringRequired extends Error {
  constructor() {
    super(
      "Allow Input Monitoring in macOS Privacy & Security, then reopen the app.",
    );
  }
}

export async function requestMonitoring() {
  if (process.platform !== "darwin") return false;
  return (await import("./macos.ts")).requestMonitoring();
}
export type DeviceEvent =
  | {
      type: "status";
      transport: Transport;
      status: Status;
      roundTripMs: number;
    }
  | ControlEvent;

export type Adapter = {
  list(): DeviceInfo;
  connect(
    transport: Transport,
    receive: (packet: Uint8Array) => void,
  ): {
    send(packet: Uint8Array): void;
    poll(): void;
    close(): void;
  };
};

export async function platformAdapter(): Promise<Adapter> {
  if (process.platform !== "darwin")
    throw new Error("Hardware access requires macOS. Try bun run demo.");
  return import("./macos.ts");
}

export function chooseTransport(
  devices: Transport[],
  preferred?: Transport,
): Transport {
  const match = preferred ?? (devices.includes("usb") ? "usb" : "ble");
  const count = devices.filter((kind) => kind === match).length;
  if (!count)
    throw new Error(
      preferred ? "No Codex Micro on " + match : "No Codex Micro detected",
    );
  if (count > 1)
    throw new Error(
      "Multiple Codex Micro devices on " + match + ". Connect one at a time.",
    );
  return match;
}

export type SessionOptions = {
  transport?: Transport;
  monitor?: boolean;
  signal?: AbortSignal;
  confirmLayer?: boolean;
  takeLights?: (layer: number) => Light[];
  lightsPending?: () => boolean;
};

export type Light = {
  key: string;
  color: string;
  effect: "Solid" | "Pulse" | "Off";
};
export function lightMessage(lights: Light[]) {
  return {
    m: "v.oai.thstatus",
    p: lights.map(({ key, color, effect }) => {
      if (!/^AG0[0-5]$/.test(key) || !/^#[a-f0-9]{6}$/i.test(color))
        throw new Error("Invalid light");
      return {
        id: Number(key.slice(2)),
        c: parseInt(color.slice(1), 16),
        b: effect === "Off" ? 0 : 1,
        e: effect === "Pulse" ? 4 : effect === "Off" ? 0 : 1,
        s: 0.55,
      };
    }),
  };
}

// Run in the CLI or a dedicated Node worker. Polling the Mac run loop occupies
// the calling thread for up to 20 ms. Light feedback is opt-in.
export async function runSession(
  adapter: Adapter,
  options: SessionOptions,
  emit: (event: DeviceEvent) => void,
) {
  if (options.signal?.aborted) return;
  const transport = chooseTransport(adapter.list().devices, options.transport);
  const decoder = new ReportDecoder();
  const events: DeviceEvent[] = [];
  let pending: { id: number; sent: number; batch: ControlEvent[] } | undefined;
  let waiting: ControlEvent[] = [];
  let layer: number | undefined;
  let ready = false;
  let nextCheck = 0;
  let error: Error | undefined;
  const connection = adapter.connect(transport, (packet) => {
    try {
      for (const message of decoder.feed(packet)) {
        if (pending) {
          const status = readStatus(message, pending.id);
          if (status) {
            const roundTripMs = Math.round(performance.now() - pending.sent);
            const batch = pending.batch;
            pending = undefined;
            ready = true;
            events.push({ type: "status", transport, status, roundTripMs });
            // Drop ambiguous batches spanning a transition. Never route a
            // control from an old status sample or on the official layer.
            if (batch.length && roundTripMs >= 500) {
              // Never silently drop a release while a shutter may be moving.
              throw new Error("Layer confirmation delayed; actions paused");
            }
            if (layer === status.layerIndex && layer > 1) {
              events.push(...batch);
            }
            layer = status.layerIndex;
            continue;
          }
        }
        if (ready && options.monitor) {
          const event = controlEvent(message);
          if (event && options.confirmLayer) {
            if (waiting.length >= 128) throw new Error("Input queue full");
            waiting.push(event);
          } else if (event) events.push(event);
        }
      }
    } catch (cause) {
      error =
        cause instanceof Error ? cause : new Error("Invalid device response");
    }
  });

  try {
    while (!options.signal?.aborted) {
      const now = performance.now();
      if (
        pending &&
        now - pending.sent >= (options.confirmLayer ? 1000 : 3000)
      ) {
        throw new Error(
          "No matching device.status reply on " + transport + " before timeout",
        );
      }
      if (
        !pending &&
        (waiting.length || now >= nextCheck || options.lightsPending?.())
      ) {
        pending = {
          id: randomInt(1_000_000, 10_000_000),
          sent: now,
          batch: waiting,
        };
        waiting = [];
        nextCheck = now + (options.confirmLayer ? 500 : 5000);
        for (const packet of encode(
          { m: "device.status", id: pending.id },
          transport,
        )) {
          connection.send(packet);
        }
      }
      connection.poll();
      if (error) throw error;
      for (const event of events) {
        emit(event);
        if (
          event.type === "status" &&
          event.status.layerIndex > 1 &&
          options.confirmLayer
        ) {
          const lights = options.takeLights?.(event.status.layerIndex);
          if (lights?.length) {
            for (const packet of encode(lightMessage(lights), transport))
              connection.send(packet);
          }
        }
      }
      events.length = 0;
      if (ready && !options.monitor) return;
      await setImmediate();
    }
  } finally {
    connection.close();
  }
}
