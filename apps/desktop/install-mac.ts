import { execFileSync } from "node:child_process";
import { lstatSync, mkdtempSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";

const source = resolve("release/mac-" + process.arch, "MicroDeck.app");
const destination = "/Applications/MicroDeck.app";

function verify(path: string) {
  if (!lstatSync(path).isDirectory()) throw Error("Not an app bundle: " + path);
  const id = execFileSync("/usr/bin/plutil", [
    "-extract", "CFBundleIdentifier", "raw", join(path, "Contents/Info.plist"),
  ], { encoding: "utf8" }).trim();
  if (id !== "org.microdeck.desktop") throw Error("Unexpected app at " + path);
  execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", path]);
}

verify(source);
const running = execFileSync("/bin/ps", ["-axo", "comm="], { encoding: "utf8" });
if (running.includes("/MicroDeck.app/Contents/MacOS/MicroDeck")) {
  throw Error("Quit MicroDeck, then run bun run install:mac.");
}
if (lstatSync(source).dev !== lstatSync("/Applications").dev) {
  throw Error("Build on the same volume as /Applications.");
}
let previous: string | undefined;
if (lstatSync(destination, { throwIfNoEntry: false })) {
  verify(destination);
  previous = join(mkdtempSync("release/previous-"), "MicroDeck.app");
  renameSync(destination, previous);
  console.log("Previous build:", previous);
}
try {
  renameSync(source, destination);
} catch (error) {
  if (previous) renameSync(previous, destination);
  throw error;
}
console.log("Installed", destination);
