import { _electron } from "playwright-core";
import { mkdtemp, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const directory = await mkdtemp(join(tmpdir(), "microdeck-test-"));
const packaged = process.argv.includes("--packaged");
const executablePath = resolve(
  packaged
    ? "/Applications/MicroDeck.app/Contents/MacOS/MicroDeck"
    : "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron",
);
const app = await _electron.launch({
  executablePath,
  args: ["--user-data-dir=" + directory, ...(packaged ? [] : ["."])],
  timeout: 12000,
});
try {
  const win = await app.firstWindow({ timeout: 8000 });
  win.setDefaultTimeout(4500);
  win.on("pageerror", (error) => console.error(error));
  await win.locator(".board").waitFor();
  await win.waitForFunction(
    () =>
      !document.querySelector(".device")?.textContent?.includes("Connecting…"),
  );
  console.log(await win.locator(".device").innerText());
  assert.equal(
    await realpath(await app.evaluate(({ app }) => app.getPath("userData"))),
    await realpath(directory),
  );
  assert.equal(await win.locator(".cap").count(), 13);
  assert.equal(await win.locator(".loghead span").innerText(), "Monitor only");
  await win.screenshot({ path: "dist/desktop.png" });
  const button = (name: string) =>
    win.getByRole("button", { name, exact: true });
  const target = win.getByLabel("Target key", { exact: true });
  const selectedTarget = () => target.locator("option:checked").innerText();
  assert.equal(await win.locator(".title").innerText(), "Balcony");
  assert.equal(await win.getByLabel("Control", { exact: true }).count(), 0);
  assert.equal(await selectedTarget(), "This key");
  assert.doesNotMatch(await win.locator("main").textContent() ?? "", /AG0\d|ACT\d\d/);
  await button("Layer 1").click();
  assert.ok(await button("Key 4").isDisabled());
  await win.locator(".tabs button").filter({ hasText: "Layer 2" }).click();
  await button("Key 2").click();
  await win.getByLabel("Label", { exact: true }).fill("Reading");
  assert.equal(await win.locator(".title").innerText(), "Reading");
  await button("Add action").click();
  assert.equal(await selectedTarget(), "This key");
  assert.equal(await target.inputValue(), "AG01");
  await target.selectOption({ label: "Balcony" });
  await button("Preview").click();
  await win
    .getByText(/not executed/)
    .first()
    .waitFor();
  await button("Save changes").click();
  await win.getByText("Saved · actions paused").waitFor();
  const saved = JSON.parse(
    await readFile(join(directory, "profile.json"), "utf8"),
  );
  assert.equal(saved.bindings["2:AG01:press"].label, "Reading");
  assert.equal(saved.bindings["2:AG01:press"].actions[0].key, "AG04");
  await button("Joystick").click();
  await button("left").click();
  await button("Dial").click();
  await button("Turn right").click();
  await win.reload();
  await win.locator(".board").getByText("Reading").waitFor();
  await button("Reading").click();
  assert.equal(await selectedTarget(), "Balcony");
  console.log("Editor smoke test passed");
} finally {
  await app.close();
}
