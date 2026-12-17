import { keys, type Profile } from "@microdeck/core";

export const controlNames: Record<string, string> = {
  ...Object.fromEntries(keys.map((id, i) => [id, "Key " + (i + 1)])),
  ENC_CC: "Turn right",
  ENC_CW: "Turn left",
  ENC_CLK: "Dial press",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  center: "Center",
};

export function keyName(profile: Profile, layer: number, id: string) {
  const prefix = layer + ":" + id + ":";
  const label =
    profile.bindings[prefix + "press"]?.label ??
    profile.bindings[prefix + "release"]?.label;
  return label && label !== id ? label : controlNames[id]!;
}

export const targetKeys = keys.slice(0, 6);

export function targetNames(profile: Profile, layer: number, control: string) {
  const names = targetKeys.map((id) => keyName(profile, layer, id));
  return Object.fromEntries(
    targetKeys.map((id, i) => {
      if (id === control) return [id, "This key"];
      const name = names[i]!;
      const duplicate =
        name === "This key" || names.indexOf(name) !== names.lastIndexOf(name);
      return [id, duplicate ? name + " (" + controlNames[id] + ")" : name];
    }),
  );
}

export function bindingName(id: string) {
  const [layer, control, edge] = id.split(":");
  return "Layer " + layer + " · " + controlNames[control!] + " · " + edge;
}
