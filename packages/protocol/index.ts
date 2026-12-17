export type Transport = "usb" | "ble";
export type Message = Record<string, unknown>;
export const REPORT_ID = 6;
const DATA = 2;
const CHUNK = 61;
const MAX_LINE = 64 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

function object(value: unknown): value is Message {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// macOS passes the report ID separately. BLE also needs it in the buffer.
export function encode(message: Message, transport: Transport): Uint8Array[] {
  const bytes = new TextEncoder().encode(JSON.stringify(message) + "\r\n");
  const prefix = transport === "ble" ? 1 : 0;
  const reports: Uint8Array[] = [];
  for (let start = 0; start < bytes.length; start += CHUNK) {
    const chunk = bytes.subarray(start, start + CHUNK);
    const report = new Uint8Array(63 + prefix);
    if (prefix) report[0] = REPORT_ID;
    report.set([DATA, chunk.length], prefix);
    report.set(chunk, prefix + 2);
    reports.push(report);
  }
  return reports;
}

export class ReportDecoder {
  private line: number[] = [];
  private overflow = false;

  feed(report: Uint8Array): Message[] {
    const prefix = report[0] === REPORT_ID ? 1 : 0;
    if (report[prefix] !== DATA) return [];
    const size = report[prefix + 1];
    if (size === undefined || size > CHUNK || size + prefix + 2 > report.length) {
      this.line = [];
      return [];
    }

    const messages: Message[] = [];
    for (const byte of report.subarray(prefix + 2, prefix + 2 + size)) {
      if (byte === 10) {
        const line = this.line;
        const valid = !this.overflow && line.at(-1) === 13;
        this.line = [];
        this.overflow = false;
        if (!valid) continue;
        try {
          const message: unknown = JSON.parse(decoder.decode(Uint8Array.from(line)));
          if (object(message)) messages.push(message);
        } catch {
          // A partial message can be present when monitoring starts.
        }
      } else if (this.line.length < MAX_LINE) {
        this.line.push(byte);
      } else {
        this.overflow = true;
      }
    }
    return messages;
  }
}

export type Status = {
  firmware: string;
  layerIndex: number;
  battery?: number;
  charging?: boolean;
};

export function readStatus(message: Message, id: number): Status | undefined {
  if (message.id !== id) return;
  if (message.error != null) throw new Error("Keyboard rejected device.status");
  const data = message.result;
  if (!object(data) || typeof data.version !== "string" ||
      !/^[\w.+-]{1,80}$/.test(data.version) ||
      typeof data.layer_index !== "number" || !Number.isSafeInteger(data.layer_index) ||
      data.layer_index < 0) return;
  return {
    firmware: data.version,
    layerIndex: data.layer_index,
    battery: typeof data.battery === "number" && data.battery >= 0 && data.battery <= 100
      ? data.battery : undefined,
    charging: typeof data.is_charging === "boolean" ? data.is_charging : undefined,
  };
}

export type ControlEvent =
  | { type: "key"; key: string; pressed: boolean }
  | { type: "joystick"; angle: number; distance: number };

// Only expose pad controls. Other replies may include private configuration.
export function controlEvent(message: Message): ControlEvent | undefined {
  const method = message.m ?? message.method;
  const p = message.p ?? message.params;
  if (!object(p)) return;
  if (method === "v.oai.hid" && (p.k === "ENC_CC" || p.k === "ENC_CW") && p.act === undefined) {
    return { type: "key", key: p.k, pressed: true };
  }
  if (method === "v.oai.hid" && typeof p.k === "string" &&
      /^(?:AG\d{2}|ACT\d{2}|ENC_(?:CLK|CW|CC))$/.test(p.k) &&
      (p.act === 0 || p.act === 1)) {
    return { type: "key", key: p.k, pressed: p.act === 1 };
  }
  if (method === "v.oai.rad" && typeof p.a === "number" && Number.isFinite(p.a) &&
      typeof p.d === "number" && Number.isFinite(p.d)) {
    return { type: "joystick", angle: p.a, distance: p.d };
  }
}
