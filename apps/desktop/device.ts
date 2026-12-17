import {
  platformAdapter,
  InputMonitoringRequired,
  runSession,
  type Light,
} from "@microdeck/device-codex-micro";
import { setTimeout as delay } from "node:timers/promises";

const lights = new Map<string, Light>();
let target = 0;
process.parentPort.on("message", ({ data }) => {
  if (target !== data.layer) lights.clear();
  target = data.layer;
  if (data.light) lights.set(data.light.key, data.light);
});

async function monitor() {
  let retry = 500;
  for (;;) {
    try {
      await runSession(
        await platformAdapter(),
        {
          lightsPending: () => lights.size > 0,
          monitor: true,
          confirmLayer: true,
          takeLights(layer) {
            const next = layer === target ? [...lights.values()] : [];
            lights.clear();
            return next;
          },
        },
        (event) => {
          if (event.type === "status") {
            retry = 500;
            if (event.status.layerIndex !== target) lights.clear();
          }
          process.parentPort.postMessage(event);
        },
      );
    } catch (e) {
      lights.clear();
      process.parentPort.postMessage({
        type: "offline",
        needsPermission: e instanceof InputMonitoringRequired,
        reason: e instanceof Error ? e.message : "Device unavailable",
      });
      await delay(retry);
      retry = Math.min(10000, retry * 2);
    }
  }
}
void monitor();
