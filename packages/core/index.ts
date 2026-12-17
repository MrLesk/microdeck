import { z } from "zod";
import type { ControlEvent } from "@microdeck/protocol";

export const keys = Array.from(
  { length: 13 },
  (_, i) => (i < 6 ? "AG" : "ACT") + String(i).padStart(2, "0"),
);
export const directions = ["right", "down", "left", "up", "center"] as const;
export const dial = ["ENC_CC", "ENC_CW", "ENC_CLK"];
export const controls = [...keys, ...dial, ...directions];
export const types = [
  "toggle",
  "drive",
  "http",
  "shelly",
  "sound",
  "stopSound",
  "volume",
  "led",
] as const;
const safeUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, "Enter an HTTP or HTTPS address without credentials");
const agent = z.string().regex(/^AG0[0-5]$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const baseUrl = safeUrl.refine((s) => {
  try {
    const u = new URL(s);
    return u.pathname === "/" && !u.search && !u.hash;
  } catch {
    return false;
  }
}, "Use just the device address");
const cover = z.discriminatedUnion("model", [
  z.object({ model: z.enum(["Gen 1", "Gen 2+"]), url: baseUrl }),
  z.object({ model: z.literal("Sonoff RF") }),
]);
export type Cover = z.infer<typeof cover>;
export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("toggle"), key: agent, color: color.optional() }),
  z.object({ type: z.literal("drive"), key: agent, target: cover }),
  z.object({
    type: z.literal("http"),
    url: safeUrl,
    method: z.enum(["GET", "POST"]),
    body: z.string().max(8192),
  }),
  z.object({
    type: z.literal("shelly"),
    url: baseUrl,
    model: z.enum(["Gen 1", "Gen 2+"]),
    operation: z.enum(["open", "close", "stop"]),
  }),
  z.object({
    type: z.literal("sound"),
    file: z
      .string()
      .max(255)
      .regex(/^[^/\\:]+\.(wav|mp3|m4a|aiff)$/i, "Choose an audio file"),
  }),
  z.object({ type: z.literal("stopSound") }),
  z.object({
    type: z.literal("volume"),
    delta: z.enum(["Up", "Down", "Mute"]),
  }),
  z.object({
    type: z.literal("led"),
    key: agent,
    color,
    effect: z.enum(["Solid", "Pulse", "Off"]),
  }),
]);
export type Action = z.infer<typeof actionSchema>;
export const bindingSchema = z.object({
  label: z.string().trim().min(1).max(28),
  when: agent.optional(),
  actions: z.array(actionSchema).min(1).max(8),
});
export type Binding = z.infer<typeof bindingSchema>;
export const profileSchema = z.object({
  version: z.literal(1),
  bindings: z.record(
    z.string().refine((id) => {
      const [layer, control, edge, ...rest] = id.split(":");
      return (
        !rest.length &&
        ["2", "3", "4"].includes(layer!) &&
        controls.includes(control!) &&
        (edge === "press" ||
          (edge === "release" &&
            (keys.includes(control!) || control === "ENC_CLK")))
      );
    }),
    bindingSchema,
  ),
});
export type Profile = z.infer<typeof profileSchema>;
export type Trigger = {
  layer: number;
  control: string;
  edge: "press" | "release";
};
export function slot({ layer, control, edge }: Trigger) {
  return [layer, control, edge].join(":");
}

export function starter(): Profile {
  return {
    version: 1,
    bindings: {
      "2:AG03:press": {
        label: "Screen",
        actions: [{ type: "toggle", key: "AG03" }],
      },
      "2:AG04:press": {
        label: "Balcony",
        actions: [{ type: "toggle", key: "AG04" }],
      },
      "2:AG05:press": {
        label: "Window",
        actions: [{ type: "toggle", key: "AG05" }],
      },
      "3:ENC_CC:press": {
        label: "Louder",
        actions: [{ type: "volume", delta: "Up" }],
      },
      "3:ENC_CW:press": {
        label: "Quieter",
        actions: [{ type: "volume", delta: "Down" }],
      },
      "3:ENC_CLK:press": {
        label: "Stop audio",
        actions: [{ type: "stopSound" }],
      },
    },
  };
}

export function requestFor(a: Extract<Action, { type: "shelly" | "http" }>) {
  if (a.type === "http")
    return {
      url: a.url,
      method: a.method,
      body: a.method === "POST" ? a.body : undefined,
    };
  const command = a.operation[0]!.toUpperCase() + a.operation.slice(1);
  const path =
    a.model === "Gen 1"
      ? "/roller/0?go=" + a.operation
      : "/rpc/Cover." + command + "?id=0";
  return { url: new URL(path, a.url).href, method: "GET" };
}

// A connection and a layer each own their pressed keys and selection state.
export class Engine {
  layer = 0;
  selected = new Set<string>();
  private held = new Set<string>();
  private direction = "center";

  reset(layer = 0) {
    this.layer = layer;
    this.selected.clear();
    this.held.clear();
    this.direction = "center";
  }

  input(layer: number, event: ControlEvent): Trigger | undefined {
    if (layer !== this.layer) this.reset(layer);
    if (layer < 2 || layer > 4) return;
    if (event.type === "joystick") {
      if (event.distance > 0.35 && event.distance < 0.55) return;
      const direction =
        event.distance <= 0.35
          ? "center"
          : directions[((Math.round(event.angle * 4) % 4) + 4) % 4]!;
      if (this.direction === direction) return;
      this.direction = direction;
      return { layer, control: direction, edge: "press" };
    }
    const control = event.key;
    if (control === "ENC_CC" || control === "ENC_CW") {
      // Detents are impulses; the Micro also reports them with act=0.
      return { layer, control, edge: "press" };
    }
    if (!keys.includes(control) && control !== "ENC_CLK") return;
    if (event.pressed) {
      if (this.held.has(control)) return;
      this.held.add(control);
    } else if (!this.held.delete(control)) return;
    return { layer, control, edge: event.pressed ? "press" : "release" };
  }

  plan(profile: Profile, trigger: Trigger) {
    const binding = profile.bindings[slot(trigger)];
    if (!binding || (binding.when && !this.selected.has(binding.when)))
      return [];
    for (const action of binding.actions) {
      if (action.type === "toggle" && !this.selected.delete(action.key))
        this.selected.add(action.key);
    }
    return binding.actions;
  }
}
