import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { requestFor, type Action } from "@microdeck/core";

const commands = {
  Up: "set v to output volume of (get volume settings) + 5\nif v > 100 then set v to 100\nset volume output volume v",
  Down: "set v to output volume of (get volume settings) - 5\nif v < 0 then set v to 0\nset volume output volume v",
  Mute: "if output muted of (get volume settings) then\nset volume without output muted\nelse\nset volume with output muted\nend if",
};
export class Output {
  private sound?: ChildProcess;
  private cancel = new AbortController();
  private queue = Promise.resolve();
  private count = 0;

  reset() {
    this.cancel.abort();
    this.cancel = new AbortController();
    this.sound?.kill();
  }

  run(
    actions: Action[],
    audioDir: string,
    light: (a: Extract<Action, { type: "led" }>) => void,
    log: (s: string) => void,
  ) {
    if (this.count >= 12) {
      log("Busy · skipped");
      return;
    }
    const signal = this.cancel.signal;
    this.count++;
    this.queue = this.queue
      .then(async () => {
        for (const a of actions) {
          if (signal.aborted) return;
          switch (a.type) {
            case "drive":
            case "toggle":
              break;
            case "led":
              light(a);
              break;
            case "http":
            case "shelly": {
              const { url, method, body } = requestFor(a);
              const response = await fetch(url, {
                method,
                body,
                redirect: "error",
                signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
              });
              await response.body?.cancel();
              if (!signal.aborted) log("HTTP " + response.status);
              if (!response.ok) return;
              break;
            }
            case "volume":
              await promisify(execFile)(
                "/usr/bin/osascript",
                ["-e", commands[a.delta]],
                { signal, timeout: 2000 },
              );
              break;
            case "stopSound":
              this.sound?.kill();
              break;
            case "sound": {
              this.sound?.kill();
              const child = spawn("/usr/bin/afplay", [join(audioDir, a.file)], {
                stdio: "ignore",
              });
              this.sound = child;
              child.on("error", () => log("Audio unavailable"));
              child.on("exit", (code) => {
                if (this.sound === child) this.sound = undefined;
                if (code && !signal.aborted) log("Check audio file");
              });
              break;
            }
          }
        }
      })
      .catch(() => {
        if (!signal.aborted) log("Action failed");
      })
      .finally(() => {
        this.count--;
      });
  }
}
