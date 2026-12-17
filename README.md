# MicroDeck

A local, MIT-licensed macOS editor for the Codex Micro. Configure the 13 keys, rotary dial and joystick, watch events, and run actions on your Mac. Built with TypeScript, React and Electron. This is a development preview, not a replacement for the firmware editor.

## Try it

Install Node.js 24 and Bun 1.4. From the repository root, run

```sh
bun install --frozen-lockfile
bun run check
bun run demo
bun run desktop
```

## First mapping

1. Connect the Micro by USB or Bluetooth. The first launch starts in **Monitor only**. The green dot indicates the actual hardware layer. Clicking a layer tab only changes the editor. Layer 1 is reserved for Codex.
2. Switch the physical pad to layer 2, 3 or 4. Press a key and look for its ID in the event log. MicroDeck only sees controls that emit vendor events. Standard keyboard shortcuts and unassigned keys do not automatically emit them. Use Work Louder Input to configure the keyboard if needed. Other apps can still respond to the same physical key.
3. Click one of the first six keys on the visual keyboard and choose **Press**. Add a **Toggle selection** action. Leave **This key** selected or choose another key by name. Enter a label and save. **Preview** lists steps without executing them. **Enable actions** lets physical input run the saved profile. Press the key twice to select and clear the target. Use **Run when** on another binding to require that selection.
4. MicroDeck remembers **Enable actions** or **Pause actions** locally for the current profile. After a restart or reconnect it waits for fresh keyboard status before handling input. You can pause while offline to cancel automatic resume. Disconnects and layer changes clear selections and cancel queued actions. No shutter or projector is automatically selected. Saving or importing a profile pauses actions until you enable them again. Quit to stop monitoring.

The starter profile contains three local toggles on layer 2 and volume/stop-audio dial actions on layer 3. It has no network targets. Hardware mappings are not overwritten. Editing a binding and removing all its actions clears it on save.

## Actions and limitations

- Press and release, dial turns and click, four joystick directions and return to center. Each binding supports one selection condition and up to eight ordered actions. No hold or double-tap detection yet.
- HTTP GET/POST and Shelly Gen 1 roller or Gen 2+ cover commands (channel 0). Requests time out after 2.5 seconds and do not follow redirects. An error stops that sequence. Use only trusted destinations. No built-in credential storage: **do not enter secrets**. URLs and bodies are plain text in the local profile and exports.
- **Shelly shutter** sends a single command. For joystick control, add **Toggle selection** to a key, optionally enable its pulse color, then add **Move selected cover** to both Up and Down with the matching key and device. Multiple selected covers start together. Returning to center, moving sideways, switching layers, pausing or disconnecting sends a best-effort Stop only for shutters started by this controller. Changing selection during travel requires returning to center. Use independent travel limits and local controls: a failed connection, lost event or process crash can prevent Stop.
- **Sonoff RF** is a full-travel projector target. Only Up and Down transmit. It reuses the Mac's existing Codex Action Bridge `screen.projector.up/down` settings from `actions.json` and the protected `projector-screen` entry in `secrets.json` under `~/Library/Application Support/Codex Action Bridge`. MicroDeck sends these requests directly, without running the old listener or exporting the device key. Allow Local Network access if prompted.
- The firmware reports physical layer numbers starting at 1. Hardware dial labels on this keymap are reversed: physical clockwise reports ENC_CC. Each tick changes volume by five percentage points.
- Play or stop a local sound, control macOS volume, or send an agent-key light (AG00–AG05). LED changes are live, not saved to firmware; other apps can override them. Audio is copied into the app's sounds folder. Profiles reference file names, so reselect sounds on a new Mac.
- Profile: `~/Library/Application Support/MicroDeck/profile.json`. Exports include only saved bindings. Review imports before enabling. No cloud account, background installation, arbitrary scripts or automatic firmware updates.

## Package locally

On macOS, quit MicroDeck and run `bun run package:mac` to build and install `/Applications/MicroDeck.app`. Previous builds are saved under `release/previous-*`. To retry installation without rebuilding, run `bun run install:mac`. The app is locally signed, not notarized for public distribution. Run `bun run smoke` to check the installed app with a temporary profile, shared hardware access and actions paused.

## Command line

The demo uses simulated events and runs without a keyboard. For live checks on macOS, pair the pad or plug in a data cable.

```sh
bun run list
bun run probe
bun run monitor
```

- `list` shows transports and the Input Monitoring permission state.
- `probe` prints a status record after a matching device reply. Append `usb` or `ble` to choose a transport. USB has priority by default.
- `monitor` prints status every five seconds plus supported button, dial and joystick events. Press Control-C to exit. If the device disconnects, rerun the command. The displayed layer index comes directly from firmware. It is a sample, so avoid using it for action routing.

If access is denied, check System Settings → Privacy & Security → Input Monitoring for the app or your trusted terminal, then restart it. The CLI opens only a matching pad in shared mode. Its only device request is `device.status`. It never runs Smart Actions or writes your keymap.

## Development

- `packages/protocol` handles report encoding, bounded decoding, reply matching and filtering.
- `packages/device-codex-micro` isolates macOS IOKit calls via Koffi. Desktop sessions wait for a fresh status reply after input and drop ambiguous batches across layer changes. The device does not include a reliable layer ID with each event.
- `packages/core` validates versioned profiles with Zod and handles selection state, button edges and joystick thresholds.
- `apps/desktop` separates the sandboxed React editor, main-process actions and a dedicated device process. The renderer cannot send raw hardware commands.
- `apps/cli` uses the same session code for real hardware and synthetic input.

Verified CLI status round trips over Bluetooth LE and USB on Apple silicon with firmware 0.6.3-rc.12 and 0.7.0. Firmware 0.7.0 uses a dedicated USB control interface and a combined Bluetooth interface. For Bluetooth, click **Set up Input Monitoring**, allow **MicroDeck** under System Settings → Privacy & Security → Input Monitoring, then quit and reopen it. If needed, use the + button to select the exact app you launched. A terminal's permission does not automatically cover a normal launch. No patched Input app or custom firmware is required. Tests use synthetic device events and a local HTTP server; they do not prove physical actuator behavior.

## Credits

Thanks to Eli Benveniste for [FreeMicro's protocol notes](https://github.com/eliBenven/freemicro/blob/main/docs/PROTOCOL.md) and macOS reference implementation. The TypeScript implementation uses [Koffi](https://koffi.dev/) to call Apple's frameworks. MicroDeck is independent of Work Louder and OpenAI. MIT licensed.
