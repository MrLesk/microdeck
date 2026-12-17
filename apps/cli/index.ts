import { platformAdapter, runSession, type Adapter, type DeviceEvent } from "@microdeck/device-codex-micro";
import { encode, ReportDecoder } from "@microdeck/protocol";

const usage = "Usage: bun run list | probe [usb|ble] | monitor [usb|ble] | demo";

function display(event: DeviceEvent) {
  console.log(JSON.stringify(event));
}

// Synthetic replies use the same path through the decoder as a real keyboard.
function demoAdapter(stop: AbortController): Adapter {
  return {
    list: () => ({ devices: ["ble"], inputMonitoring: "simulated" }),
    connect(transport, receive) {
      const decoder = new ReportDecoder();
      return {
        send(packet) {
          const [request] = decoder.feed(packet);
          if (!request) throw new Error("Expected a complete status request");
          const messages = [
            { id: request.id, result: { version: "demo", layer_index: 2, battery: 95 } },
            { m: "v.oai.hid", p: { k: "AG04", act: 1 } },
            { m: "v.oai.hid", p: { k: "AG04", act: 0 } },
            { m: "v.oai.rad", p: { a: 0.25, d: 1 } },
            { m: "v.oai.rad", p: { a: 0, d: 0 } },
          ];
          for (const message of messages) {
            for (const report of encode(message, transport)) receive(report);
          }
        },
        poll: () => stop.abort(),
        close() {},
      };
    },
  };
}

async function main() {
  const [command, transport, ...extra] = process.argv.slice(2);
  if (!command || command === "--help") return console.log(usage);
  if (!["list", "probe", "monitor", "demo"].includes(command) || extra.length ||
      (transport !== undefined && transport !== "usb" && transport !== "ble") ||
      (transport && (command === "demo" || command === "list"))) throw new Error(usage);

  const stop = new AbortController();
  const adapter = command === "demo" ? demoAdapter(stop) : await platformAdapter();
  if (command === "list") return console.log(JSON.stringify(adapter.list()));
  const interrupt = () => stop.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    await runSession(adapter, { signal: stop.signal, monitor: command !== "probe", transport }, display);
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Device session failed");
  process.exitCode = 1;
});
