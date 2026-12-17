import type { Action, Cover, Trigger } from "@microdeck/core";

export type Operation = "open" | "close" | "stop";
export type Send = (cover: Cover, operation: Operation) => Promise<void>;
function identity(cover: Cover) {
  return cover.model === "Sonoff RF" ? cover.model : new URL(cover.url).origin;
}

// A target owns its own queue. One slow RF reply must never delay a
// shutter Stop. Discard starts that became obsolete while waiting for Stop.
export class Motion {
  private held = false;
  private inhibited = false;
  private moving = new Map<string, Cover>();
  private tasks = new Map<string, Promise<void>>();
  private generation = 0;
  private send: Send;
  private log: (detail: string) => void;

  constructor(send: Send, log: (detail: string) => void) {
    this.send = send;
    this.log = log;
  }
  handle(trigger: Trigger, actions: Action[], selected: ReadonlySet<string>) {
    if (actions.some((a) => a.type === "toggle") && this.held) {
      this.stop();
      this.inhibited = true;
    }
    const direction = trigger.control;
    if (!["up", "down", "left", "right", "center"].includes(direction)) return;
    this.stop();
    this.held = direction !== "center";
    if (!this.held) this.inhibited = false;
    if (this.inhibited || (direction !== "up" && direction !== "down")) return;
    const targets = new Map<string, Cover>();
    for (const action of actions) {
      if (action.type === "drive" && selected.has(action.key)) {
        targets.set(identity(action.target), action.target);
      }
    }
    for (const target of targets.values())
      this.enqueue(target, direction === "up" ? "open" : "close");
  }
  private stop() {
    this.generation++;
    for (const target of this.moving.values()) this.enqueue(target, "stop");
    this.moving.clear();
  }
  reset() {
    this.stop();
    this.held = false;
    this.inhibited = false;
  }
  async drain() {
    while (this.tasks.size) await Promise.all(this.tasks.values());
  }
  private enqueue(target: Cover, operation: Operation) {
    const id = identity(target);
    const token = this.generation;
    const run = async () => {
      if (operation !== "stop") {
        if (this.generation !== token) return;
        if (target.model !== "Sonoff RF") this.moving.set(id, target);
      }
      const label =
        target.model === "Sonoff RF" ? "Projector" : "Shelly " + target.model;
      try {
        await this.send(target, operation);
        this.log(label + " · " + operation);
      } catch {
        this.log(label + " · " + operation + " failed");
        if (operation === "stop") {
          // Don't start a queued reversal after losing the stop response.
          this.stop();
          this.inhibited = this.held;
        }
        // Even a lost acknowledgment may mean the actuator started.
        if (
          operation !== "stop" &&
          this.moving.get(id) === target &&
          this.generation === token
        ) {
          this.stop();
          this.inhibited = true;
        }
      }
    };
    const previous = this.tasks.get(id);
    const task = previous ? previous.then(run) : run();
    this.tasks.set(id, task);
    void task.finally(() => {
      if (this.tasks.get(id) === task) this.tasks.delete(id);
    });
  }
}
