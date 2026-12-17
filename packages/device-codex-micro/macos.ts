import koffi from "koffi";
import { REPORT_ID, type Transport } from "@microdeck/protocol";
import { supportsReports, wireReport } from "./interfaces.ts";
import { InputMonitoringRequired } from "./index.ts";

const io = koffi.load("/System/Library/Frameworks/IOKit.framework/IOKit");
const cf = koffi.load("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
const matching = io.func("void *IOServiceMatching(const char *)");
const services = io.func("int IOServiceGetMatchingServices(uint32_t, void *, _Out_ uint32_t *)");
const next = io.func("uint32_t IOIteratorNext(uint32_t)");
const release = io.func("int IOObjectRelease(uint32_t)");
const property = io.func("void *IORegistryEntryCreateCFProperty(uint32_t, void *, void *, uint32_t)");
const createString = cf.func("void *CFStringCreateWithCString(void *, const char *, uint32_t)");
const getString = cf.func("bool CFStringGetCString(void *, void *, long, uint32_t)");
const getNumber = cf.func("bool CFNumberGetValue(void *, int, _Out_ int32_t *)");
const free = cf.func("void CFRelease(void *)");
const utf8 = 0x08000100;
const access = io.func("int IOHIDCheckAccess(int)");
export function requestMonitoring() {
  if (access(1) === 2) {
    io.func("bool IOHIDRequestAccess(int)")(1);
    return true;
  }
  return false;
}
const create = io.func("void *IOHIDDeviceCreate(void *, uint32_t)");
const open = io.func("int IOHIDDeviceOpen(void *, uint32_t)");
const close = io.func("int IOHIDDeviceClose(void *, uint32_t)");
const write = io.func("int IOHIDDeviceSetReport(void *, int, long, const void *, long)");
const callback = koffi.proto("void MicroReport(void *, int, void *, int, uint32_t, void *, long)");
const register = io.func("void IOHIDDeviceRegisterInputReportCallback(void *, void *, long, MicroReport *, void *)");
const schedule = io.func("void IOHIDDeviceScheduleWithRunLoop(void *, void *, void *)");
const unschedule = io.func("void IOHIDDeviceUnscheduleFromRunLoop(void *, void *, void *)");
const currentLoop = cf.func("void *CFRunLoopGetCurrent()");
const pump = cf.func("int CFRunLoopRunInMode(void *, double, bool)");

function read(service: number, key: string): string | number | undefined {
  const name = createString(null, key, utf8);
  const ref = property(service, name, null, 0);
  free(name);
  if (!ref) return;
  try {
    if (key === "Transport") {
      const buf = Buffer.alloc(100);
      if (getString(ref, buf, buf.length, utf8)) return buf.toString().split("\0")[0];
    } else {
      const value = [0];
      if (getNumber(ref, 3, value)) return value[0];
    }
  } finally {
    free(ref);
  }
}

// Service handles belong to the iterator pass. Only the created HID device escapes.
function visit(accept: (service: number, transport: Transport) => void) {
  const out = [0];
  if (services(0, matching("IOHIDDevice"), out) !== 0 || !out[0]) {
    throw new Error("Cannot enumerate macOS HID devices");
  }
  const iterator = out[0];
  try {
    for (let service = next(iterator); service; service = next(iterator)) {
      try {
        if (read(service, "VendorID") !== 0x303a || read(service, "ProductID") !== 0x8360) continue;
        // 0.7.0 separates keyboard, consumer, pointer and vendor reports.
        // Earlier firmware combines them; both provide 63-byte payloads.
        if (!supportsReports(read(service, "MaxInputReportSize"), read(service, "MaxOutputReportSize"))) continue;
        const transport = read(service, "Transport");
        if (transport === "USB") accept(service, "usb");
        if (transport === "Bluetooth Low Energy") accept(service, "ble");
      } finally {
        release(service);
      }
    }
  } finally {
    release(iterator);
  }
}

export function list() {
  const devices: Transport[] = [];
  visit((_, transport) => devices.push(transport));
  return { devices, inputMonitoring: ["granted", "denied", "unknown"][access(1)] ?? "unknown" };
}

export function connect(transport: Transport, receive: (data: Uint8Array) => void) {
  let device: bigint | null = null;
  let dedicatedUsb = false;
  visit((service, kind) => {
    if (kind !== transport || device) return;
    dedicatedUsb = kind === "usb" && read(service, "PrimaryUsagePage") === 0xff00;
    // Only the combined keyboard interface needs keyboard monitoring.
    // macOS still decides access to the vendor-only interface via IOHIDDeviceOpen.
    if (!dedicatedUsb && access(1) !== 0) {
      throw new InputMonitoringRequired();
    }
    device = create(null, service);
  });
  if (!device) throw new Error("Codex Micro unavailable on " + transport);
  const result = open(device, 0); // Shared access. Never seize the keyboard.
  if (result !== 0) {
    free(device);
    throw new Error("Cannot open Codex Micro (0x" + (result >>> 0).toString(16) + ")");
  }
  const loop = currentLoop();
  const mode = createString(null, "kCFRunLoopDefaultMode", utf8);
  const buffer = Buffer.alloc(64);
  let failed = false;
  let closed = false;
  const handler = koffi.register((
    _ctx: unknown, code: number, _sender: unknown, _type: number,
    id: number, data: bigint, length: number,
  ) => {
    if (code !== 0) failed = true;
    if (closed || failed || id !== REPORT_ID || !data || length <= 0 || length > buffer.length) return;
    try {
      // Copy bytes instead of exposing an external buffer to Electron's V8 sandbox.
      receive(koffi.decode(data, "uint8_t", length));
    } catch {
      failed = true; // Never throw through a native callback.
    }
  }, koffi.pointer(callback));

  function dispose() {
    if (closed) return;
    closed = true;
    register(device, buffer, buffer.length, null, null);
    unschedule(device, loop, mode);
    close(device, 0);
    free(device);
    free(mode);
    koffi.unregister(handler);
  }

  try {
    register(device, buffer, buffer.length, handler, null);
    schedule(device, loop, mode);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    poll() {
      if (closed) throw new Error("Session closed");
      pump(mode, 0.02, true);
      if (failed) throw new Error("Failed to receive a device report");
    },
    send(report: Uint8Array) {
      if (closed) throw new Error("Session closed");
      const payload = wireReport(report,dedicatedUsb);
      const code = write(device, 1, REPORT_ID, payload, payload.length);
      if (code !== 0) throw new Error("Status request failed (0x" + (code >>> 0).toString(16) + ")");
    },
    close: dispose,
  };
}
