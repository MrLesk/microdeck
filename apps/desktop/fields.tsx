import { ChevronDown, FolderOpen, Trash2 } from "lucide-react";
import { types, type Action } from "@microdeck/core";
import { targetKeys } from "./labels.ts";

export const names = {
  toggle: "Toggle selection",
  drive: "Move selected cover",
  http: "HTTP request",
  shelly: "Shelly shutter",
  sound: "Play sound",
  stopSound: "Stop sound",
  volume: "System volume",
  led: "Key light",
};
export function initial(type: Action["type"], control: string): Action {
  const key = control.startsWith("AG") ? control : "AG00";
  switch (type) {
    case "toggle":
      return { type, key };
    case "drive":
      return { type, key, target: { model: "Gen 2+", url: "" } };
    case "http":
      return { type, url: "", method: "GET", body: "" };
    case "shelly":
      return { type, model: "Gen 2+", url: "", operation: "stop" };
    case "led":
      return { type, key, color: "#8af5c2", effect: "Solid" };
    case "volume":
      return { type, delta: "Up" };
    case "sound":
      return { type, file: "" };
    case "stopSound":
      return { type };
  }
}
export function Select<T extends string>({
  value,
  options,
  change,
  label,
  labels,
}: {
  value: T;
  options: readonly T[];
  change: (v: T) => void;
  label: string;
  labels?: Record<string, string>;
}) {
  return (
    <div className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  );
}

export function Fields({
  a,
  control,
  targets,
  set,
  remove,
  error,
}: {
  a: Action;
  control: string;
  targets: Record<string, string>;
  set: (a: Action) => void;
  remove: () => void;
  error: () => void;
}) {
  return (
    <div className="fields">
      <div className="line">
        <Select
          value={a.type}
          label="Action type"
          options={types.filter(
            (t) => t !== "drive" || control === "up" || control === "down",
          )}
          labels={names}
          change={(v) => set(initial(v, control))}
        />
        <button className="icon" aria-label="Remove action" onClick={remove}>
          <Trash2 size={16} />
        </button>
      </div>
      {(a.type === "led" || a.type === "toggle" || a.type === "drive") && (
        <div className="line">
          <Select
            label="Target key"
            value={a.key}
            options={targetKeys}
            labels={targets}
            change={(key) => set({ ...a, key })}
          />
          {a.type === "toggle" && (
            <>
              <button
                aria-pressed={!!a.color}
                onClick={() =>
                  set({ ...a, color: a.color ? undefined : "#b8aaff" })
                }
              >
                {a.color ? "Pulse on" : "Pulse off"}
              </button>
              {a.color && (
                <input
                  type="color"
                  aria-label="Selection color"
                  value={a.color}
                  onChange={(e) => set({ ...a, color: e.target.value })}
                />
              )}
            </>
          )}
          {a.type === "led" && (
            <>
              <Select
                label="Light effect"
                value={a.effect}
                options={["Solid", "Pulse", "Off"] as const}
                change={(effect) => set({ ...a, effect })}
              />
              <input
                aria-label="Color"
                type="color"
                value={a.color}
                onChange={(e) => set({ ...a, color: e.target.value })}
              />
            </>
          )}
        </div>
      )}
      {a.type === "drive" && (
        <>
          <Select
            label="Device type"
            value={a.target.model}
            options={["Gen 1", "Gen 2+", "Sonoff RF"] as const}
            labels={{
              "Gen 1": "Shelly Gen 1",
              "Gen 2+": "Shelly Gen 2+",
              "Sonoff RF": "Sonoff RF · projector",
            }}
            change={(model) =>
              set({
                ...a,
                target:
                  model === "Sonoff RF"
                    ? { model }
                    : { model, url: "url" in a.target ? a.target.url : "" },
              })
            }
          />
          {a.target.model === "Sonoff RF" ? (
            <p>
              Full travel. Uses the local projector settings. Center does not
              stop the screen.
            </p>
          ) : (
            <input
              aria-label="Cover address"
              placeholder="http://device.local"
              value={a.target.url}
              onChange={(e) => {
                if (a.target.model !== "Sonoff RF")
                  set({ ...a, target: { ...a.target, url: e.target.value } });
              }}
            />
          )}
        </>
      )}
      {(a.type === "http" || a.type === "shelly") && (
        <input
          aria-label="Address"
          placeholder={a.type === "http" ? "https://…" : "http://device.local"}
          value={a.url}
          onChange={(e) => set({ ...a, url: e.target.value })}
        />
      )}
      {a.type === "http" && (
        <>
          <Select
            label="Method"
            value={a.method}
            options={["GET", "POST"] as const}
            change={(method) => set({ ...a, method })}
          />
          {a.method === "POST" && (
            <textarea
              placeholder="Request body"
              value={a.body}
              onChange={(e) => set({ ...a, body: e.target.value })}
            />
          )}
        </>
      )}
      {a.type === "shelly" && (
        <div className="line">
          <Select
            label="Model"
            value={a.model}
            options={["Gen 1", "Gen 2+"] as const}
            change={(model) => set({ ...a, model })}
          />
          <Select
            label="Command"
            value={a.operation}
            options={["open", "close", "stop"] as const}
            change={(operation) => set({ ...a, operation })}
          />
        </div>
      )}
      {a.type === "sound" && (
        <button
          onClick={() =>
            window.deck
              .audio()
              .then((file) => {
                if (file) set({ ...a, file });
              })
              .catch(error)
          }
        >
          <FolderOpen size={16} />
          {a.file || "Choose audio file"}
        </button>
      )}
      {a.type === "volume" && (
        <Select
          label="Volume"
          value={a.delta}
          options={["Up", "Down", "Mute"] as const}
          change={(delta) => set({ ...a, delta })}
        />
      )}
    </div>
  );
}
