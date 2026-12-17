import { it, expect, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { Output } from "./actions.ts";

it("runs a saved sequence against loopback in order and refuses redirects", async () => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.method + " " + req.url);
    if (req.url === "/redirect") res.writeHead(302, { Location: "/unwanted" });
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing HTTP address");
    const url = "http://127.0.0.1:" + address.port;
    const output = new Output();
    const log = vi.fn();
    const light = vi.fn();
    output.run(
      [
        { type: "http", url: url + "/test", method: "POST", body: "demo" },
        { type: "shelly", model: "Gen 2+", url, operation: "stop" },
        { type: "led", effect: "Pulse", color: "#123456", key: "AG00" },
        { type: "http", url: url + "/redirect", method: "GET", body: "" },
      ],
      "",
      light,
      log,
    );
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith("Action failed"));
    expect(requests).toEqual([
      "POST /test",
      "GET /rpc/Cover.Stop?id=0",
      "GET /redirect",
    ]);
    expect(light).toHaveBeenCalledOnce();
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
it("cancels work queued before a layer change", async () => {
  const output = new Output();
  const light = vi.fn();
  output.run(
    [{ type: "led", effect: "Solid", key: "AG03", color: "#ffffff" }],
    "",
    light,
    vi.fn(),
  );
  output.reset();
  await new Promise((resolve) => setImmediate(resolve));
  expect(light).not.toHaveBeenCalled();
});
