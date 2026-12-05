import { connect } from "/_ohmygame/plugin-ui.js";

const host = await connect();
const $ = (id) => document.getElementById(id);

const STORAGE_KEY = "flowPanelSettings.v1";
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const MEDIA_EXT_RE = /\.(png|jpe?g|webp|gif|mp4|webm)$/i;

let localProfiles = [];
let logLines = [];

function appendLog(line) {
  const ts = new Date().toTimeString().slice(0, 8);
  logLines = [...logLines.slice(-120), `[${ts}] ${line}`];
  $("debug-log").text = logLines.join("\n");
}

function getBrowserOverrides() {
  const portNum = Number($("cdp-port").value) || 9222;
  return {
    browserType: $("browser-type").value || "auto",
    profileMode: $("profile-mode").value || "dedicated",
    userDataDir: $("user-data-dir").value.trim(),
    profileDirectory: $("profile-directory").value.trim() || "Default",
    cdpPort: portNum,
    flowUrl: $("flow-url").value.trim() || "https://flow.google.com/",
  };
}

function syncProfileVisibility() {
  const mode = $("profile-mode").value;
  $("existing-profile-fields").hidden = mode !== "existing";
}

async function savePanelSettings() {
  const payload = {
    ...getBrowserOverrides(),
    assetType: $("asset-type").value,
    aspectRatio: $("aspect-ratio").value,
    outputs: $("outputs-count").value,
    outputFolder: $("output-folder").value.trim() || "assets/flow",
    refRole: $("ref-role").value,
    extractFrames: $("extract-frames").checked,
  };
  try {
    await host.request("storage.set", { key: STORAGE_KEY, value: payload });
  } catch {}
}

async function loadPanelSettings() {
  try {
    const saved = await host.request("storage.get", { key: STORAGE_KEY });
    if (saved && typeof saved === "object") {
      if (saved.browserType) $("browser-type").value = saved.browserType;
      if (saved.profileMode) $("profile-mode").value = saved.profileMode;
      if (saved.userDataDir) $("user-data-dir").value = saved.userDataDir;
      if (saved.profileDirectory) $("profile-directory").value = saved.profileDirectory;
      if (saved.cdpPort) $("cdp-port").value = String(saved.cdpPort);
      if (saved.flowUrl) $("flow-url").value = saved.flowUrl;
      if (saved.assetType) $("asset-type").value = saved.assetType;
      if (saved.aspectRatio) $("aspect-ratio").value = saved.aspectRatio;
      if (saved.outputs) $("outputs-count").value = String(saved.outputs);
      if (saved.outputFolder) $("output-folder").value = saved.outputFolder;
      if (saved.refRole) $("ref-role").value = saved.refRole;
      if (typeof saved.extractFrames === "boolean") $("extract-frames").checked = saved.extractFrames;
    }
  } catch {}
  syncProfileVisibility();
  updateCommandInputs();
}

function updateCommandInputs() {
  const overrides = getBrowserOverrides();
  const outputFolder = $("output-folder").value.trim() || "assets/flow";

  $("btn-launch").input = { ...overrides };

  $("btn-check").input = {
    cdpPort: overrides.cdpPort,
    flowUrl: overrides.flowUrl,
  };

  $("btn-capture").input = {
    cdpPort: overrides.cdpPort,
    flowUrl: overrides.flowUrl,
    outputFolder,
    count: Number($("outputs-count").value || 4),
    extractFrames: Boolean($("extract-frames").checked),
  };

  $("btn-inspect").input = {
    cdpPort: overrides.cdpPort,
    flowUrl: overrides.flowUrl,
  };

  const genInput = {
    ...overrides,
    prompt: $("prompt-input").value.trim() || "game asset",
    assetType: $("asset-type").value || "sprite",
    aspectRatio: $("aspect-ratio").value || "1:1",
    outputs: Number($("outputs-count").value || 1),
    outputFolder,
    referenceRole: $("ref-role").value || "ingredient",
    extractFrames: Boolean($("extract-frames").checked),
    autoLaunch: true,
  };
  const refPath = $("ref-image-path").value.trim();
  if (refPath) genInput.referenceImagePath = refPath;
  $("btn-generate").input = genInput;
}

function showBanner(tone, heading, message) {
  const banner = $("status-banner");
  if (!message) {
    banner.hidden = true;
    return;
  }
  banner.setAttribute("tone", tone);
  banner.setAttribute("heading", heading || "");
  banner.textContent = message;
  banner.hidden = false;
}

function applyStatusResult(res) {
  if (!res) return;
  if (Array.isArray(res.localProfiles)) {
    populateLocalProfiles(res.localProfiles);
  }

  if (!res.cdpConnected) {
    $("conn-status").setAttribute("tone", "warning");
    $("conn-status").textContent = `Chưa mở trình duyệt trên cổng CDP ${res.cdpPort}`;
    $("flow-state-badge").setAttribute("tone", "neutral");
    $("flow-state-badge").textContent = "Offline";
    showBanner(
      "info",
      "Chưa kết nối trình duyệt",
      'Bấm "Mở Browser" ở góc trên để mở Chrome/Edge với profile Google Flow (chỉ cần đăng nhập Google 1 lần ở lần đầu).',
    );
    return;
  }

  $("conn-status").setAttribute("tone", "good");
  $("conn-status").textContent = `Đã kết nối CDP :${res.cdpPort} (${res.browserVersion || "Browser"})`;

  if (!res.pageState) {
    $("flow-state-badge").setAttribute("tone", "info");
    $("flow-state-badge").textContent = "Chưa mở tab Flow";
    showBanner(
      "info",
      "Chưa thấy tab Google Flow",
      'Bấm "Mở Browser" hoặc "Tạo Asset trên Flow" để tự động mở tab Google Flow.',
    );
    return;
  }

  if (res.pageState.needsLogin) {
    $("flow-state-badge").setAttribute("tone", "warning");
    $("flow-state-badge").textContent = "Cần đăng nhập";
    showBanner(
      "warning",
      "Chưa đăng nhập Google Flow",
      "Hãy đăng nhập tài khoản Google trong cửa sổ trình duyệt đang mở, sau đó bấm Kiểm tra lại.",
    );
    return;
  }

  if (res.pageState.inWorkspace) {
    $("flow-state-badge").setAttribute("tone", "good");
    $("flow-state-badge").textContent = "Sẵn sàng";
    showBanner(null, "", "");
    return;
  }

  $("flow-state-badge").setAttribute("tone", "info");
  $("flow-state-badge").textContent = "Trang chủ Flow";
  showBanner(
    "info",
    "Đang ở màn hình chính Google Flow",
    "Plugin sẽ tự mở project mới khi tạo asset, hoặc bạn có thể chọn sẵn 1 project trong trình duyệt.",
  );
}

function populateLocalProfiles(profiles) {
  localProfiles = profiles || [];
  const select = $("local-profile-pick");
  const currentVal = select.value;
  const options = [new Option("-- Chọn profile có sẵn trên máy --", "")];
  for (let i = 0; i < localProfiles.length; i++) {
    const p = localProfiles[i];
    const label = `${p.browser.toUpperCase()} • ${p.name}${p.email ? ` (${p.email})` : ""} [${p.profileDirectory}]`;
    options.push(new Option(label, String(i)));
  }
  select.replaceChildren(...options);
  if (currentVal) select.value = currentVal;
}

async function checkStatus() {
  updateCommandInputs();
  $("conn-status").setAttribute("tone", "busy");
  $("conn-status").textContent = "Đang kiểm tra kết nối…";
  await $("btn-check").run();
}

async function refreshProjectAssets() {
  try {
    const listed = await host.files.list("", { recursive: true });
    const allFiles = (listed.entries || []).filter((e) => e.kind === "file");

    // Populate reference image picker
    const imgFiles = allFiles.filter((e) => IMAGE_EXT_RE.test(e.path)).slice(0, 120);
    const refPick = $("ref-image-pick");
    const prevRef = refPick.value;
    refPick.replaceChildren(
      new Option("Không dùng ảnh tham chiếu", ""),
      ...imgFiles.map((f) => new Option(f.path, f.path)),
    );
    if (prevRef && imgFiles.some((f) => f.path === prevRef)) {
      refPick.value = prevRef;
    }

    // Filter saved flow assets
    const outDir = ($("output-folder").value.trim() || "assets/flow").replace(/\\/g, "/").replace(/\/+$/, "");
    const flowFiles = allFiles
      .filter((e) => e.path.startsWith(`${outDir}/`) && MEDIA_EXT_RE.test(e.path))
      .sort((a, b) => (b.modified || "").localeCompare(a.modified || ""));

    const grid = $("assets-grid");
    const empty = $("assets-empty");
    if (flowFiles.length === 0) {
      empty.hidden = false;
      grid.hidden = true;
      grid.replaceChildren();
      return;
    }

    empty.hidden = true;
    grid.hidden = false;
    const cards = [];

    for (const file of flowFiles.slice(0, 24)) {
      const card = document.createElement("omg-card");
      card.className = "asset-card";

      const isVideo = /\.(mp4|webm)$/i.test(file.path);
      if (isVideo) {
        const video = document.createElement("video");
        video.className = "asset-video";
        video.controls = true;
        video.loop = true;
        video.muted = true;
        host.files.url(file.path).then((u) => {
          video.src = u;
        }).catch(() => {});
        card.append(video);
      } else {
        const preview = document.createElement("omg-image-preview");
        preview.setAttribute("file", file.path);
        preview.setAttribute("ratio", "1");
        preview.setAttribute("fit", "contain");
        preview.setAttribute("alt", file.path);
        card.append(preview);
      }

      const nameEl = document.createElement("omg-path");
      nameEl.setAttribute("path", file.path);
      card.append(nameEl);

      const actions = document.createElement("omg-stack");
      actions.setAttribute("direction", "row");
      actions.setAttribute("gap", "1");
      actions.setAttribute("wrap", "");

      if (!isVideo) {
        const useRefBtn = document.createElement("omg-button");
        useRefBtn.setAttribute("variant", "ghost");
        useRefBtn.textContent = "Làm ảnh gốc";
        useRefBtn.addEventListener("click", () => {
          $("ref-image-path").value = file.path;
          updateCommandInputs();
          void host.request("ui.toast", {
            message: `Đã chọn ${file.path} làm ảnh tham chiếu / Start Frame.`,
            tone: "success",
          });
        });
        actions.append(useRefBtn);
      }

      const sendChatBtn = document.createElement("omg-button");
      sendChatBtn.setAttribute("variant", "ghost");
      sendChatBtn.textContent = "Đưa vào Chat";
      sendChatBtn.addEventListener("click", async () => {
        try {
          await host.request("composer.fill", {
            text: `Dùng asset mới tạo tại \`${file.path}\` vào game.`,
          });
          await host.request("ui.toast", {
            message: "Đã chèn đường dẫn asset vào ô chat.",
            tone: "success",
          });
        } catch (err) {
          await host.request("ui.toast", {
            message: err?.message || "Không chèn được vào chat.",
            tone: "danger",
          });
        }
      });
      actions.append(sendChatBtn);

      card.append(actions);
      cards.push(card);
    }

    grid.replaceChildren(...cards);
  } catch (err) {
    appendLog(`Lỗi đọc danh sách file project: ${err?.message || err}`);
  }
}

// Event bindings
$("profile-mode").addEventListener("change", () => {
  syncProfileVisibility();
  updateCommandInputs();
  void savePanelSettings();
});

$("local-profile-pick").addEventListener("change", () => {
  const idx = $("local-profile-pick").value;
  if (idx === "") return;
  const p = localProfiles[Number(idx)];
  if (!p) return;
  $("user-data-dir").value = p.userDataDir;
  $("profile-directory").value = p.profileDirectory;
  if (p.browser === "chrome" || p.browser === "edge") {
    $("browser-type").value = p.browser;
  }
  updateCommandInputs();
  void savePanelSettings();
});

for (const id of [
  "user-data-dir",
  "profile-directory",
  "browser-type",
  "cdp-port",
  "flow-url",
  "asset-type",
  "prompt-input",
  "aspect-ratio",
  "outputs-count",
  "output-folder",
  "ref-image-path",
  "ref-role",
  "extract-frames",
]) {
  const el = $(id);
  el.addEventListener("input", () => updateCommandInputs());
  el.addEventListener("change", () => {
    updateCommandInputs();
    void savePanelSettings();
  });
}

$("ref-image-pick").addEventListener("change", () => {
  $("ref-image-path").value = $("ref-image-pick").value;
  updateCommandInputs();
});

$("btn-check").addEventListener("omg-command-start", () => {
  updateCommandInputs();
  $("conn-status").setAttribute("tone", "busy");
  $("conn-status").textContent = "Đang kiểm tra kết nối…";
});

$("btn-check").addEventListener("omg-command-result", (e) => {
  const res = e.detail?.result;
  applyStatusResult(res);
  appendLog(`Kiểm tra kết nối: CDP=${res?.cdpConnected}, FlowTabs=${res?.flowTabsCount ?? 0}`);
});

function formatNativeRunError(msg) {
  if (/hasn't allowed this draft's code/i.test(msg)) {
    return 'Bản nháp chưa được cấp quyền chạy mã native trong Preview. Hãy chuyển sang tab Overview -> mục "Try its code" -> bấm Allow, hoặc bấm Install để cài plugin và chạy trong project.';
  }
  return msg;
}

$("btn-check").addEventListener("omg-command-error", (e) => {
  const msg = formatNativeRunError(e.detail?.error || "Không chạy được lệnh kiểm tra.");
  $("conn-status").setAttribute("tone", "bad");
  $("conn-status").textContent = "Chưa được cấp quyền chạy thử";
  showBanner("warning", "Cần cấp quyền chạy mã native", msg);
  appendLog(`Lỗi checkStatus: ${msg}`);
});

$("btn-refresh-assets").addEventListener("click", () => void refreshProjectAssets());
$("btn-clear-log").addEventListener("click", () => {
  logLines = [];
  $("debug-log").text = "";
});

$("btn-generate").addEventListener("omg-command-start", (e) => {
  if (!$("prompt-input").value.trim()) {
    e.preventDefault();
    void host.request("ui.toast", {
      message: "Hãy nhập mô tả prompt trước khi tạo asset.",
      tone: "warning",
    });
    return;
  }
  updateCommandInputs();
  appendLog(`Bắt đầu tạo [${$("asset-type").value}]: ${$("prompt-input").value.trim()}`);
});

$("btn-generate").addEventListener("omg-command-result", (e) => {
  const res = e.detail?.result;
  const savedCount = res?.saved?.length || 0;
  appendLog(`Hoàn tất! Đã lưu ${savedCount} file: ${(res?.saved || []).map((s) => s.path).join(", ")}`);
  void host.request("ui.toast", {
    message: `Đã lưu ${savedCount} asset từ Google Flow.`,
    tone: "success",
  });
  void refreshProjectAssets();
  void checkStatus();
});

$("btn-generate").addEventListener("omg-command-error", (e) => {
  const msg = formatNativeRunError(e.detail?.error || "");
  appendLog(`Lỗi tạo asset: ${msg}`);
  showBanner("warning", "Không chạy được Tạo Asset", msg);
});

$("btn-launch").addEventListener("omg-command-start", () => {
  updateCommandInputs();
  appendLog("Đang mở Browser Profile với Google Flow…");
});

$("btn-launch").addEventListener("omg-command-result", (e) => {
  const res = e.detail?.result;
  appendLog(res?.message || "Đã mở trình duyệt.");
  void checkStatus();
});

$("btn-launch").addEventListener("omg-command-error", (e) => {
  const msg = formatNativeRunError(e.detail?.error || "");
  appendLog(`Lỗi mở trình duyệt: ${msg}`);
  showBanner("warning", "Không mở được Browser", msg);
});

$("btn-capture").addEventListener("omg-command-result", (e) => {
  const res = e.detail?.result;
  const savedCount = res?.saved?.length || 0;
  appendLog(`Đã lấy ${savedCount} asset mới nhất từ tab Flow.`);
  void host.request("ui.toast", {
    message: `Đã lưu ${savedCount} asset từ tab Google Flow.`,
    tone: "success",
  });
  void refreshProjectAssets();
});

$("btn-inspect").addEventListener("omg-command-result", (e) => {
  const res = e.detail?.result;
  appendLog(`DOM Inspect:\n${JSON.stringify(res, null, 2)}`);
});

host.on("progress", ({ command, message }) => {
  if (message) appendLog(`[${command}] ${message}`);
});

host.on("files", () => {
  void refreshProjectAssets();
});

await loadPanelSettings();
await Promise.all([checkStatus(), refreshProjectAssets()]);
