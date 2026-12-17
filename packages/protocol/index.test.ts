import { describe, expect, it } from "vitest";
import { controlEvent, encode, readStatus, ReportDecoder } from "./index.ts";

describe.each(["usb", "ble"] as const)("%s framing", transport => {
  it("uses transport-specific output reports", () => {
    const [frame] = encode({}, transport);
    const prefix = transport === "ble" ? [6] : [];
    expect(frame?.length).toBe(63 + prefix.length);
    expect([...frame!.slice(0, 6 + prefix.length)]).toEqual([...prefix, 2, 4, 123, 125, 13, 10]);
  });
  it("handles split UTF-8 and split line endings", () => {
    for (let n = 49; n <= 63; n++) {
      const message = { text: "a".repeat(n) + "🎹" };
      const decoder = new ReportDecoder();
      expect(encode(message, transport).flatMap(packet => decoder.feed(packet))).toEqual([message]);
    }
  });
});

it("filters malformed reports, invalid JSON and unrelated input", () => {
  const decoder = new ReportDecoder();
  const body = Buffer.from("x\r\n{}\r\n[]\r\n{\"id\":1}\r\n");
  expect(decoder.feed(Uint8Array.of(3, 2, 61))).toEqual([]);
  expect(decoder.feed(Uint8Array.of(6, 2, 5, 65))).toEqual([]);
  expect(decoder.feed(Uint8Array.of(2, body.length, ...body))).toEqual([{}, { id: 1 }]);
});

it("discards oversized input and resynchronizes", () => {
  const d = new ReportDecoder();
  const frames = encode({ data: "x".repeat(70000) }, "usb");
  expect(frames.flatMap(packet => d.feed(packet))).toHaveLength(0);
  expect(d.feed(encode({}, "usb")[0]!)).toEqual([{}]);
});

it("only accepts correlated status with valid fields", () => {
  const msg = { id: 3, result: { version: "0.6.3-rc.12", layer_index: 0, private: "ignored" } };
  expect(readStatus(msg, 4)).toBeUndefined();
  expect(readStatus({ id: 3, result: {} }, 3)).toBeUndefined();
  expect(readStatus(msg, 3)).toEqual({ firmware: "0.6.3-rc.12", layerIndex: 0 });
  expect(() => readStatus({ id: 3, error: {} }, 3)).toThrow();
});

it("exposes only the expected key, dial and joystick fields", () => {
  expect(controlEvent({ m: "v.oai.hid", p: { k: "AG04", act: 1 } }))
    .toEqual({ type: "key", key: "AG04", pressed: true });
  expect(controlEvent({ method: "v.oai.hid", params: { k: "ENC_CW", act: 0 } }))
    .toEqual({ type: "key", key: "ENC_CW", pressed: false });
  expect(controlEvent({ m: "v.oai.rad", p: { a: 0.25, d: 1 } }))
    .toEqual({ type: "joystick", angle: 0.25, distance: 1 });
  expect(controlEvent({ m: "kb.sa.exec", p: { cmd: "ignored" } })).toBeUndefined();
  expect(controlEvent({ m: "v.oai.hid", p: { k: "other", act: 1 } })).toBeUndefined();
});
