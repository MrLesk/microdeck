import { expect, it, vi } from "vitest";
import { encode, ReportDecoder } from "@microdeck/protocol";
import { supportsReports, wireReport } from "./interfaces.ts";
import {
  chooseTransport,
  runSession,
  lightMessage,
  type Adapter,
} from "./index.ts";

it("prefers USB and fails on absent or ambiguous devices", () => {
  expect(chooseTransport(["ble", "usb"])).toBe("usb");
  expect(chooseTransport(["ble", "usb"], "ble")).toBe("ble");
  expect(() => chooseTransport(["usb"], "ble")).toThrow();
  expect(() => chooseTransport(["usb", "usb"])).toThrow();
  expect(() => chooseTransport([])).toThrow();
});

function fixture(respond: boolean) {
  const close = vi.fn();
  const adapter: Adapter = {
    list: () => ({ devices: ["usb"], inputMonitoring: "granted" }),
    connect(kind, receive) {
      return {
        close,
        send(packet) {
          const [request] = new ReportDecoder().feed(packet);
          expect(request).toEqual({
            m: "device.status",
            id: expect.any(Number),
          });
          const result = { version: "0.7.0", layer_index: 1, battery: 95 };
          for (const id of [0, ...(respond ? [request!.id] : [])]) {
            for (const frame of encode({ id, result }, kind)) receive(frame);
          }
        },
        poll() {},
      };
    },
  };
  return { adapter, close };
}

it("selects just the report channel on split 0.7.0 USB hardware", () => {
  expect(
    [
      [8, 1],
      [2, 0],
      [64, 64],
      [7, 0],
    ].filter(([i, o]) => supportsReports(i, o)),
  ).toEqual([[64, 64]]);
  expect(supportsReports(63, 63)).toBe(true);
});

it("prefixes dedicated USB reports without changing combined USB or BLE", () => {
  const request = { m: "device.status", id: 12 };
  const usb = encode(request, "usb")[0]!;
  const ble = encode(request, "ble")[0]!;
  expect(wireReport(usb, true)).toEqual(ble);
  expect(wireReport(usb, false)).toEqual(usb);
  expect(wireReport(ble, false)).toEqual(ble);
});

it("matches our own reply and releases the handle", async () => {
  const { adapter, close } = fixture(true);
  const emit = vi.fn();
  await runSession(adapter, {}, emit);
  expect(emit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: "status", transport: "usb" }),
  );
  expect(close).toHaveBeenCalledTimes(1);
});

it("times out on unrelated replies and still closes", async () => {
  const { adapter, close } = fixture(false);
  const clock = vi
    .spyOn(performance, "now")
    .mockReturnValueOnce(0)
    .mockReturnValue(3100);
  try {
    await expect(runSession(adapter, {}, vi.fn())).rejects.toThrow(
      "No matching",
    );
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    clock.mockRestore();
  }
});

it("closes when the monitor consumer stops", async () => {
  const { adapter, close } = fixture(true);
  const stop = new AbortController();
  await runSession(adapter, { monitor: true, signal: stop.signal }, () =>
    stop.abort(),
  );
  expect(close).toHaveBeenCalledTimes(1);
});

it.each([
  [2, 2, 1],
  [3, 3, 1],
  [1, 1, 0],
  [2, 3, 0],
  [1, 0, 0],
  [0, 0, 0],
  [1, 2, 0],
  [0, 1, 0],
])(
  "confirms a fresh layer after input (%i → %i)",
  async (first, second, count) => {
    const stop = new AbortController();
    const seen: string[] = [];
    let probes = 0;
    const adapter: Adapter = {
      list: () => ({ devices: ["usb"], inputMonitoring: "granted" }),
      connect(transport, receive) {
        function reply(message: Record<string, unknown>) {
          for (const packet of encode(message, transport)) receive(packet);
        }
        return {
          poll() {},
          close() {},
          send(packet) {
            const [request] = new ReportDecoder().feed(packet);
            probes++;
            const result = {
              version: "test",
              layer_index: probes === 1 ? first : second,
            };
            reply({ id: request!.id, result });
            if (probes === 1)
              reply({ m: "v.oai.hid", p: { k: "AG04", act: 1 } });
            else stop.abort();
          },
        };
      },
    };
    await runSession(
      adapter,
      { monitor: true, confirmLayer: true, signal: stop.signal },
      (e) => seen.push(e.type),
    );
    expect(probes).toBe(2);
    expect(seen).toEqual(
      count ? ["status", "status", "key"] : ["status", "status"],
    );
  },
);

it("encodes only agent lights, without stored configuration writes", () => {
  expect(
    lightMessage([{ key: "AG03", effect: "Pulse", color: "#010203" }]),
  ).toEqual({
    m: "v.oai.thstatus",
    p: [{ id: 3, e: 4, b: 1, s: 0.55, c: 66051 }],
  });
  expect(() =>
    lightMessage([{ key: "AG06", effect: "Off", color: "#000000" }]),
  ).toThrow();
});
