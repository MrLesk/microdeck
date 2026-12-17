import { it, expect } from "vitest";
import {
  Engine,
  starter,
  profileSchema,
  requestFor,
  actionSchema,
} from "./index.ts";
const key = { type: "key", key: "AG04", pressed: true } as const;

it("reserves Codex and rejects unknown layers", () => {
  const e = new Engine();
  for (const n of [0, 1, 5]) expect(e.input(n, key)).toBeUndefined();
  expect(
    profileSchema.safeParse({
      version: 1,
      bindings: { "1:AG04:press": starter().bindings["2:AG04:press"] },
    }).success,
  ).toBe(false);
});
it("debounces presses and drops orphan releases", () => {
  const e = new Engine();
  const up = { ...key, pressed: false };
  expect(e.input(2, up)).toBeUndefined();
  expect(e.input(2, key)?.edge).toBe("press");
  expect(e.input(2, key)).toBeUndefined();
  expect(e.input(2, up)?.edge).toBe("release");
  expect(e.input(2, up)).toBeUndefined();
  e.input(2, key);
  expect(e.input(3, up)).toBeUndefined();
});
it("gates sequences with layer-local toggles", () => {
  const p = starter();
  p.bindings["2:up:press"] = {
    label: "when selected",
    when: "AG04",
    actions: [{ type: "stopSound" }, { type: "volume", delta: "Up" }],
  };
  const e = new Engine();
  const up = { layer: 2, control: "up", edge: "press" } as const;
  expect(e.plan(p, up)).toEqual([]);
  e.plan(p, e.input(2, key)!);
  expect(e.plan(p, up).map((a) => a.type)).toEqual(["stopSound", "volume"]);
  e.input(3, key);
  expect(e.selected.size).toBe(0);
});
it("respects joystick dead band, center and repeated turns", () => {
  const e = new Engine();
  const stick = (angle: number, distance: number) =>
    e.input(3, { type: "joystick", angle, distance })?.control;
  expect(stick(0.75, 1)).toBe("up");
  expect(stick(0.74, 1)).toBeUndefined();
  expect(stick(0.5, 0.4)).toBeUndefined();
  expect(stick(0.5, 0.6)).toBe("left");
  expect(stick(0, 0)).toBe("center");
  expect(stick(0, 0)).toBeUndefined();
  for (let n = 0; n < 3; n++)
    expect(e.input(3, { ...key, key: "ENC_CW" })?.control).toBe("ENC_CW");
});
it("rejects unsafe profiles and unsupported actions", () => {
  expect(profileSchema.parse(starter())).toEqual(starter());
  for (const url of [
    "file:///etc/hosts",
    "https://user:pass@example.org",
    "bad",
  ]) {
    expect(
      actionSchema.safeParse({ type: "http", method: "GET", body: "", url })
        .success,
    ).toBe(false);
  }
  expect(
    actionSchema.safeParse({ type: "sound", file: "../clip.wav" }).success,
  ).toBe(false);
  expect(actionSchema.safeParse({ type: "exec" }).success).toBe(false);
});
it("builds Shelly requests for both API generations", () => {
  const common = {
    type: "shelly",
    operation: "stop",
    url: "http://device.local",
  } as const;
  expect(requestFor({ ...common, model: "Gen 1" }).url).toBe(
    "http://device.local/roller/0?go=stop",
  );
  expect(requestFor({ ...common, model: "Gen 2+" }).url).toBe(
    "http://device.local/rpc/Cover.Stop?id=0",
  );
});
