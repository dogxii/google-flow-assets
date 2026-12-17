import fs from "node:fs";

export const MANAGED_BROWSER_ID = "browser";

export function sleep(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(new Error("Đã huỷ quá trình."));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error("Đã huỷ quá trình."));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function resolveBrowserProgram(host, browserType = "auto") {
  const preferred =
    browserType === "chrome" || browserType === "edge" ? [browserType] : ["chrome", "edge"];

  for (const name of preferred) {
    const found = await host.which(name).catch(() => null);
    if (found) return { program: name, path: found };
  }

  if (browserType === "chrome" || browserType === "edge") {
    throw new Error(
      `Không tìm thấy ${browserType}. Cài đặt trình duyệt hoặc trỏ đường dẫn thủ công bằng lệnh: omg plugin program google-flow-assets ${browserType} <path>`,
    );
  }

  throw new Error(
    "Không tìm thấy Google Chrome hoặc Microsoft Edge trên máy. Hãy cài Chrome/Edge hoặc chỉ định đường dẫn qua: omg plugin program google-flow-assets chrome <path>",
  );
}

export async function getCdpVersion(port = 9222, { fetchFn = globalThis.fetch, timeoutMs = 1500 } = {}) {
  try {
    const res = await fetchFn(`http://127.0.0.1:${port}/json/version`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function getCdpTargets(port = 9222, { fetchFn = globalThis.fetch, timeoutMs = 2000 } = {}) {
  try {
    const res = await fetchFn(`http://127.0.0.1:${port}/json/list`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function openCdpTab(
  port = 9222,
  url = "https://flow.google.com/",
  { fetchFn = globalThis.fetch } = {},
) {
  const encoded = encodeURIComponent(url);
  for (const [method, query] of [
    ["PUT", url],
    ["PUT", encoded],
    ["GET", encoded],
  ]) {
    try {
      const res = await fetchFn(`http://127.0.0.1:${port}/json/new?${query}`, {
        method,
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) return await res.json();
    } catch {}
  }

  const version = await getCdpVersion(port, { fetchFn });
  if (version?.webSocketDebuggerUrl) {
    const browserClient = await CdpClient.connect(version.webSocketDebuggerUrl);
    try {
      const created = await browserClient.send("Target.createTarget", { url });
      const targets = await getCdpTargets(port, { fetchFn });
      const found = targets.find((t) => t.id === created.targetId);
      if (found) return found;
    } finally {
      browserClient.close();
    }
  }

  throw new Error(`Không thể mở tab mới qua CDP trên cổng ${port}.`);
}

export async function activateCdpTab(port = 9222, targetId, { fetchFn = globalThis.fetch } = {}) {
  try {
    await fetchFn(`http://127.0.0.1:${port}/json/activate/${targetId}`, {
      method: "GET",
      signal: AbortSignal.timeout(2000),
    });
  } catch {}
}

export async function ensureBrowserWithCdp(options) {
  const {
    host,
    browserType = "auto",
    profileMode = "dedicated",
    cdpPort = 9222,
    flowUrl = "https://flow.google.com/",
    dedicatedProfileDir,
    onProgress,
  } = options;

  const fetchFn = host.fetch;

  const existing = await getCdpVersion(cdpPort, { fetchFn });
  if (existing) {
    return { launched: false, port: cdpPort, version: existing };
  }

  if (profileMode === "cdp-only") {
    throw new Error(
      `Không tìm thấy trình duyệt đang mở cổng CDP ${cdpPort}. Hãy mở Chrome/Edge với cờ --remote-debugging-port=${cdpPort} hoặc đổi sang chế độ "dedicated".`,
    );
  }

  const resolved = await resolveBrowserProgram(host, browserType);
  fs.mkdirSync(dedicatedProfileDir, { recursive: true });

  const args = [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${dedicatedProfileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    flowUrl,
  ];

  onProgress?.(
    `Đang mở ${resolved.program} với profile riêng (dedicated) trên cổng CDP ${cdpPort}…`,
  );

  const proc = await host.process.start(MANAGED_BROWSER_ID, resolved.program, args, {
    replace: true,
    ready: {
      url: `http://127.0.0.1:${cdpPort}/json/version`,
      timeoutMs: 25000,
    },
  });

  const version = await getCdpVersion(cdpPort, { fetchFn, timeoutMs: 3000 });
  if (!version) {
    throw new Error(
      `Đã khởi chạy ${resolved.program} nhưng cổng CDP ${cdpPort} chưa trả về /json/version. Hãy kiểm tra cổng CDP hoặc thử cổng khác.`,
    );
  }

  return {
    launched: true,
    port: cdpPort,
    version,
    browser: resolved.program,
    executable: resolved.path,
    pid: proc?.pid,
    userDataDir: dedicatedProfileDir,
  };
}

export class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;

    ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
      } catch {
        return;
      }

      if (typeof msg.id === "number") {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(
            new Error(`CDP ${entry.method} error: ${msg.error.message || JSON.stringify(msg.error)}`),
          );
        } else {
          entry.resolve(msg.result);
        }
        return;
      }

      if (msg.method) {
        const set = this.listeners.get(msg.method);
        if (set) {
          for (const handler of [...set]) {
            try {
              handler(msg.params || {});
            } catch {}
          }
        }
      }
    });

    ws.addEventListener("close", () => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error("Kết nối CDP đã đóng."));
      }
      this.pending.clear();
    });
  }

  static async connect(wsUrl, timeoutMs = 8000) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        reject(new Error("Hết thời gian kết nối WebSocket CDP."));
      }, timeoutMs);
      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("Không thể kết nối WebSocket tới CDP."));
      });
    });
    return new CdpClient(ws);
  }

  on(method, handler) {
    let set = this.listeners.get(method);
    if (!set) {
      set = new Set();
      this.listeners.set(method, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  waitForEvent(method, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Hết thời gian chờ sự kiện CDP ${method}`));
      }, timeoutMs);
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
    });
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (this.closed) {
      return Promise.reject(new Error("CDP client đã đóng."));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout sau ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async enableDomains() {
    await this.send("Page.enable");
    await this.send("DOM.enable");
    await this.send("Runtime.enable");
  }

  async evaluate(expression, { awaitPromise = true, timeoutMs = 30000 } = {}) {
    const res = await this.send(
      "Runtime.evaluate",
      { expression, awaitPromise, returnByValue: true },
      timeoutMs,
    );
    if (res?.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        "Lỗi thực thi script trong trang.";
      throw new Error(text);
    }
    return res?.result?.value;
  }

  async clickPoint(x, y) {
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
    await sleep(40);
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
    await sleep(40);
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
  }

  async insertText(text) {
    await this.send("Input.insertText", { text });
  }

  async pressKey(key, { code, windowsVirtualKeyCode, modifiers = 0 } = {}) {
    await this.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key,
      code: code || key,
      windowsVirtualKeyCode,
      modifiers,
    });
    await sleep(25);
    await this.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      code: code || key,
      windowsVirtualKeyCode,
      modifiers,
    });
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      try {
        this.ws.close();
      } catch {}
    }
  }
}
