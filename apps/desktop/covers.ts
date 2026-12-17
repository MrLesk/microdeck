import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { requestFor } from "@microdeck/core";
import type { Send } from "./motion.ts";

// Read only the existing named projector settings. Never import credentials
// into the renderer/profile, or execute commands from the previous bridge.
async function projector(directory: string, operation: "open" | "close") {
  const file = join(directory, "secrets.json");
  const metadata = await stat(file);
  if (
    !metadata.isFile() ||
    metadata.mode & 0o077 ||
    metadata.uid !== process.getuid?.()
  )
    throw Error("Private settings required");
  const { actions } = JSON.parse(
    await readFile(join(directory, "actions.json"), "utf8"),
  );
  const action =
    actions["screen.projector." + (operation === "open" ? "up" : "down")];
  if (
    action?.type !== "sonoff-rf" ||
    action.device !== "projector-screen" ||
    !Number.isInteger(action.channel) ||
    action.channel < 0 ||
    action.channel > 63
  )
    throw Error("Invalid projector action");
  const { sonoffDevices } = JSON.parse(await readFile(file, "utf8"));
  const { host, deviceKey, deviceId } = sonoffDevices[action.device];
  if (
    typeof host !== "string" ||
    !/^[a-zA-Z0-9.-]+(:\d+)?$/.test(host) ||
    typeof deviceKey !== "string" ||
    deviceKey.length < 8 ||
    typeof deviceId !== "string" ||
    !/^[a-zA-Z0-9]{6,32}$/.test(deviceId)
  )
    throw Error("Invalid RF configuration");
  // Sonoff LAN transmit protocol, matching the original RF transmitter.
  const iv = randomBytes(16);
  const cipher = createCipheriv(
    "aes-128-cbc",
    createHash("md5").update(deviceKey).digest(),
    iv,
  );
  const payload = JSON.stringify({ cmd: "transmit", rfChl: action.channel });
  const data = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]).toString("base64");
  const result = await fetch("http://" + host + "/zeroconf/transmit", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(2500),
    headers: { "Content-Type": "application/json", Connection: "close" },
    body: JSON.stringify({
      sequence: String(Date.now()),
      deviceid: deviceId,
      selfApikey: "123",
      data,
      encrypt: true,
      iv: iv.toString("base64"),
    }),
  });
  if (!result.ok || (await result.json()).error !== 0)
    throw Error("RF request failed");
}
export function coverSender(directory: string): Send {
  return async (target, operation) => {
    if (target.model === "Sonoff RF") {
      if (operation !== "stop") await projector(directory, operation);
      return;
    }
    const { url } = requestFor({ type: "shelly", ...target, operation });
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    await response.body?.cancel();
    if (!response.ok) throw Error("Shelly request failed");
  };
}
