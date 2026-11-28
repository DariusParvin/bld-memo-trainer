// Open a dev page in headless Chrome and wait until its <title> starts with "RESULT",
// then print the page's #log and title. Uses the DevTools protocol (Node >= 22).
//
//   python3 -m http.server 8765 &   (from the repo root)
//   node dev/run-headless.mjs "http://127.0.0.1:8765/dev/scramble-check.html?n=25"
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2];
const timeoutMs = Number(process.argv[3] ?? 180000);
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "bld-chrome-"))}`, "about:blank",
], { stdio: "ignore" });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await delay(200);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
  }
  if (!target) throw new Error("chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  const consoleLines = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
    if (msg.method === "Runtime.consoleAPICalled") consoleLines.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    if (msg.method === "Runtime.exceptionThrown") consoleLines.push("EXCEPTION " + msg.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await send("Runtime.enable");
  await send("Page.navigate", { url });
  const t0 = Date.now();
  let title = "";
  while (Date.now() - t0 < timeoutMs) {
    await delay(500);
    title = (await evaluate("document.title")) ?? "";
    if (title.startsWith("RESULT")) break;
  }
  console.log(await evaluate("document.getElementById('log')?.textContent"));
  if (consoleLines.length) console.log("--- console ---\n" + consoleLines.join("\n"));
  console.log(title.startsWith("RESULT") ? title : `TIMEOUT after ${timeoutMs} ms (title: ${title})`);
  process.exitCode = title.startsWith("RESULT pass=") && title.endsWith("fail=0") ? 0 : 1;
  ws.close();
} finally {
  chrome.kill();
}
