import { build } from "esbuild";
import { copyFile, cp, mkdir, realpath } from "node:fs/promises";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";

const src = "apps/desktop/";
await mkdir("dist", { recursive: true });
await Promise.all([
  build({
    entryPoints: ["main", "preload", "device"].map(
      (file) => src + file + ".ts",
    ),
    bundle: true,
    outdir: "dist",
    outExtension: { ".js": ".cjs" },
    format: "cjs",
    platform: "node",
    target: "node22",
    external: ["electron", "koffi"],
  }),
  build({
    entryPoints: [src + "editor.tsx"],
    bundle: true,
    outdir: "dist",
    minify: true,
    platform: "browser",
    target: "chrome130",
  }),
  copyFile(src + "index.html", "dist/index.html"),
]);
// Keep the native binary outside the JS bundle, matching the build host.
const requireDevice = createRequire(
  import.meta.resolve("@microdeck/device-codex-micro"),
);
const base = dirname(await realpath(requireDevice.resolve("koffi")));
if (process.platform === "darwin") {
  const native = "@koromix/koffi-darwin-" + process.arch;
  await cp(base, "dist/node_modules/koffi", {
    recursive: true,
    dereference: true,
  });
  await cp(join(base, "..", native), join("dist/node_modules", native), {
    recursive: true,
    dereference: true,
  });
}
