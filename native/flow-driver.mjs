import fs from "node:fs";
import path from "node:path";
import {
  CdpClient,
  activateCdpTab,
  getCdpTargets,
  getCdpVersion,
  openCdpTab,
  sleep,
} from "./cdp.mjs";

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

export function sanitizeRelativeOutputFolder(folder) {
  const raw = String(folder || "assets/flow").replace(/\\/g, "/").trim();
  const parts = raw.split("/").filter((p) => p && p !== "." && p !== "..");
  return parts.length ? parts.join("/") : "assets/flow";
}

function resolveProjectFilePath(projectFolder, targetPath) {
  const trimmed = String(targetPath || "").trim();
  if (!trimmed) return null;
  const projectRoot = fs.realpathSync(projectFolder);
  const candidate = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(projectRoot, trimmed);
  let resolved;
  try {
    resolved = fs.realpathSync(candidate);
  } catch {
    throw new Error(`Không tìm thấy file tham chiếu trong project: ${trimmed}`);
  }
  if (resolved !== projectRoot && !resolved.startsWith(`${projectRoot}${path.sep}`)) {
    throw new Error(`File tham chiếu phải nằm trong thư mục project: ${trimmed}`);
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

export function isFlowTab(target) {
  return (
    target?.type === "page" &&
    Boolean(target.webSocketDebuggerUrl) &&
    /flow\.google\.com|labs\.google/i.test(target.url || "")
  );
}

/** Read-only CDP connection to an existing Flow tab: no tab creation, activation, or focus stealing. */
export async function connectFlowTab(target) {
  if (!target?.webSocketDebuggerUrl) {
    throw new Error("Không tìm thấy WebSocket debugger cho tab Google Flow.");
  }
  const cdp = await CdpClient.connect(target.webSocketDebuggerUrl);
  await cdp.send("Runtime.enable");
  return cdp;
}

export async function findOrOpenFlowTab(
  port,
  flowUrl = "https://flow.google.com/",
  { fetchFn = globalThis.fetch, signal } = {},
) {
  const targets = await getCdpTargets(port, { fetchFn });
  let target = targets.find(isFlowTab) || null;

  let openedNew = false;
  if (!target) {
    target = await openCdpTab(port, flowUrl, { fetchFn });
    openedNew = true;
  }

  if (!target?.webSocketDebuggerUrl) {
    throw new Error("Không tìm thấy WebSocket debugger cho tab Google Flow.");
  }

  await activateCdpTab(port, target.id, { fetchFn });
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
      await sleep(300, signal);
    }
    await sleep(1200, signal);
  }

  return { cdp, target, openedNew };
}

const DOM_HELPERS = `
  const collectRoots = (root = document) => {
    const roots = [];
    const visit = (node) => {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      roots.push(node);
      for (const el of node.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return roots;
  };
  const queryRoots = (roots, selector) => {
    const out = [];
    for (const r of roots) {
      for (const el of r.querySelectorAll(selector)) out.push(el);
    }
    return out;
  };
  const isVisible = (el) => {
    if (!el) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
`;

const INSPECT_SCRIPT = `(() => {
  ${DOM_HELPERS}
  const roots = collectRoots(document);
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

  const textboxes = queryRoots(roots, 'textarea, [contenteditable="true"], [role="textbox"]')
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

  const buttons = queryRoots(roots, 'button, [role="button"], a[role="button"]')
    .filter(isVisible)
    .map((el) => ({
      label: labelOf(el).slice(0, 100),
      ariaLabel: (el.getAttribute('aria-label') || '').slice(0, 100),
      disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      type: el.getAttribute('type') || '',
      rect: rectInfo(el),
    }));

  const loginLink = queryRoots(roots, 'a[href*="accounts.google.com"], a')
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
      return /(generate|create|send|arrow_upward|arrow_forward|spark|submit|tạo|gửi)/i.test(combined);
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

  const images = queryRoots(roots, 'img')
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

  const videos = queryRoots(roots, 'video')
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

  const alerts = queryRoots(roots, '[role="alert"], [aria-live="assertive"], .error, [data-error]')
    .filter(isVisible)
    .map((el) => labelOf(el).slice(0, 300))
    .filter(Boolean);

  const fileInputsCount = queryRoots(roots, 'input[type="file"]').length;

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

async function clickButtonByPattern(
  cdp,
  regexSource,
  { flags = "i", minX = 320, preferInMenu = false, signal } = {},
) {
  const found = await cdp.evaluate(`(() => {
    ${DOM_HELPERS}
    const roots = collectRoots(document);
    const re = new RegExp(${JSON.stringify(regexSource)}, ${JSON.stringify(flags)});
    const menuRoots = ${preferInMenu ? 'queryRoots(roots, \'[role="menu"], [role="listbox"], [role="dialog"], [data-radix-popper-content-wrapper]\').filter(isVisible)' : "[]"};
    const searchRoots = menuRoots.length > 0 ? menuRoots.flatMap((r) => collectRoots(r)) : roots;
    const pool = queryRoots(searchRoots, 'button, [role="button"], [role="menuitem"], [role="option"], [role="tab"]');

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
  await sleep(350, signal);
  return found;
}

async function ensureInProjectWorkspace(cdp, onProgress, signal) {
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
      await sleep(600, signal);
      state = await inspectFlowPage(cdp);
      if (state.inWorkspace) return state;
    }
  }

  throw new Error(
    `Chưa thấy ô nhập prompt trên Google Flow (${state.url}). Hãy mở một project trong cửa sổ trình duyệt rồi thử lại.`,
  );
}

async function configureFlowModeAndRatio(
  cdp,
  { mode, referenceRole, aspectRatio, outputs, onProgress, signal },
) {
  const settingsTrigger = await clickButtonByPattern(cdp, "settings trigger", { minX: 320, signal });
  if (settingsTrigger) {
    await sleep(300, signal);
    if (mode === "video") {
      onProgress?.("Đang chọn chế độ Video trên Google Flow…");
      await clickButtonByPattern(
        cdp,
        referenceRole === "start_frame"
          ? "frames|video\\s*frames|video"
          : referenceRole === "ingredient"
            ? "ingredients|video\\s*ingredients|video"
            : "^video$|create video",
        { minX: 320, preferInMenu: true, signal },
      );
    } else if (mode === "image") {
      await clickButtonByPattern(cdp, "^image$|create image", { minX: 320, preferInMenu: true, signal });
    }

    if (aspectRatio) {
      const escapedRatio = aspectRatio.replace(":", "\\:");
      await clickButtonByPattern(cdp, `^${escapedRatio}$|\\b${escapedRatio}\\b`, {
        minX: 320,
        preferInMenu: true,
        signal,
      });
    }

    if (outputs && Number(outputs) >= 1 && Number(outputs) <= 4) {
      await clickButtonByPattern(cdp, `^x?${Number(outputs)}$`, {
        minX: 320,
        preferInMenu: true,
        signal,
      });
    }

    await cdp.pressKey("Escape", { code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(250, signal);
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
      { minX: 320, signal },
    );
  }
}

async function uploadReferenceImage(cdp, filePath, referenceRole, onProgress, signal) {
  onProgress?.(`Đang đính kèm ảnh tham chiếu (${path.basename(filePath)})…`);

  // Strategy 1: direct <input type="file">
  const doc = await cdp.send("DOM.getDocument", { depth: -1 });
  const query = await cdp.send("DOM.querySelector", {
    nodeId: doc.root.nodeId,
    selector: 'input[type="file"]',
  });

  if (query?.nodeId) {
    await cdp.send("DOM.setFileInputFiles", { nodeId: query.nodeId, files: [filePath] });
    await sleep(1200, signal);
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
    const clicked = await clickButtonByPattern(cdp, pattern, { minX: 320, signal });
    if (!clicked) {
      throw new Error("Không tìm thấy nút tải ảnh tham chiếu trên thanh prompt Google Flow.");
    }

    let chooser;
    try {
      chooser = await chooserPromise;
    } catch {
      await sleep(300, signal);
      const secondClick = await clickButtonByPattern(cdp, "upload|from device|tải lên", {
        minX: 320,
        preferInMenu: true,
        signal,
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
      await cdp.send("Page.handleFileChooser", { action: "accept", files: [filePath] });
    }
    await sleep(1500, signal);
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
      if (!res) res = await fetch(src, { credentials: 'include' });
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
  return { mime: match[1], buffer: Buffer.from(match[2], "base64") };
}

async function maybeExtractVideoFrames({
  host,
  projectFolder,
  relVideoPath,
  safeSubdir,
  baseName,
  onProgress,
}) {
  const created = { extraFiles: [] };
  const ffmpegBin = await host.which("ffmpeg").catch(() => null);
  if (!ffmpegBin) return created;

  onProgress?.("Đang dùng ffmpeg trích xuất GIF preview và chuỗi PNG frames…");
  const relGifPath = `${safeSubdir}/${baseName}.gif`;
  try {
    const gifRes = await host.run(
      "ffmpeg",
      ["-y", "-i", relVideoPath, "-vf", "fps=12,scale=512:-1:flags=lanczos", "-loop", "0", relGifPath],
      { timeoutMs: 60000 },
    );
    const absGifPath = path.resolve(projectFolder, relGifPath);
    if (gifRes.exitCode === 0 && fs.existsSync(absGifPath)) {
      created.gifPath = relGifPath;
      created.extraFiles.push(absGifPath);
    }
  } catch {}

  const relFramesDir = `${safeSubdir}/${baseName}-frames`;
  const absFramesDir = path.resolve(projectFolder, relFramesDir);
  try {
    fs.mkdirSync(absFramesDir, { recursive: true });
    const framesRes = await host.run(
      "ffmpeg",
      ["-y", "-i", relVideoPath, "-vf", "fps=12", `${relFramesDir}/frame_%03d.png`],
      { timeoutMs: 60000 },
    );
    const frameFiles =
      framesRes.exitCode === 0 && fs.existsSync(absFramesDir)
        ? fs
            .readdirSync(absFramesDir)
            .filter((f) => f.endsWith(".png"))
            .sort()
        : [];
    if (frameFiles.length > 0) {
      created.framesDir = relFramesDir;
      created.frameCount = frameFiles.length;
      created.extraFiles.push(...frameFiles.map((f) => path.join(absFramesDir, f)));
    } else {
      fs.rmSync(absFramesDir, { recursive: true, force: true });
    }
  } catch {
    try {
      if (fs.existsSync(absFramesDir) && fs.readdirSync(absFramesDir).length === 0) {
        fs.rmSync(absFramesDir, { recursive: true, force: true });
      }
    } catch {}
  }

  return created;
}

async function saveMediaItems({
  host,
  cdp,
  items,
  projectFolder,
  outputFolder,
  fileNamePrefix,
  extractFrames,
  signal,
  onProgress,
}) {
  const safeSubdir = sanitizeRelativeOutputFolder(outputFolder);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = [];
  const extraFiles = [];

  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) throw new Error("Đã huỷ quá trình.");
    const item = items[i];
    onProgress?.(`Đang tải về kết quả ${i + 1}/${items.length}…`);
    const { mime, buffer } = await downloadBrowserMedia(cdp, item);
    const ext = extensionFromMime(mime, item.kind === "video" ? "mp4" : "png");
    const baseName = `${slugify(fileNamePrefix, item.kind)}-${stamp}-${i + 1}`;
    const relPath = `${safeSubdir}/${baseName}.${ext}`;

    // host.write auto-tracks written primary media in the job's output files
    await host.write(relPath, buffer);

    const entry = {
      kind: item.kind,
      path: relPath,
      mime,
      bytes: buffer.length,
      width: item.width || 0,
      height: item.height || 0,
    };

    if (item.kind === "video" && extractFrames) {
      const extra = await maybeExtractVideoFrames({
        host,
        projectFolder,
        relVideoPath: relPath,
        safeSubdir,
        baseName,
        onProgress,
      });
      if (extra.gifPath) entry.gifPath = extra.gifPath;
      if (extra.framesDir) {
        entry.framesDir = extra.framesDir;
        entry.frameCount = extra.frameCount;
      }
      if (extra.extraFiles.length) extraFiles.push(...extra.extraFiles);
    }

    saved.push(entry);
  }

  return { saved, extraFiles };
}

export async function generateFlowAsset({
  host,
  projectFolder,
  browserOptions,
  input,
  ensureBrowserLaunched,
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
    Math.min(
      600,
      Number(input.timeoutSeconds ?? browserOptions.timeoutSeconds ?? (mode === "video" ? 300 : 180)),
    ),
  );
  const autoLaunch = input.autoLaunch !== false;

  const existingCdp = await getCdpVersion(browserOptions.cdpPort, { fetchFn: host.fetch });
  if (!existingCdp) {
    if (!autoLaunch || browserOptions.profileMode === "cdp-only") {
      throw new Error(
        `Chưa kết nối được cổng CDP ${browserOptions.cdpPort}. Hãy chạy "omg google-flow-assets launch" (hoặc mở Chrome/Edge với --remote-debugging-port=${browserOptions.cdpPort}) trước.`,
      );
    }
    await ensureBrowserLaunched();
  }

  onProgress?.("Đang kết nối tới tab Google Flow…");
  const { cdp } = await findOrOpenFlowTab(browserOptions.cdpPort, browserOptions.flowUrl, {
    fetchFn: host.fetch,
    signal,
  });

  try {
    let state = await ensureInProjectWorkspace(cdp, onProgress, signal);

    if (input.referenceImagePath) {
      const refAbs = resolveProjectFilePath(projectFolder, input.referenceImagePath);
      if (refAbs) {
        await uploadReferenceImage(cdp, refAbs, input.referenceRole || "ingredient", onProgress, signal);
      }
    }

    await configureFlowModeAndRatio(cdp, {
      mode,
      referenceRole: input.referenceRole || "ingredient",
      aspectRatio: input.aspectRatio,
      outputs: input.outputs,
      onProgress,
      signal,
    });

    state = await inspectFlowPage(cdp);
    if (!state.promptBox) {
      throw new Error("Không tìm thấy ô nhập prompt trên Google Flow sau khi thiết lập chế độ.");
    }

    const beforeSrcs = new Set(state.media.map((m) => m.src));
    const finalPrompt = buildAssetPrompt(input.prompt, assetType);

    onProgress?.("Đang nhập prompt vào Google Flow…");
    await cdp.clickPoint(state.promptBox.rect.x, state.promptBox.rect.y);
    await sleep(150, signal);

    const mod = process.platform === "darwin" ? 4 : 2;
    await cdp.pressKey("a", { code: "KeyA", windowsVirtualKeyCode: 65, modifiers: mod });
    await sleep(60, signal);
    await cdp.pressKey("Backspace", { code: "Backspace", windowsVirtualKeyCode: 8 });
    await sleep(80, signal);
    await cdp.insertText(finalPrompt);
    await sleep(300, signal);

    await cdp.evaluate(`(() => {
      const el = document.activeElement;
      if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250, signal);

    const afterInputState = await inspectFlowPage(cdp);
    if (!afterInputState.generateButton || afterInputState.generateButton.disabled) {
      onProgress?.("Đang gửi prompt bằng phím Enter…");
      await cdp.pressKey("Enter", { code: "Enter", windowsVirtualKeyCode: 13 });
    } else {
      onProgress?.("Đang bấm nút Generate trên Google Flow…");
      await cdp.clickPoint(
        afterInputState.generateButton.rect.x,
        afterInputState.generateButton.rect.y,
      );
    }

    onProgress?.(
      `Đang chờ Google Flow tạo ${mode === "video" ? "animation/video" : "hình ảnh"} (tối đa ${timeoutSec}s)…`,
    );

    const deadline = Date.now() + timeoutSec * 1000;
    let firstNewDetectedAt = 0;
    let newMedia = [];

    while (Date.now() < deadline) {
      await sleep(2000, signal);

      const poll = await inspectFlowPage(cdp);
      if (poll.alerts.length > 0) {
        const fatal = poll.alerts.find((a) =>
          /limit|quota|policy|blocked|failed|unable|error|violat/i.test(a),
        );
        if (fatal) throw new Error(`Google Flow báo lỗi: ${fatal}`);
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
        const allHiRes =
          mode === "video" || candidates.every((c) => c.width >= 512 || c.height >= 512);
        if (
          (candidates.length >= expectedCount && allHiRes) ||
          Date.now() - firstNewDetectedAt >= 4500
        ) {
          break;
        }
      }
    }

    if (newMedia.length === 0) {
      throw new Error(
        `Hết thời gian chờ (${timeoutSec}s) mà chưa thấy kết quả mới trên Google Flow. Bạn có thể kiểm tra cửa sổ trình duyệt và chạy "omg google-flow-assets capture-latest" sau khi ảnh/video hiện ra.`,
      );
    }

    const { saved, extraFiles } = await saveMediaItems({
      host,
      cdp,
      items: newMedia,
      projectFolder,
      outputFolder: input.outputFolder || browserOptions.outputFolder || "assets/flow",
      fileNamePrefix: input.fileNamePrefix || `${assetType}-${slugify(input.prompt)}`,
      extractFrames: Boolean(input.extractFrames),
      signal,
      onProgress,
    });

    return { ok: true, assetType, mode, finalPrompt, saved, extraFiles };
  } finally {
    cdp.close();
  }
}

export async function captureLatestFlowMedia({
  host,
  projectFolder,
  browserOptions,
  input = {},
  signal,
  onProgress,
}) {
  const { cdp } = await findOrOpenFlowTab(browserOptions.cdpPort, browserOptions.flowUrl, {
    fetchFn: host.fetch,
    signal,
  });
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

    const { saved, extraFiles } = await saveMediaItems({
      host,
      cdp,
      items: filtered,
      projectFolder,
      outputFolder: input.outputFolder || browserOptions.outputFolder || "assets/flow",
      fileNamePrefix: input.fileNamePrefix || "flow-capture",
      extractFrames: Boolean(input.extractFrames),
      signal,
      onProgress,
    });

    return { ok: true, saved, extraFiles };
  } finally {
    cdp.close();
  }
}
