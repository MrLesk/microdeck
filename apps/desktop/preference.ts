import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Profile } from "@microdeck/core";

// A local opt-in applies only to the same validated profile. Never load an
// enabled flag from an imported profile or persist transient selections.
function fingerprint(profile: Profile) {
  return createHash("sha256").update(JSON.stringify(profile)).digest("hex");
}

export function remembersActions(directory: string, profile: Profile): boolean {
  try {
    const saved = readFileSync(join(directory, "actions.json"), "utf8");
    return JSON.parse(saved)?.enabledFor === fingerprint(profile);
  } catch {
    return false;
  }
}

export function rememberActions(
  directory: string,
  profile: Profile,
  enabled: boolean,
) {
  // Finish this tiny write before acknowledging the click, even on immediate
  // quit. An interrupted or unreadable preference always starts paused.
  const value = { enabledFor: enabled ? fingerprint(profile) : null };
  writeFileSync(join(directory, "actions.json"), JSON.stringify(value) + "\n", {
    mode: 0o600,
    flush: true,
  });
}
