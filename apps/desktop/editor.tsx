import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  Activity,
  AudioLines,
  BatteryCharging,
  Bluetooth,
  Check,
  CircleDot,
  Download,
  FileUp,
  Globe,
  Layers,
  Lightbulb,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
  ToggleRight,
  Usb,
  Volume2,
  X,
  Blinds,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
} from "lucide-react";
import {
  bindingSchema,
  dial,
  directions,
  keys,
  slot,
  starter,
  type Binding,
  type Profile,
  type Trigger,
} from "@microdeck/core";
import { Fields, initial, names, Select } from "./fields.tsx";
import { bindingName, controlNames, keyName, targetKeys, targetNames } from "./labels.ts";
import type { State, Entry } from "./api.ts";
import "./editor.css";

const icons = {
  toggle: ToggleRight,
  drive: Blinds,
  http: Globe,
  shelly: Blinds,
  sound: AudioLines,
  stopSound: Square,
  volume: Volume2,
  led: Lightbulb,
};
const arrows = {
  up: ArrowUp,
  down: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
  center: CircleDot,
};
const defaultTrigger = { layer: 2, control: "AG04", edge: "press" } as const;
function lookup(p: Profile, t: Trigger): Binding {
  return (
    p.bindings[slot(t)] ?? {
      label: keyName(p, t.layer, t.control),
      actions: [],
    }
  );
}
function App() {
  const [profile, setProfile] = useState(starter);
  const [state, setState] = useState<State>({ enabled: false, selected: [] });
  const [entries, setEntries] = useState<Entry[]>([]);
  const [trigger, setTrigger] = useState<Trigger>(defaultTrigger);
  const [draft, setDraft] = useState(() => lookup(profile, trigger));
  const [last, setLast] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<Profile>();
  const [busy, setBusy] = useState(false);
  const { layer, control, edge } = trigger;
  const targets = targetNames(profile, layer, control);
  const heading = draft.label.trim() && draft.label !== control
    ? draft.label.trim()
    : keyName(profile, layer, control);
  const { status: device } = state;
  const active = device?.status.layerIndex ?? 0;
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(lookup(profile, trigger));
  const isStick = directions.some((d) => d === control);
  const isDial = dial.includes(control);
  const canRelease = keys.includes(control) || control === "ENC_CLK";
  const addEntry = (entry: Entry) =>
    setEntries((prev) => [entry, ...prev].slice(0, 100));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    window.deck.onState(setState);
    window.deck.onLog((entry) => {
      addEntry(entry);
      if (entry.trigger) {
        setLast(entry.trigger.layer + ":" + entry.trigger.control);
        clearTimeout(timer);
        timer = setTimeout(() => setLast(""), 280);
      }
    });
    window.deck
      .load()
      .then(({ profile, state }) => {
        setProfile(profile);
        setState(state);
        setDraft(lookup(profile, defaultTrigger));
        setLoaded(true);
      })
      .catch(() => setNotice("Unable to load your profile."));
  }, []);
  function choose(next: Trigger) {
    if (busy) return;
    if (dirty && !confirm("Discard unsaved changes?")) return;
    setTrigger(next);
    setDraft(lookup(profile, next));
    setNotice("");
  }
  function pick(id: string) {
    choose({ layer, control: id, edge: "press" });
  }
  async function save(next: Profile) {
    setBusy(true);
    try {
      const result = await window.deck.save(next);
      setProfile(result);
      setDraft(lookup(result, trigger));
      setPending(undefined);
      setNotice("Saved · actions paused");
    } catch {
      setNotice("Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }
  function apply() {
    const bindings = { ...profile.bindings };
    if (!draft.actions.length) delete bindings[slot(trigger)];
    else {
      const result = bindingSchema.safeParse(draft);
      if (!result.success)
        return setNotice(
          result.error.issues[0]?.message ?? "Check this action.",
        );
      bindings[slot(trigger)] = result.data;
    }
    void save({ version: 1, bindings });
  }
  const msg = (title: string, detail: string) =>
    addEntry({ time: Date.now(), title, detail });
  function preview() {
    const result = bindingSchema.safeParse(draft);
    if (!result.success) return setNotice(result.error.issues[0]!.message);
    msg(
      "Preview · " + heading,
      result.data.actions.map((a) => names[a.type]).join(" → ") +
        " · not executed",
    );
    setNotice("Preview only · see event log");
  }
  function key(id: string) {
    const press = profile.bindings[layer + ":" + id + ":press"];
    const release = profile.bindings[layer + ":" + id + ":release"];
    const binding = press ?? release;
    const Icon = binding ? icons[binding.actions[0]!.type] : Plus;
    const on = active === layer && state.selected.includes(id);
    return (
      <button
        key={id}
        disabled={layer === 1}
        aria-label={keyName(profile, layer, id)}
        aria-pressed={id === control}
        className={[
          "cap",
          id === control ? "chosen" : "",
          binding ? "assigned" : "",
          on ? "on" : "",
          last === layer + ":" + id ? "hit" : "",
        ].join(" ")}
        onClick={() => pick(id)}
      >
        <small>{controlNames[id]}</small>
        {layer === 1 ? (
          <LockKeyhole size={17} />
        ) : (
          <Icon size={binding ? 23 : 16} />
        )}
        {binding && binding.label !== id && <span>{binding.label}</span>}
      </button>
    );
  }
  return (
    <>
      <header>
        <div className="brand">
          <div className="mark">
            <i />
            <i />
            <i />
            <i />
          </div>
          MicroDeck
        </div>
        <div className="grow" />
        <button
          className="quiet"
          disabled={!loaded || busy || dirty}
          onClick={() =>
            window.deck
              .importProfile()
              .then(setPending)
              .catch(() => setNotice("Invalid profile file."))
          }
        >
          <FileUp />
          Import
        </button>
        <button
          className="quiet"
          disabled={!loaded || dirty}
          onClick={() =>
            window.deck
              .exportProfile()
              .then((ok) => {
                if (ok) setNotice("Profile exported");
              })
              .catch(() => setNotice("Export failed"))
          }
        >
          <Download />
          Export
        </button>
        <div className="divider" />
        <button
          className={state.enabled ? "running" : "arm"}
          disabled={(!device && !state.enabled) || !loaded || busy}
          onClick={() => window.deck.arm(!state.enabled).then(setState)}
        >
          {state.enabled ? <Pause /> : <Play />}
          {state.enabled ? "Pause actions" : "Enable actions"}
        </button>
      </header>
      <main>
        <section className="workspace">
          <div className="device">
            <h1>Codex Micro</h1>
            <div className="grow" />
            {device ? (
              <div className="connection">
                <i />
                {device.transport === "usb" ? <Usb /> : <Bluetooth />}
                {device.transport === "usb" ? "USB" : "Bluetooth"}
                <span>v{device.status.firmware}</span>
                {device.status.battery !== undefined && (
                  <>
                    <BatteryCharging />
                    {device.status.battery}%
                  </>
                )}
              </div>
            ) : state.needsPermission ? (
              <button
                onClick={() =>
                  window.deck
                    .permissions()
                    .catch(() =>
                      setNotice(
                        "Open Privacy & Security → Input Monitoring in System Settings.",
                      ),
                    )
                }
              >
                <LockKeyhole />
                Set up Input Monitoring
              </button>
            ) : (
              <span className="offline">{state.reason ?? "Connecting…"}</span>
            )}
          </div>
          {state.needsPermission && (
            <p className="permission">
              Allow MicroDeck in System Settings → Privacy &amp; Security →
              Input Monitoring, then quit and reopen MicroDeck. macOS requires
              this for the keyboard’s Bluetooth controls.
            </p>
          )}
          <div className="tabs">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                aria-label={"Layer " + n}
                aria-pressed={layer === n}
                onClick={() => choose({ ...trigger, layer: n })}
              >
                {n === 1 && <LockKeyhole />}Layer {n}
                {n === active && <i title="Hardware layer" />}
              </button>
            ))}
          </div>
          <div className="surface">
            <div className="board">
              <button
                className={"dial " + (isDial ? "chosen" : "")}
                disabled={layer === 1}
                aria-label="Dial"
                onClick={() => pick("ENC_CLK")}
              >
                <span>
                  <i />
                </span>
              </button>
              {keys.slice(0, 2).map(key)}
              <button
                className={"stick " + (isStick ? "chosen" : "")}
                disabled={layer === 1}
                aria-label="Joystick"
                onClick={() => pick("up")}
              >
                <span>
                  <i />
                </span>
              </button>
              {keys.slice(2, 10).map(key)}
              <button
                className="layerkey"
                aria-label="Next editor layer"
                onClick={() => choose({ ...trigger, layer: (layer % 4) + 1 })}
              >
                <Layers size={23} />
                <div>
                  {[1, 2, 3, 4].map((n) => (
                    <i key={n} className={layer === n ? "current" : ""} />
                  ))}
                </div>
              </button>
              {keys.slice(10).map(key)}
            </div>
          </div>
          <div className="legend">
            <span>
              <i />
              Assigned
            </span>
            <span>
              <i />
              Selected
            </span>
            <span>
              <i />
              Active
            </span>
          </div>
        </section>
        <aside>
          <div className="paneltitle">
            <SlidersHorizontal />
            Inspector
            <div className="grow" />
            <small>LAYER {layer}</small>
          </div>
          {layer === 1 ? (
            <div className="empty">
              <LockKeyhole />
              <h2>Reserved for Codex</h2>Choose another layer to edit actions.
            </div>
          ) : (
            <>
              <div className="form" key={slot(trigger)}>
                <h2 className="title">
                  {isDial ? "Dial" : isStick ? "Joystick" : heading}
                </h2>
                {isDial && (
                  <div className="segments">
                    {dial.map((id, i) => {
                      const Icon = [RotateCw, RotateCcw, CircleDot][i]!;
                      return (
                        <button
                          key={id}
                          onClick={() => pick(id)}
                          aria-pressed={control === id}
                        >
                          <Icon />
                          {controlNames[id]}
                        </button>
                      );
                    })}
                  </div>
                )}
                {isStick && (
                  <div className="segments">
                    {directions.map((id) => {
                      const Icon = arrows[id];
                      return (
                        <button
                          key={id}
                          aria-label={id}
                          onClick={() => pick(id)}
                          aria-pressed={control === id}
                        >
                          <Icon />
                        </button>
                      );
                    })}
                  </div>
                )}
                {canRelease && (
                  <div className="segments">
                    {(["press", "release"] as const).map((v) => (
                      <button
                        key={v}
                        aria-pressed={edge === v}
                        onClick={() => choose({ ...trigger, edge: v })}
                      >
                        {v === "press" ? "Press" : "Release"}
                      </button>
                    ))}
                  </div>
                )}
                <label>
                  Label
                  <input
                    value={draft.label}
                    maxLength={28}
                    onChange={(e) =>
                      setDraft({ ...draft, label: e.target.value })
                    }
                  />
                </label>
                <label>
                  Run when
                  <Select
                    label="Condition"
                    options={["", ...targetKeys]}
                    labels={Object.fromEntries([
                      ["", "Always"],
                      ...targetKeys.map((k) => [k, targets[k] + " is selected"]),
                    ])}
                    value={draft.when ?? ""}
                    change={(when) =>
                      setDraft({ ...draft, when: when || undefined })
                    }
                  />
                </label>
                <h3>
                  Actions <span>{draft.actions.length}</span>
                </h3>
                {draft.actions.map((a, i) => (
                  <Fields
                    key={i}
                    control={control}
                    targets={targets}
                    a={a}
                    error={() => setNotice("Audio could not be copied.")}
                    set={(value) =>
                      setDraft((prev) => ({
                        ...prev,
                        actions: prev.actions.map((x, j) =>
                          i === j ? value : x,
                        ),
                      }))
                    }
                    remove={() =>
                      setDraft({
                        ...draft,
                        actions: draft.actions.filter((_, j) => i !== j),
                      })
                    }
                  />
                ))}
                {draft.actions.length < 8 && (
                  <button
                    className="add"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        actions: [
                          ...draft.actions,
                          initial(
                            control.startsWith("AG") ? "toggle" : "http",
                            control,
                          ),
                        ],
                      })
                    }
                  >
                    <Plus />
                    Add action
                  </button>
                )}
                {draft.actions.some((a) => a.type === "drive") && (
                  <p>
                    Moves only selected targets. Center or sideways stops
                    shutters, not the projector. After changing selection,
                    center the stick before moving again.
                  </p>
                )}
                {draft.actions.some((a) => a.type === "shelly") && (
                  <p>
                    One command per event. Use device travel limits. Center and
                    disconnect do not automatically stop motion.
                  </p>
                )}
              </div>
              <footer>
                {notice && (
                  <div role="status">
                    {notice}
                    <button
                      className="icon"
                      aria-label="Dismiss"
                      onClick={() => setNotice("")}
                    >
                      <X />
                    </button>
                  </div>
                )}
                <div className="line">
                  <button disabled={!draft.actions.length} onClick={preview}>
                    Preview
                  </button>
                  <button
                    className="primary"
                    disabled={!dirty || busy || !loaded}
                    onClick={apply}
                  >
                    <Check />
                    Save changes
                  </button>
                </div>
              </footer>
            </>
          )}
        </aside>
      </main>
      <section className="events">
        <div className="loghead">
          <Activity />
          Event log <small>{entries.length}</small>
          <div className="grow" />
          <span>
            {!state.enabled
              ? "Monitor only"
              : device
                ? "Actions enabled"
                : "Waiting to resume"}
          </span>
          <button
            aria-label="Clear log"
            className="icon"
            onClick={() => setEntries([])}
          >
            <Trash2 />
          </button>
        </div>
        <div className="rows">
          {!entries.length && <p>Waiting for device events…</p>}
          {entries.map((e, i) => (
            <div className="row" key={i}>
              <time>{new Date(e.time).toISOString().slice(11, 23)} UTC</time>
              <b>{e.title}</b>
              <span>{e.detail}</span>
            </div>
          ))}
        </div>
      </section>
      {pending && (
        <div className="overlay">
          <article>
            <h2>Replace saved profile?</h2>
            <p>
              Only import files you trust. Addresses and request bodies are
              stored as plain text. Review these actions before enabling them.
            </p>
            <div className="review">
              {Object.entries(pending.bindings).map(([id, b]) => (
                <p key={id}>
                  {bindingName(id)} · {b.label}
                  <br />
                  {b.actions
                    .map((a) =>
                      a.type === "drive"
                        ? names[a.type] +
                          " " +
                          controlNames[a.key] +
                          " · " +
                          ("url" in a.target
                            ? a.target.url
                            : "Sonoff RF projector")
                        : "url" in a
                          ? names[a.type] + " " + a.url
                          : names[a.type],
                    )
                    .join(" → ")}
                </p>
              ))}
            </div>
            <div className="line">
              <button onClick={() => setPending(undefined)}>Cancel</button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => save(pending)}
              >
                Import and pause
              </button>
            </div>
          </article>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
