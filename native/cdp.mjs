import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execFileSync } from "node:child_process";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fileExists(targetPath) {
  try {
    return Boolean(targetPath && fs.existsSync(targetPath));
  } catch {
    return false;
  }
}

export function findBrowserExecutable(browserType = "auto", customPath = "") {
  if (customPath && fileExists(customPath)) {
    return { path: customPath, kind: "custom" };
  }

  const platform = process.platform;
  const chromeCandidates = [];
  const edgeCandidates = [];

  if (platform === "win32") {
    const programFiles = process.env["ProgramFiles"] || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local");

    chromeCandidates.push(
      path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
    );
    edgeCandidates.push(
      path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
    );
  } else if (platform === "darwin") {
    chromeCandidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      path.join(os.homedir(), "Applications", "Google Chrome.app", "Contents", "MacOS", "Google Chrome"),
    );
    edgeCandidates.push(
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  } else {
    for (const bin of ["google-chrome", "chromium", "chromium-browser"]) {
      try {
        const resolved = execFileSync("which", [bin], { encoding: "utf8" }).trim();
        if (resolved) chromeCandidates.push(resolved);
      } catch {}
    }
    for (const bin of ["microsoft-edge", "microsoft-edge-stable"]) {
      try {
        const resolved = execFileSync("which", [bin], { encoding: "utf8" }).trim();
        if (resolved) edgeCandidates.push(resolved);
      } catch {}
    }
  }

  const order =
    browserType === "edge"
      ? [
          ...edgeCandidates.map((p) => ({ path: p, kind: "edge" })),
          ...chromeCandidates.map((p) => ({ path: p, kind: "chrome" })),
        ]
      : [
          ...chromeCandidates.map((p) => ({ path: p, kind: "chrome" })),
          ...edgeCandidates.map((p) => ({ path: p, kind: "edge" })),
        ];

  for (const item of order) {
    if (fileExists(item.path)) return item;
  }
  return null;
}

export function getDefaultUserDataDirs() {
  const platform = process.platform;
  const dirs = [];
  if (platform === "win32") {
    const localAppData = process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local");
    dirs.push(
      { browser: "chrome", userDataDir: path.join(localAppData, "Google", "Chrome", "User Data") },
      { browser: "edge", userDataDir: path.join(localAppData, "Microsoft", "Edge", "User Data") },
    );
  } else if (platform === "darwin") {
    const appSupport = path.join(os.homedir(), "Library", "Application Support");
    dirs.push(
      { browser: "chrome", userDataDir: path.join(appSupport, "Google", "Chrome") },
      { browser: "edge", userDataDir: path.join(appSupport, "Microsoft Edge") },
    );
  } else {
    const config = path.join(os.homedir(), ".config");
    dirs.push(
      { browser: "chrome", userDataDir: path.join(config, "google-chrome") },
      { browser: "chromium", userDataDir: path.join(config, "chromium") },
      { browser: "edge", userDataDir: path.join(config, "microsoft-edge") },
    );
  }
  return dirs.filter((d) => fileExists(d.userDataDir));
}

export function discoverLocalProfiles() {
  const results = [];
  for (const entry of getDefaultUserDataDirs()) {
    const localStatePath = path.join(entry.userDataDir, "Local State");
    let infoCache = {};
    if (fileExists(localStatePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(localStatePath, "utf8"));
        infoCache = parsed?.profile?.info_cache || {};
      } catch {}
    }

    let subdirs = [];
    try {
      subdirs = fs
        .readdirSync(entry.userDataDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && (d.name === "Default" || /^Profile \d+$/i.test(d.name)))
        .map((d) => d.name);
    } catch {}

    for (const dirName of subdirs) {
      const meta = infoCache[dirName] || {};
      results.push({
        browser: entry.browser,
        userDataDir: entry.userDataDir,
        profileDirectory: dirName,
        name: meta.name || dirName,
        email: meta.user_name || "",
      });
    }
  }
  return results;
}

export async function getCdpVersion(port = 9222, timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getCdpTargets(port = 9222, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function openCdpTab(port = 9222, url = "https://flow.google.com/") {
  const encoded = encodeURIComponent(url);
  for (const method of ["PUT", "GET"]) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?${url}`, { method });
      if (res.ok) return await res.json();
    } catch {}
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?${encoded}`, { method });
      if (res.ok) return await res.json();
    } catch {}
  }

  const version = await getCdpVersion(port);
  if (version?.webSocketDebuggerUrl) {
    const browserClient = await CdpClient.connect(version.webSocketDebuggerUrl);
    try {
      const created = await browserClient.send("Target.createTarget", { url });
      const targets = await getCdpTargets(port);
      const found = targets.find((t) => t.id === created.targetId);
      if (found) return found;
    } finally {
      browserClient.close();
    }
  }

  throw new Error(`Không thể mở tab mới qua CDP trên cổng ${port}.`);
}

export async function activateCdpTab(port = 9222, targetId) {
  try {
    await fetch(`http://127.0.0.1:${port}/json/activate/${targetId}`, { method: "GET" });
  } catch {}
}

export async function ensureBrowserWithCdp(options) {
  const {
    browserType = "auto",
    browserExecutable = "",
    profileMode = "dedicated",
    userDataDir = "",
    profileDirectory = "Default",
    cdpPort = 9222,
    flowUrl = "https://flow.google.com/",
    dedicatedProfileDir,
    onProgress,
  } = options;

  const existing = await getCdpVersion(cdpPort);
  if (existing) {
    return { launched: false, port: cdpPort, version: existing };
  }

  if (profileMode === "cdp-only") {
    throw new Error(
      `Không tìm thấy trình duyệt đang mở cổng CDP ${cdpPort}. Hãy mở Chrome/Edge với cờ --remote-debugging-port=${cdpPort} hoặc đổi sang chế độ dedicated/existing.`,
    );
  }

  const exe = findBrowserExecutable(browserType, browserExecutable);
  if (!exe) {
    throw new Error(
      "Không tìm thấy Chrome hoặc Edge trên máy. Hãy chỉ định đường dẫn trình duyệt trong Cài đặt plugin.",
    );
  }

  let resolvedUserDataDir = dedicatedProfileDir;
  let resolvedProfileDir = "Default";

  if (profileMode === "existing") {
    if (userDataDir && fileExists(userDataDir)) {
      resolvedUserDataDir = userDataDir;
    } else {
      const defaultDirs = getDefaultUserDataDirs();
      const matched =
        defaultDirs.find((d) => d.browser === exe.kind) || defaultDirs[0];
      if (!matched) {
        throw new Error(
          "Không tìm thấy thư mục User Data có sẵn. Hãy điền đường dẫn User Data hoặc chọn chế độ dedicated.",
        );
      }
      resolvedUserDataDir = matched.userDataDir;
    }
    resolvedProfileDir = profileDirectory || "Default";
  }

  fs.mkdirSync(resolvedUserDataDir, { recursive: true });

  const args = [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${resolvedUserDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
  ];
  if (profileMode === "existing" && resolvedProfileDir) {
    args.push(`--profile-directory=${resolvedProfileDir}`);
  }
  args.push(flowUrl);

  onProgress?.(`Đang mở ${exe.kind} với profile (${profileMode}) trên cổng CDP ${cdpPort}…`);

  let exitedEarly = false;
  const child = spawn(exe.path, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.on("exit", () => {
    exitedEarly = true;
  });
  child.unref();

  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const version = await getCdpVersion(cdpPort, 1000);
    if (version) {
      return {
        launched: true,
        port: cdpPort,
        version,
        browser: exe.kind,
        userDataDir: resolvedUserDataDir,
        profileDirectory: resolvedProfileDir,
      };
    }
    if (exitedEarly) break;
    await sleep(350);
  }

  if (profileMode === "existing") {
    throw new Error(
      `Chrome/Edge không mở được cổng CDP ${cdpPort} trên profile đang dùng vì trình duyệt này đang mở sẵn mà không có cờ --remote-debugging-port. Hãy: (1) Đóng toàn bộ cửa sổ Chrome/Edge đó rồi bấm Mở Browser Profile lại, HOẶC (2) Đổi sang chế độ "dedicated" để plugin mở một cửa sổ profile riêng không xung đột (chỉ cần đăng nhập Google 1 lần).`,
    );
  }

  throw new Error(
    `Đã khởi chạy ${exe.path} nhưng chưa thấy cổng CDP ${cdpPort} phản hồi. Hãy kiểm tra lại xem trình duyệt đã mở chưa hoặc thử cổng CDP khác.`,
  );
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
          entry.reject(new Error(`CDP ${entry.method} error: ${msg.error.message || JSON.stringify(msg.error)}`));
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
      {
        expression,
        awaitPromise,
        returnByValue: true,
      },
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
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
    });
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
