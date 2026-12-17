import { REPORT_ID } from "@microdeck/protocol";

export function wireReport(packet: Uint8Array, dedicatedUsb: boolean) {
  // Split USB has an explicit report ID. Legacy USB omits it and BLE
  // already includes the ID in the protocol encoder.
  return dedicatedUsb && packet.length === 63 ? Uint8Array.of(REPORT_ID, ...packet) : packet;
}

export function supportsReports(input: unknown, output: unknown) {
  return typeof input === "number" && input >= 63 &&
    typeof output === "number" && output >= 63;
}
