import { it, expect, vi } from "vitest";
import { Engine, type Action, type Trigger } from "@microdeck/core";
import { Motion, type Send } from "./motion.ts";

const drive: Action[] = [
  { type: "drive", key: "AG03", target: { model: "Sonoff RF" } },
  {
    type: "drive",
    key: "AG04",
    target: { model: "Gen 2+", url: "http://balcony.test" },
  },
  {
    type: "drive",
    key: "AG05",
    target: { model: "Gen 1", url: "http://window.test" },
  },
];
function fixture(send: Send = async () => {}) {
  const cmd = vi.fn(send);
  const controller = new Motion(cmd, vi.fn());
  const selected = new Set(["AG03", "AG04", "AG05"]);
  function move(control: string) {
    const t: Trigger = { layer: 2, control, edge: "press" };
    controller.handle(
      t,
      control.startsWith("AG") ? [{ type: "toggle", key: control }] : drive,
      selected,
    );
  }
  return {
    controller,
    cmd,
    move,
    selected,
    events: () => cmd.mock.calls.map(([target, op]) => [target.model, op]),
  };
}

it("starts all three together and stops only the two shutters once", async () => {
  const { move, controller, events } = fixture();
  move("up");
  expect(events()).toHaveLength(3);
  move("center");
  controller.reset();
  controller.reset();
  await controller.drain();
  expect(events()).toEqual([
    ["Sonoff RF", "open"],
    ["Gen 2+", "open"],
    ["Gen 1", "open"],
    ["Gen 2+", "stop"],
    ["Gen 1", "stop"],
  ]);
});
it("never interferes with physical-switch movement or stops the projector", async () => {
  const { move, controller, events, selected } = fixture();
  controller.reset();
  selected.clear();
  move("up");
  move("center");
  selected.add("AG03");
  move("down");
  move("center");
  controller.reset();
  await controller.drain();
  expect(events()).toEqual([["Sonoff RF", "close"]]);
});
it("stops the original target on a selection change and blocks until centered", async () => {
  const { move, controller, events, selected } = fixture();
  selected.delete("AG03");
  selected.delete("AG05");
  move("up");
  selected.delete("AG04");
  selected.add("AG05");
  move("AG05");
  move("down");
  await controller.drain();
  expect(events()).toEqual([
    ["Gen 2+", "open"],
    ["Gen 2+", "stop"],
  ]);
  move("center");
  move("down");
  move("right");
  await controller.drain();
  expect(events().slice(-2)).toEqual([
    ["Gen 1", "close"],
    ["Gen 1", "stop"],
  ]);
});
it("stops before reversal and discards queued starts on disconnect", async () => {
  const { move, controller, events, selected } = fixture();
  selected.delete("AG03");
  selected.delete("AG04");
  move("up");
  move("down");
  await controller.drain();
  move("up");
  controller.reset();
  await controller.drain();
  expect(events().map((e) => e[1])).toEqual(["open", "stop", "close", "stop"]);
});
it("does not wait for a slow RF transmission to stop the shutters", async () => {
  const rf = Promise.withResolvers<void>();
  const { move, controller, events } = fixture(async (t) => {
    if (t.model === "Sonoff RF") await rf.promise;
  });
  move("up");
  move("center");
  await vi.waitFor(() =>
    expect(events().filter((e) => e[1] === "stop")).toHaveLength(2),
  );
  rf.resolve();
  await controller.drain();
});
it("issues a single stop after a missing start acknowledgment", async () => {
  const { move, controller, events, selected } = fixture(async (_, op) => {
    if (op === "open") throw Error("timeout");
  });
  selected.delete("AG03");
  selected.delete("AG04");
  move("up");
  await controller.drain();
  move("center");
  controller.reset();
  expect(events()).toEqual([
    ["Gen 1", "open"],
    ["Gen 1", "stop"],
  ]);
});
it("handles zero-valued dial ticks and suppresses repeated joystick frames", () => {
  const e = new Engine();
  expect(
    e.input(3, { type: "key", key: "ENC_CC", pressed: false })?.control,
  ).toBe("ENC_CC");
  const stick = { type: "joystick", angle: 0.75, distance: 0.95 } as const;
  expect(e.input(3, stick)?.control).toBe("up");
  expect(e.input(3, stick)).toBeUndefined();
});
