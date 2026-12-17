<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/lockup-light.svg">
    <img src=".github/assets/lockup-light.svg" alt="MicroDeck" width="280">
  </picture>
</p>

<p align="center">
  <strong>A local macOS visual editor for the Codex Micro.</strong><br>
  Map the 13 keys, rotary dial, and joystick, watch live hardware events, and run actions on your Mac.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6D5CE7" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/platform-macOS-6D5CE7" alt="macOS">
  <img src="https://img.shields.io/badge/built_with-TypeScript_%2B_React_%2B_Electron-6D5CE7" alt="TypeScript, React, Electron">
  <a href="https://github.com/MrLesk/microdeck/stargazers"><img src="https://img.shields.io/github/stars/MrLesk/microdeck?color=6D5CE7&label=stars" alt="GitHub stars"></a>
</p>

<p align="center">
  <picture>
    <source type="image/webp" srcset=".github/assets/desktop.webp">
    <source type="image/gif" srcset=".github/assets/desktop.gif">
    <img src=".github/assets/desktop.gif" alt="MicroDeck desktop app editing keys on Layer 2, previewing actions in the live event log, enabling actions with live key selection, checking the joystick, adjusting Layer 3 rotary dial volume, and showing Layer 1 locked for Codex" width="100%">
  </picture>
</p>

MicroDeck connects to your **Codex Micro** over USB or Bluetooth LE on macOS so you can assign ordered local actions to every key, dial turn, and joystick direction without flashing custom firmware.

> [!NOTE]
> MicroDeck is a local, MIT-licensed development preview, not a replacement for the firmware editor. It has no cloud account, no background installer, no arbitrary script runner, and no automatic firmware updates.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/how-it-works-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/how-it-works-light.png">
    <img src=".github/assets/how-it-works-light.png" alt="MicroDeck four-step flow: 01 Plug in or pair via USB or BLE, 02 Map keys, dial, and joystick on Layers 2-4, 03 Test safely in Monitor only mode with Preview, 04 Run local Mac and smart-home actions" width="100%">
  </picture>
</p>

---

## What you get

- <img src=".github/assets/features/pad.svg" width="20" height="20" alt=""> **Visual pad editor.** Click any of the 13 keys, rotary dial (turn left/right, press), or 4-way joystick (4 directions + center) to configure bindings.
- <img src=".github/assets/features/layers.svg" width="20" height="20" alt=""> **Live hardware layers.** Connects over USB or Bluetooth LE and tracks your physical layer (1-4) with a green dot. Layer 1 stays locked for Codex.
- <img src=".github/assets/features/covers.svg" width="20" height="20" alt=""> **Shelly shutters & Sonoff screens.** Send single commands or hold the joystick Up/Down to move selected covers together, with automatic Stop on return to center, layer switch, or disconnect.
- <img src=".github/assets/features/http.svg" width="20" height="20" alt=""> **Local HTTP requests.** Run GET or POST webhooks (2.5s timeout, no redirects) inside any ordered action sequence.
- <img src=".github/assets/features/audio.svg" width="20" height="20" alt=""> **macOS volume & local audio.** Step system volume by 5% with the rotary dial, mute audio, or play and stop local sound clips.
- <img src=".github/assets/features/lights.svg" width="20" height="20" alt=""> **Live RGB key lights.** Drive Solid, Pulse, or Off colors on agent keys (`AG00`-`AG05`), including optional pulse colors for selected keys.
- <img src=".github/assets/features/safety.svg" width="20" height="20" alt=""> **Safe by default.** Starts in **Monitor only** mode, previews steps without running them, pauses after saving or importing, and isolates hardware access from the React UI.
- <img src=".github/assets/features/cli.svg" width="20" height="20" alt=""> **CLI tools & simulator.** Check transports, permissions, and live events with `list`, `probe`, `monitor`, and a hardware-free `demo`.

<details>
<summary>Preview Layer 3 rotary dial volume editor and live event log</summary>
<br>
<p align="center">
  <img src=".github/assets/controls.webp" alt="MicroDeck Layer 3 showing the rotary dial mapped to System volume Up with Preview output in the event log" width="100%">
</p>
</details>

---

## Try it

Requires Node.js 24+ and Bun 1.4+. From the repository root:

```sh
bun install --frozen-lockfile
bun run check
bun run demo
bun run desktop
```

The starter profile ships with three local selection toggles on Layer 2 (`Screen`, `Balcony`, `Window`) and volume/stop-audio dial actions on Layer 3. It has no network targets and never overwrites hardware mappings.

---

## First mapping

1. **Connect your Codex Micro** over USB or Bluetooth. First launch starts in **Monitor only** mode. The green dot shows the active hardware layer; clicking a layer tab only changes what you are editing. Layer 1 is reserved for Codex.
2. **Switch the physical pad to Layer 2, 3, or 4.** Press a key and watch for its ID in the event log. MicroDeck only sees controls that send vendor events (standard shortcuts and unassigned keys do not send them automatically; use Work Louder Input to configure the pad if needed). Other apps can still react to the same physical key.
3. **Create a toggle action.** Click one of the first six keys on the visual pad, select **Press**, and add **Toggle selection**. Keep **This key** selected (or pick another key by name), add a label, and save. Click **Preview** to list steps in the event log without running them. Click **Enable actions** to let physical presses run the saved profile. Press the key twice to select and clear it, and use **Run when** on another binding to require that selection.
4. **Pause and resume safely.** MicroDeck remembers **Enable actions** or **Pause actions** locally for the current profile. After a restart or reconnect, it waits for fresh device status before handling input (you can pause while offline to cancel auto-resume). Disconnects and layer changes clear active selections and cancel queued actions. Saving or importing a profile pauses actions until you enable them again. Quit the app to stop monitoring.

Editing a binding and removing all of its actions clears that binding on save.

---

## Actions & safety notes

Each binding supports one optional `Run when` key condition and up to **8 ordered actions** across key press/release, dial turns/click, and joystick directions/center (no hold or double-tap detection yet).

| Action | What it does |
| --- | --- |
| **Toggle selection** | Selects or clears one of the first six keys (`AG00`-`AG05`), with an optional pulse light |
| **Move selected cover** | Uses joystick Up/Down to drive all selected Shelly shutters or Sonoff RF projector together |
| **Shelly shutter** | Sends a single Open, Close, or Stop command to a Shelly Gen 1 roller or Gen 2+ cover (channel 0) |
| **HTTP request** | Sends a local GET or POST request (2.5s timeout, no redirects; an error stops the sequence) |
| **System volume** | Changes macOS volume by 5% (`Up` / `Down`) or toggles `Mute` |
| **Play / Stop sound** | Plays or stops local audio files copied into the app's sounds folder |
| **Key light** | Sets live Solid, Pulse, or Off RGB color on `AG00`-`AG05` |

**Important limitations:**

- **No credential storage:** do not enter secrets. HTTP URLs and request bodies are stored as plain text in `~/Library/Application Support/MicroDeck/profile.json` and in exported files. Use only trusted destinations and review imports before enabling actions.
- **Shelly shutters & joystick safety:** add **Toggle selection** to a key (optionally with a pulse color), then add **Move selected cover** to both Joystick Up and Down with the matching key and device. Multiple selected covers move together. Returning to center, moving sideways, switching layers, pausing, or disconnecting sends a best-effort Stop only for covers started by MicroDeck. Changing selection during travel requires returning to center. Always rely on independent hardware travel limits and wall switches: a dropped connection, lost event, or crash can prevent Stop.
- **Sonoff RF projector:** full-travel target where only Up and Down transmit. It reuses your Mac's existing Codex Action Bridge `screen.projector.up/down` settings from `actions.json` and the protected `projector-screen` entry in `secrets.json` under `~/Library/Application Support/Codex Action Bridge` without running the old listener or exporting the key. Allow Local Network access if macOS prompts.
- **Hardware quirks & live LEDs:** firmware numbers layers starting at 1. On this keymap, physical clockwise turns report `ENC_CC` (labels are reversed). Key light changes are live only (not written to firmware) and other apps can override them. Audio files are referenced by filename inside the app's sounds folder, so reselect clips on a new Mac.

---

## Package locally on macOS

Quit MicroDeck, then build and install `/Applications/MicroDeck.app`:

```sh
bun run package:mac
```

Previous builds are backed up under `release/previous-*`. To reinstall without rebuilding, run `bun run install:mac`. Packaged builds are locally signed (not notarized for public distribution). Run `bun run smoke` to verify the installed app with a temporary profile, shared hardware access, and actions paused.

---

## Command line

`bun run demo` uses simulated events and runs without hardware. For live checks on macOS, plug in a data cable or pair via Bluetooth:

```sh
bun run list              # Show transports and Input Monitoring permission state
bun run probe             # Print status after a device reply (append `usb` or `ble`; USB has priority)
bun run monitor           # Print status every 5s plus button, dial, and joystick events (Ctrl+C to exit)
```

If access is denied, allow the app or your terminal under **System Settings &rarr; Privacy &amp; Security &rarr; Input Monitoring**, then restart it. The CLI opens only matching devices in shared mode, sends only `device.status`, and never runs actions or modifies your keymap. Note that the layer number printed by `monitor` is a firmware sample and should not be used directly for action routing.

---

## Project layout & hardware notes

| Package | Responsibility |
| --- | --- |
| `packages/protocol` | Report encoding, bounded decoding, reply matching, and event filtering |
| `packages/device-codex-micro` | macOS IOKit USB/Bluetooth access via Koffi; waits for fresh status after input and drops ambiguous layer-change batches |
| `packages/core` | Versioned Zod profile validation, selection state, button edges, and joystick thresholds |
| `apps/desktop` | Sandboxed React editor, main-process action runner, and isolated device utility process (the renderer cannot send raw hardware commands) |
| `apps/cli` | Shared session code for real hardware (`list`, `probe`, `monitor`) and simulated `demo` input |

Verified CLI status round trips over Bluetooth LE and USB on Apple silicon with firmware `0.6.3-rc.12` and `0.7.0`. Firmware `0.7.0` uses a dedicated USB control interface and a combined Bluetooth interface. For Bluetooth in the desktop app, click **Set up Input Monitoring**, allow **MicroDeck** under **System Settings &rarr; Privacy &amp; Security &rarr; Input Monitoring**, then quit and reopen it (use `+` to pick the exact app bundle if needed; terminal permissions do not carry over to a normal launch). Automated tests run against synthetic device events and a local HTTP server and do not verify physical actuators.

---

## Credits & License

Thanks to Eli Benveniste for [FreeMicro's protocol notes](https://github.com/eliBenven/freemicro/blob/main/docs/PROTOCOL.md) and macOS reference implementation. Hardware calls use [Koffi](https://koffi.dev/) to talk to Apple frameworks. MicroDeck is independent of Work Louder and OpenAI.

Released under the [MIT License](LICENSE).
