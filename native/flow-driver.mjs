import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  CdpClient,
  activateCdpTab,
  ensureBrowserWithCdp,
  getCdpTargets,
  openCdpTab,
} from "./cdp.mjs";

const execFileAsync = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ASSET_PROMPT_TEMPLATES = {
  sprite: (p) =>
    `2D game character sprite, ${p}, centered full body, crisp readable silhouette, clean isolated pure flat solid white background, no text, no watermark, game-ready art`,
  item: (p) =>
    `2D game item icon, ${p}, centered single object, sharp readable silhouette, clean isolated pure flat solid white background, no text, no watermark`,
  environment: (p) =>
    `Game environment background art, ${p}, rich atmospheric depth, cohesive lighting, no UI overlays, no text, no watermark`,
  tileset: (p) =>
    `2D modular game tileset sprite sheet, ${p}, uniform orthogonal grid layout, seamless tileable blocks, consistent perspective and lighting, no text`,
  ui: (p) =>
    `Game UI element, ${p}, clean crisp graphic design, centered on pure flat solid background, no gibberish text, no watermark`,
  spritesheet: (p) =>
    `2D game animation sprite sheet, ${p}, uniform horizontal grid of sequential animation frames, consistent character proportions, colors and scale across every frame, isolated on pure flat solid white background, no labels, no text`,
  animation: (p) =>
    `${p}, smooth loopable game motion, consistent silhouette and proportions, clean uncluttered background`,
  custom: (p) => p,
};

export function buildAssetPrompt(rawPrompt, assetType = "sprite") {
  const trimmed = String(rawPrompt || "").trim();
  const builder = ASSET_PROMPT_TEMPLATES[assetType] || ASSET_PROMPT_TEMPLATES.custom;
  return builder(trimmed);
}

function slugify(text, fallback = "asset") {
  const cleaned = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || fallback;
}

function sanitizeRelativeOutputFolder(folder) {
  const raw = String(folder || "assets/flow").replace(/\\/g, "/").trim();
  const parts = raw
    .split("/")
    .filter((p) => p && p !== "." && p !== "..");
  return parts.length ? parts.join("/") : "assets/flow";
}

function resolveProjectFilePath(projectFolder, targetPath) {
  const trimmed = String(targetPath || "").trim();
  if (!trimmed) return null;
  const resolved = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(projectFolder, trimmed);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Không tìm thấy file tham chiếu: ${trimmed}`);
  }
  return resolved;
}

function extensionFromMime(mime = "", fallback = "png") {
  const lower = String(mime).toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("gif")) return "gif";
  if (lower.includes("mp4")) return "mp4";
  if (lower.includes("webm")) return "webm";
  return fallback;
}

export async function findOrOpenFlowTab(port, flowUrl = "https://flow.google.com/") {
  const targets = await getCdpTargets(port);
  const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);

  let target =
    pages.find((t) => /flow\.google\.com|labs\.google/i.test(t.url || "")) ||
    null;

  let openedNew = false;
  if (!target) {
    target = await openCdpTab(port, flowUrl);
    openedNew = true;
  }

  if (!target?.webSocketDebuggerUrl) {
    throw new Error("Không tìm thấy WebSocket debugger cho tab Google Flow.");
  }

  await activateCdpTab(port, target.id);
  const cdp = await CdpClient.connect(target.webSocketDebuggerUrl);
  await cdp.enableDomains();
  try {
    await cdp.send("Page.bringToFront");
  } catch {}

  if (openedNew) {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      try {
        const ready = await cdp.evaluate("document.readyState");
        if (ready === "complete" || ready === "interactive") break;
      } catch {}
      await sleep(300);
    }
    await sleep(1200);
  }

  return { cdp, target, openedNew };
}

const INSPECT_SCRIPT = `(() => {
  const queryAllDeep = (selector, root = document) => {
    const out = [];
    const visit = (node) => {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      for (const el of node.querySelectorAll(selector)) out.push(el);
      for (const el of node.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return out;
  };
  const isVisible = (el) => {
    if (!el) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
  const rectInfo = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), left: Math.round(r.left) };
  };
  const labelOf = (el) => {
    const parts = [
      el.getAttribute('aria-label'),
      el.getAttribute('title'),
      el.getAttribute('data-tooltip'),
      el.innerText,
      el.textContent,
    ].filter(Boolean).map((s) => String(s).replace(/\\s+/g, ' ').trim());
    return parts[0] || '';
  };

  const url = location.href;
  const title = document.title;
  const host = location.hostname;
  const bodyText = (document.body?.innerText || '').slice(0, 2000);

  const textboxes = queryAllDeep('textarea, [contenteditable="true"], [role="textbox"]')
    .filter(isVisible)
    .map((el) => {
      const r = rectInfo(el);
      const val = el.tagName === 'TEXTAREA' ? (el.value || '') : (el.innerText || el.textContent || '');
      return {
        tag: el.tagName.toLowerCase(),
        placeholder: el.getAttribute('placeholder') || el.getAttribute('aria-placeholder') || el.getAttribute('data-placeholder') || '',
        ariaLabel: el.getAttribute('aria-label') || '',
        text: val.trim(),
        rect: r,
        score: r.width * r.height + (el.tagName === 'TEXTAREA' ? 5000 : 0) + (r.top > window.innerHeight * 0.35 ? 2000 : 0),
      };
    })
    .sort((a, b) => b.score - a.score);

  const buttons = queryAllDeep('button, [role="button"], a[role="button"]')
    .filter(isVisible)
    .map((el) => ({
      label: labelOf(el).slice(0, 100),
      ariaLabel: (el.getAttribute('aria-label') || '').slice(0, 100),
      disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      type: el.getAttribute('type') || '',
      rect: rectInfo(el),
    }));

  const loginLink = queryAllDeep('a[href*="accounts.google.com"], a')
    .filter(isVisible)
    .find((a) => /accounts\\.google\\.com/i.test(a.getAttribute('href') || '') || /^(sign in|log in|đăng nhập)$/i.test(labelOf(a)));
  const signInBtn = buttons.find((b) => /^(sign in|log in|đăng nhập|get started|bắt đầu)$/i.test(b.label));
  const needsLogin = host.includes('accounts.google.com') || ((Boolean(signInBtn) || Boolean(loginLink)) && textboxes.length === 0);

  const promptBox = textboxes[0] || null;

  let promptBarButtons = [];
  let generateButton = null;
  if (promptBox) {
    promptBarButtons = buttons
      .filter((b) => Math.abs(b.rect.y - promptBox.rect.y) < 90 && b.rect.left >= promptBox.rect.left - 140)
      .sort((a, b) => a.rect.x - b.rect.x);

    const candidates = promptBarButtons.filter((b) => {
      const combined = (b.label + ' ' + b.ariaLabel).toLowerCase();
      if (/settings|agent|ingredient|add media|upload/i.test(combined)) return false;
      if (/^(generate|create|send|submit|tạo|gửi)$/i.test(b.label.trim())) return true;
      if (/(generate|create|send|arrow_upward|arrow_forward|spark|submit|tạo|gửi)/i.test(combined)) return true;
      return false;
    });
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.rect.x - a.rect.x);
      generateButton = candidates[0];
    } else {
      const rightSide = promptBarButtons
        .filter((b) => b.rect.x > promptBox.rect.left + promptBox.rect.width * 0.5 && !/settings|agent/i.test(b.label + ' ' + b.ariaLabel))
        .sort((a, b) => b.rect.x - a.rect.x);
      generateButton = rightSide[0] || null;
    }
  }

  const newProjectButton = buttons.find((b) =>
    /new project|create project|dự án mới|tạo dự án|\\+\\s*new/i.test(b.label + ' ' + b.ariaLabel)
  ) || null;

  const images = queryAllDeep('img')
    .filter((img) => {
      const src = img.currentSrc || img.src || '';
      if (!src) return false;
      if (img.naturalWidth > 0 && img.naturalWidth < 128) return false;
      if (img.naturalHeight > 0 && img.naturalHeight < 128) return false;
      const r = img.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) return false;
      if (/googleusercontent|ggpht|storage\\.googleapis|blob:|data:image/i.test(src)) return true;
      return img.naturalWidth >= 256;
    })
    .map((img) => ({
      kind: 'image',
      src: img.currentSrc || img.src,
      width: img.naturalWidth,
      height: img.naturalHeight,
      alt: img.alt || '',
      rect: rectInfo(img),
    }));

  const videos = queryAllDeep('video')
    .map((v) => {
      const sourceEl = v.querySelector('source');
      const src = v.currentSrc || v.src || sourceEl?.src || '';
      return {
        kind: 'video',
        src,
        readyState: v.readyState,
        width: v.videoWidth || Math.round(v.getBoundingClientRect().width),
        height: v.videoHeight || Math.round(v.getBoundingClientRect().height),
        rect: rectInfo(v),
      };
    })
    .filter((v) => Boolean(v.src));

  const alerts = queryAllDeep('[role="alert"], [aria-live="assertive"], .error, [data-error]')
    .filter(isVisible)
    .map((el) => labelOf(el).slice(0, 300))
    .filter(Boolean);

  const fileInputsCount = queryAllDeep('input[type="file"]').length;

  return {
    url,
    title,
    readyState: document.readyState,
    needsLogin,
    inWorkspace: Boolean(promptBox),
    promptBox,
    promptBarButtons,
    generateButton,
    newProjectButton,
    fileInputsCount,
    modeButtons: buttons
      .filter((b) => /(image|video|frame|ingredient|nano|veo|1:1|16:9|9:16|4:3|3:4|upload|add|agent|setting|hình ảnh|tải lên)/i.test(b.label + ' ' + b.ariaLabel))
      .slice(0, 25),
    buttonsCount: buttons.length,
    media: [...images, ...videos],
    alerts,
    bodySnippet: bodyText.slice(0, 400),
  };
})()`;

export async function inspectFlowPage(cdp) {
  return await cdp.evaluate(INSPECT_SCRIPT);
}

async function clickButtonByPattern(cdp, regexSource, { flags = "i", minX = 320, preferInMenu = false } = {}) {
  const found = await cdp.evaluate(`(() => {
    const queryAllDeep = (selector, root = document) => {
      const out = [];
      const visit = (node) => {
        if (!node || typeof node.querySelectorAll !== 'function') return;
        for (const el of node.querySelectorAll(selector)) out.push(el);
        for (const el of node.querySelectorAll('*')) {
          if (el.shadowRoot) visit(el.shadowRoot);
        }
      };
      visit(root);
      return out;
    };
    const re = new RegExp(${JSON.stringify(regexSource)}, ${JSON.stringify(flags)});
    const isVisible = (el) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    };
    const menuRoots = ${preferInMenu ? "queryAllDeep('[role=\"menu\"], [role=\"listbox\"], [role=\"dialog\"], [data-radix-popper-content-wrapper]').filter(isVisible)" : "[]"};
    const pool = menuRoots.length > 0
      ? menuRoots.flatMap((root) => queryAllDeep('button, [role=\"button\"], [role=\"menuitem\"], [role=\"option\"], [role=\"tab\"]', root))
      : queryAllDeep('button, [role=\"button\"], [role=\"menuitem\"], [role=\"option\"], [role=\"tab\"]');

    const candidates = pool
      .filter(isVisible)
      .map((el) => {
        const text = (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        const r = el.getBoundingClientRect();
        return { text, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true') };
      })
      .filter((item) => item.x >= ${Number(minX)} && !item.disabled && re.test(item.text));
    return candidates[0] || null;
  })()`);

  if (!found) return null;
  await cdp.clickPoint(found.x, found.y);
  await sleep(350);
  return found;
}

async function ensureInProjectWorkspace(cdp, onProgress) {
  let state = await inspectFlowPage(cdp);
  if (state.needsLogin) {
    throw new Error(
      "Trình duyệt chưa đăng nhập Google Flow. Hãy đăng nhập tài khoản Google trong cửa sổ trình duyệt đang mở rồi thử lại.",
    );
  }
  if (state.inWorkspace) return state;

  if (state.newProjectButton) {
    onProgress?.("Đang tạo / mở project mới trên Google Flow…");
    await cdp.clickPoint(state.newProjectButton.rect.x, state.newProjectButton.rect.y);
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      await sleep(600);
      state = await inspectFlowPage(cdp);
      if (state.inWorkspace) return state;
    }
  }

  throw new Error(
    `Chưa thấy ô nhập prompt trên Google Flow (${state.url}). Hãy mở một project trong cửa sổ trình duyệt rồi thử lại.`,
  );
}

async function configureFlowModeAndRatio(cdp, { mode, referenceRole, aspectRatio, outputs, onProgress }) {
  const settingsTrigger = await clickButtonByPattern(cdp, "settings trigger", { minX: 320 });
  if (settingsTrigger) {
    await sleep(300);
    if (mode === "video") {
      onProgress?.("Đang chọn chế độ Video trên Google Flow…");
      await clickButtonByPattern(
        cdp,
        referenceRole === "start_frame"
          ? "frames|video\\s*frames|video"
          : referenceRole === "ingredient"
            ? "ingredients|video\\s*ingredients|video"
            : "^video$|create video",
        { minX: 320, preferInMenu: true },
      );
    } else if (mode === "image") {
      await clickButtonByPattern(cdp, "^image$|create image", { minX: 320, preferInMenu: true });
    }

    if (aspectRatio) {
      const escapedRatio = aspectRatio.replace(":", "\\:");
      await clickButtonByPattern(cdp, `^${escapedRatio}$|\\b${escapedRatio}\\b`, {
        minX: 320,
        preferInMenu: true,
      });
    }

    if (outputs && Number(outputs) >= 1 && Number(outputs) <= 4) {
      await clickButtonByPattern(cdp, `^x?${Number(outputs)}$`, {
        minX: 320,
        preferInMenu: true,
      });
    }

    await cdp.pressKey("Escape", { code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(250);
    return;
  }

  if (mode === "video") {
    onProgress?.("Đang chuyển chế độ Google Flow sang Video / Animation…");
    await clickButtonByPattern(
      cdp,
      referenceRole === "start_frame"
        ? "^(video\\s*frames|frames to video|video)$"
        : referenceRole === "ingredient"
          ? "^(video\\s*ingredients|ingredients to video|video)$"
          : "^(video)$",
      { minX: 320 },
    );
  }
}

async function uploadReferenceImage(cdp, filePath, referenceRole, onProgress) {
  onProgress?.(`Đang đính kèm ảnh tham chiếu (${path.basename(filePath)})…`);

  // Strategy 1: direct <input type="file">
  const doc = await cdp.send("DOM.getDocument", { depth: -1 });
  const query = await cdp.send("DOM.querySelector", {
    nodeId: doc.root.nodeId,
    selector: 'input[type="file"]',
  });

  if (query?.nodeId) {
    await cdp.send("DOM.setFileInputFiles", {
      nodeId: query.nodeId,
      files: [filePath],
    });
    await sleep(1200);
    return true;
  }

  // Strategy 2: Intercept file chooser and click Upload / Add frame button
  await cdp.send("Page.setInterceptFileChooserDialog", { enabled: true });
  try {
    const chooserPromise = cdp.waitForEvent("Page.fileChooserOpened", 6000);
    const pattern =
      referenceRole === "start_frame"
        ? "add start frame|start frame|add ingredients|upload media|upload"
        : "add ingredients|upload media|upload|ingredient";
    const clicked = await clickButtonByPattern(cdp, pattern, { minX: 320 });
    if (!clicked) {
      throw new Error("Không tìm thấy nút tải ảnh tham chiếu trên thanh prompt Google Flow.");
    }

    let chooser;
    try {
      chooser = await chooserPromise;
    } catch {
      // Maybe clicking Add ingredients opened a menu with "Upload" inside it
      await sleep(300);
      const secondClick = await clickButtonByPattern(cdp, "upload|from device|tải lên", {
        minX: 320,
        preferInMenu: true,
      });
      if (!secondClick) {
        throw new Error("Không mở được hộp thoại chọn ảnh trên Google Flow.");
      }
      chooser = await cdp.waitForEvent("Page.fileChooserOpened", 6000);
    }

    if (chooser?.backendNodeId) {
      await cdp.send("DOM.setFileInputFiles", {
        backendNodeId: chooser.backendNodeId,
        files: [filePath],
      });
    } else {
      await cdp.send("Page.handleFileChooser", {
        action: "accept",
        files: [filePath],
      });
    }
    await sleep(1500);
    return true;
  } finally {
    try {
      await cdp.send("Page.setInterceptFileChooserDialog", { enabled: false });
    } catch {}
  }
}

async function downloadBrowserMedia(cdp, mediaItem) {
  const dataUrl = await cdp.evaluate(
    `(async () => {
      const src = ${JSON.stringify(mediaItem.src)};
      if (src.startsWith('data:')) return src;
      const hiRes = /=s\\d+(-rw)?$/.test(src) ? src.replace(/=s\\d+(-rw)?$/, '=s0') : null;
      let res = null;
      if (hiRes) {
        try {
          const r = await fetch(hiRes, { credentials: 'include' });
          if (r.ok) res = r;
        } catch {}
      }
      if (!res) {
        res = await fetch(src, { credentials: 'include' });
      }
      if (!res.ok) throw new Error('HTTP ' + res.status + ' khi tải media từ trình duyệt');
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Không đọc được Blob media'));
        reader.readAsDataURL(blob);
      });
    })()`,
    { awaitPromise: true, timeoutMs: 60000 },
  );

  const match = String(dataUrl || "").match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Dữ liệu media tải về không đúng định dạng base64.");
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], "base64");
  return { mime, buffer };
}

async function maybeExtractVideoFrames(videoPath, outDir, baseName, onProgress) {
  const created = {};
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
  } catch {
    return created;
  }

  onProgress?.("Đang dùng ffmpeg trích xuất GIF preview và chuỗi PNG frames…");
  const gifPath = path.join(outDir, `${baseName}.gif`);
  const framesDir = path.join(outDir, `${baseName}-frames`);
  fs.mkdirSync(framesDir, { recursive: true });

  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", videoPath, "-vf", "fps=12,scale=512:-1:flags=lanczos", "-loop", "0", gifPath],
      { timeout: 60000 },
    );
    created.gifPath = gifPath;
  } catch {}

  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", videoPath, "-vf", "fps=12", path.join(framesDir, "frame_%03d.png")],
      { timeout: 60000 },
    );
    const frameFiles = fs
      .readdirSync(framesDir)
      .filter((f) => f.endsWith(".png"))
      .sort()
      .map((f) => path.join(framesDir, f));
    if (frameFiles.length > 0) {
      created.framesDir = framesDir;
      created.frameCount = frameFiles.length;
    }
  } catch {}

  return created;
}

async function saveMediaItems({
  cdp,
  items,
  projectFolder,
  outputFolder,
  fileNamePrefix,
  extractFrames,
  onProgress,
}) {
  const safeSubdir = sanitizeRelativeOutputFolder(outputFolder);
  const absOutDir = path.resolve(projectFolder, safeSubdir);
  fs.mkdirSync(absOutDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    onProgress?.(`Đang tải về kết quả ${i + 1}/${items.length}…`);
    const { mime, buffer } = await downloadBrowserMedia(cdp, item);
    const ext = extensionFromMime(mime, item.kind === "video" ? "mp4" : "png");
    const baseName = `${slugify(fileNamePrefix, item.kind)}-${stamp}-${i + 1}`;
    const fileName = `${baseName}.${ext}`;
    const absPath = path.join(absOutDir, fileName);
    fs.writeFileSync(absPath, buffer);

    const relPath = path.relative(projectFolder, absPath).replace(/\\/g, "/");
    const entry = {
      kind: item.kind,
      path: relPath,
      mime,
      bytes: buffer.length,
      width: item.width || 0,
      height: item.height || 0,
    };

    if (item.kind === "video" && extractFrames) {
      const extra = await maybeExtractVideoFrames(absPath, absOutDir, baseName, onProgress);
      if (extra.gifPath) {
        entry.gifPath = path.relative(projectFolder, extra.gifPath).replace(/\\/g, "/");
      }
      if (extra.framesDir) {
        entry.framesDir = path.relative(projectFolder, extra.framesDir).replace(/\\/g, "/");
        entry.frameCount = extra.frameCount;
      }
    }

    saved.push(entry);
  }

  return saved;
}

export async function generateFlowAsset({
  projectFolder,
  browserOptions,
  input,
  signal,
  onProgress,
}) {
  const assetType = input.assetType || "sprite";
  const mode =
    input.mode && input.mode !== "auto"
      ? input.mode
      : assetType === "animation"
        ? "video"
        : "image";
  const timeoutSec = Math.max(
    15,
    Math.min(600, Number(input.timeoutSeconds || browserOptions.timeoutSeconds || (mode === "video" ? 300 : 180))),
  );
  const autoLaunch = input.autoLaunch !== false;

  if (autoLaunch) {
    await ensureBrowserWithCdp({ ...browserOptions, onProgress });
  }

  onProgress?.("Đang kết nối tới tab Google Flow…");
  const { cdp } = await findOrOpenFlowTab(browserOptions.cdpPort, browserOptions.flowUrl);

  try {
    let state = await ensureInProjectWorkspace(cdp, onProgress);

    if (input.referenceImagePath) {
      const refAbs = resolveProjectFilePath(projectFolder, input.referenceImagePath);
      if (refAbs) {
        await uploadReferenceImage(cdp, refAbs, input.referenceRole || "ingredient", onProgress);
      }
    }

    await configureFlowModeAndRatio(cdp, {
      mode,
      referenceRole: input.referenceRole || "ingredient",
      aspectRatio: input.aspectRatio,
      outputs: input.outputs,
      onProgress,
    });

    state = await inspectFlowPage(cdp);
    if (!state.promptBox) {
      throw new Error("Không tìm thấy ô nhập prompt trên Google Flow sau khi thiết lập chế độ.");
    }

    const beforeSrcs = new Set(state.media.map((m) => m.src));
    const finalPrompt = buildAssetPrompt(input.prompt, assetType);

    onProgress?.("Đang nhập prompt vào Google Flow…");
    await cdp.clickPoint(state.promptBox.rect.x, state.promptBox.rect.y);
    await sleep(150);

    const mod = process.platform === "darwin" ? 4 : 2;
    await cdp.pressKey("a", { code: "KeyA", windowsVirtualKeyCode: 65, modifiers: mod });
    await sleep(60);
    await cdp.pressKey("Backspace", { code: "Backspace", windowsVirtualKeyCode: 8 });
    await sleep(80);
    await cdp.insertText(finalPrompt);
    await sleep(300);

    // Dispatch input event to ensure reactive frameworks pick up text
    await cdp.evaluate(`(() => {
      const el = document.activeElement;
      if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250);

    const afterInputState = await inspectFlowPage(cdp);
    if (!afterInputState.generateButton || afterInputState.generateButton.disabled) {
      // Fallback: try pressing Enter
      onProgress?.("Đang gửi prompt bằng phím Enter…");
      await cdp.pressKey("Enter", { code: "Enter", windowsVirtualKeyCode: 13 });
    } else {
      onProgress?.("Đang bấm nút Generate trên Google Flow…");
      await cdp.clickPoint(
        afterInputState.generateButton.rect.x,
        afterInputState.generateButton.rect.y,
      );
    }

    onProgress?.(`Đang chờ Google Flow tạo ${mode === "video" ? "animation/video" : "hình ảnh"} (tối đa ${timeoutSec}s)…`);

    const deadline = Date.now() + timeoutSec * 1000;
    let firstNewDetectedAt = 0;
    let newMedia = [];

    while (Date.now() < deadline) {
      if (signal?.aborted) {
        throw new Error("Đã huỷ quá trình tạo asset.");
      }
      await sleep(2000);

      const poll = await inspectFlowPage(cdp);
      if (poll.alerts.length > 0) {
        const fatal = poll.alerts.find((a) =>
          /limit|quota|policy|blocked|failed|unable|error|violat/i.test(a),
        );
        if (fatal) {
          throw new Error(`Google Flow báo lỗi: ${fatal}`);
        }
      }

      const candidates = poll.media.filter((m) => {
        if (beforeSrcs.has(m.src)) return false;
        if (mode === "video") return m.kind === "video" && m.readyState >= 2;
        return m.kind === "image" && m.width >= 256 && m.height >= 256;
      });

      if (candidates.length > 0) {
        if (!firstNewDetectedAt) firstNewDetectedAt = Date.now();
        newMedia = candidates;
        const expectedCount = Number(input.outputs || 1);
        const allHiRes = mode === "video" || candidates.every((c) => c.width >= 512 || c.height >= 512);
        if ((candidates.length >= expectedCount && allHiRes) || Date.now() - firstNewDetectedAt >= 4500) {
          break;
        }
      }
    }

    if (newMedia.length === 0) {
      throw new Error(
        `Hết thời gian chờ (${timeoutSec}s) mà chưa thấy kết quả mới trên Google Flow. Bạn có thể kiểm tra cửa sổ trình duyệt và dùng lệnh "Lấy asset mới nhất từ Flow" sau khi ảnh/video hiện ra.`,
      );
    }

    const saved = await saveMediaItems({
      cdp,
      items: newMedia,
      projectFolder,
      outputFolder: input.outputFolder || browserOptions.outputFolder || "assets/flow",
      fileNamePrefix: input.fileNamePrefix || `${assetType}-${slugify(input.prompt)}`,
      extractFrames: Boolean(input.extractFrames),
      onProgress,
    });

    return {
      ok: true,
      assetType,
      mode,
      finalPrompt,
      saved,
    };
  } finally {
    cdp.close();
  }
}

export async function captureLatestFlowMedia({
  projectFolder,
  browserOptions,
  input = {},
  onProgress,
}) {
  const { cdp } = await findOrOpenFlowTab(browserOptions.cdpPort, browserOptions.flowUrl);
  try {
    const state = await inspectFlowPage(cdp);
    if (state.needsLogin) {
      throw new Error("Trình duyệt chưa đăng nhập Google Flow.");
    }

    const filter = input.mediaType || "all";
    const count = Math.max(1, Math.min(10, Number(input.count || 4)));

    const filtered = state.media
      .filter((m) => filter === "all" || m.kind === filter)
      .slice(0, count);

    if (filtered.length === 0) {
      throw new Error("Chưa tìm thấy ảnh hoặc video đã tạo nào trên tab Google Flow hiện tại.");
    }

    const saved = await saveMediaItems({
      cdp,
      items: filtered,
      projectFolder,
      outputFolder: input.outputFolder || browserOptions.outputFolder || "assets/flow",
      fileNamePrefix: input.fileNamePrefix || "flow-capture",
      extractFrames: Boolean(input.extractFrames),
      onProgress,
    });

    return { ok: true, saved };
  } finally {
    cdp.close();
  }
}
