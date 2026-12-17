// Google Flow Assets project panel (OhMyGame v3 window.omg bridge)
const $ = (id) => document.getElementById(id);

const IS_VI = (document.documentElement.lang || "").toLowerCase().startsWith("vi");

const TEXT = IS_VI
  ? {
      launchBtn: "Mở Browser",
      stopBtn: "Dừng Browser",
      checkBtn: "Kiểm tra",
      checking: "Đang kiểm tra kết nối CDP…",
      offlineBadge: "Offline",
      noTabBadge: "Chưa mở tab Flow",
      loginBadge: "Cần đăng nhập",
      readyBadge: "Sẵn sàng",
      homeBadge: "Trang chủ Flow",
      offlineStatus: (port) => `Chưa mở trình duyệt trên cổng CDP ${port}`,
      connectedStatus: (port, ver) => `Đã kết nối CDP :${port} (${ver || "Browser"})`,
      offlineHeading: "Chưa kết nối trình duyệt",
      offlineMsg:
        'Bấm "Mở Browser" để khởi chạy Chrome/Edge với profile riêng cho Google Flow (chỉ cần đăng nhập Google 1 lần ở lần đầu).',
      noTabHeading: "Chưa thấy tab Google Flow",
      noTabMsg: 'Bấm "Mở Browser" hoặc "Tạo Asset trên Flow" để tự động mở tab Google Flow.',
      loginHeading: "Chưa đăng nhập Google Flow",
      loginMsg: "Hãy đăng nhập tài khoản Google trong cửa sổ trình duyệt đang mở, sau đó bấm Kiểm tra lại.",
      homeHeading: "Đang ở màn hình chính Google Flow",
      homeMsg: "Plugin sẽ tự mở project mới khi tạo asset, hoặc bạn có thể chọn sẵn 1 project trong trình duyệt.",
      profileHeading: "Browser Profile & Kết nối CDP",
      profileModeLabel: "Chế độ Browser Profile",
      profileModes: {
        dedicated: "Profile riêng cho Flow (khuyên dùng, lưu phiên đăng nhập trong plugin data)",
        "cdp-only": "Kết nối trình duyệt đã mở sẵn cổng CDP",
      },
      modeHintDedicated:
        "Chế độ dedicated mở một cửa sổ Chrome/Edge riêng với thư mục profile nằm trong dữ liệu plugin (không đụng Chrome cá nhân đang mở).",
      modeHintCdpOnly:
        "Chế độ cdp-only gắn vào trình duyệt bạn tự khởi chạy với cờ --remote-debugging-port=<port>.",
      browserTypeLabel: "Trình duyệt",
      browserTypes: {
        auto: "Tự động (Chrome / Edge)",
        chrome: "Google Chrome",
        edge: "Microsoft Edge",
      },
      cdpPortLabel: "Cổng CDP",
      flowUrlLabel: "URL Google Flow",
      programHint:
        "Cần trỏ đường dẫn Chrome/Edge/ffmpeg tuỳ chỉnh? Dùng: omg plugin program google-flow-assets chrome <path>",
      genHeading: "Tạo Asset mới",
      assetTypeLabel: "Loại game asset",
      assetTypes: {
        sprite: "Nhân vật / Sprite (nền tách sạch)",
        item: "Vật phẩm / Icon / Vũ khí",
        environment: "Background / Cảnh quan",
        tileset: "Tileset / Texture lưới",
        ui: "UI / Khung / Nút",
        spritesheet: "Sprite Sheet Animation (ảnh nhiều frame)",
        animation: "Animation Video (Google Flow Video / Veo)",
        custom: "Tự do (giữ nguyên prompt)",
      },
      promptLabel: "Mô tả asset (Prompt)",
      promptPlaceholder: "Ví dụ: cute chibi knight holding a glowing sword, hand-painted 2D game art…",
      aspectRatioLabel: "Tỉ lệ",
      outputsLabel: "Số kết quả",
      outputFolderLabel: "Thư mục lưu",
      refHeading: "Ảnh tham chiếu / Start Frame & Tuỳ chọn Animation",
      refPickLabel: "Chọn ảnh sẵn có trong project",
      refNone: "Không dùng ảnh tham chiếu",
      refPathLabel: "Hoặc nhập đường dẫn ảnh trong project",
      refRoleLabel: "Vai trò ảnh tham chiếu",
      refRoles: {
        ingredient: "Ingredient (tham chiếu nhân vật / phong cách)",
        start_frame: "Start Frame (khung hình bắt đầu cho video)",
      },
      extractFramesLabel: "Tự trích xuất GIF & PNG frames khi tạo Animation Video (nếu có ffmpeg)",
      generateBtn: "Tạo Asset trên Flow",
      captureBtn: "Lấy mới nhất từ tab Flow",
      assetsHeading: "Asset đã lưu trong project",
      refreshBtn: "Làm mới",
      assetsEmptyHeading: "Chưa có asset nào",
      assetsEmptyDesc: "Ảnh hoặc video tạo từ Google Flow sẽ lưu vào thư mục output và hiện ở đây.",
      useRefBtn: "Làm ảnh gốc",
      sendChatBtn: "Đưa vào Chat",
      debugHeading: "Nhật ký & Debug Google Flow",
      inspectBtn: "Kiểm tra DOM trang Flow",
      clearLogBtn: "Xoá log",
      logEmpty: "Chưa có nhật ký.",
      needPrompt: "Hãy nhập mô tả prompt trước khi tạo asset.",
      refPicked: (p) => `Đã chọn ${p} làm ảnh tham chiếu / Start Frame.`,
      sentChat: (p) => `Đã gắn ${p} vào ô chat.`,
      savedToast: (n) => `Đã lưu ${n} asset từ Google Flow.`,
      stoppedMsg: "Đã dừng trình duyệt Google Flow.",
    }
  : {
      launchBtn: "Launch Browser",
      stopBtn: "Stop",
      checkBtn: "Check",
      checking: "Checking CDP connection…",
      offlineBadge: "Offline",
      noTabBadge: "No Flow tab",
      loginBadge: "Sign in needed",
      readyBadge: "Ready",
      homeBadge: "Flow home",
      offlineStatus: (port) => `No browser listening on CDP :${port}`,
      connectedStatus: (port, ver) => `CDP :${port} (${ver || "Browser"})`,
      offlineHeading: "Browser not connected",
      offlineMsg:
        'Click "Launch Browser" to start Chrome/Edge with a dedicated persistent profile for Google Flow (sign into Google once on first run).',
      noTabHeading: "No Google Flow tab open",
      noTabMsg: 'Click "Launch Browser" or "Generate Asset" to open Google Flow automatically.',
      loginHeading: "Sign in to Google Flow",
      loginMsg: "Sign in to your Google account in the opened browser window, then click Check.",
      homeHeading: "On Google Flow home screen",
      homeMsg: "The plugin will open a new project automatically on generate, or select one in the browser.",
      profileHeading: "Browser Profile & CDP Connection",
      profileModeLabel: "Browser Profile Mode",
      profileModes: {
        dedicated: "Dedicated Flow profile (recommended, persists sign-in in plugin data)",
        "cdp-only": "Attach to an already-open CDP browser port",
      },
      modeHintDedicated:
        "Dedicated mode launches an isolated Chrome/Edge profile inside OhMyGame plugin data without conflicting with your regular browser windows.",
      modeHintCdpOnly:
        "CDP-only mode connects to a browser you started manually with --remote-debugging-port=<port>.",
      browserTypeLabel: "Browser",
      browserTypes: {
        auto: "Auto (Chrome / Edge)",
        chrome: "Google Chrome",
        edge: "Microsoft Edge",
      },
      cdpPortLabel: "CDP Port",
      flowUrlLabel: "Google Flow URL",
      programHint:
        "Custom Chrome/Edge/ffmpeg path? Configure in plugin Settings or via: omg plugin program google-flow-assets chrome <path>",
      genHeading: "Generate New Asset",
      assetTypeLabel: "Game Asset Type",
      assetTypes: {
        sprite: "Character / Sprite (clean isolated background)",
        item: "Item / Icon / Weapon",
        environment: "Background / Environment",
        tileset: "Tileset / Modular Grid Texture",
        ui: "UI / Frame / Button",
        spritesheet: "Sprite Sheet Animation (multi-frame image)",
        animation: "Animation Video (Google Flow Video / Veo)",
        custom: "Custom (verbatim prompt)",
      },
      promptLabel: "Asset Prompt",
      promptPlaceholder: "e.g. cute chibi knight holding a glowing sword, hand-painted 2D game art…",
      aspectRatioLabel: "Aspect Ratio",
      outputsLabel: "Outputs",
      outputFolderLabel: "Output Folder",
      refHeading: "Reference Image / Start Frame & Video Options",
      refPickLabel: "Pick existing project image",
      refNone: "No reference image",
      refPathLabel: "Or enter project-relative image path",
      refRoleLabel: "Reference Role",
      refRoles: {
        ingredient: "Ingredient (character / style reference)",
        start_frame: "Start Frame (initial frame for video)",
      },
      extractFramesLabel: "Extract looping GIF & PNG frames from animation videos (requires ffmpeg)",
      generateBtn: "Generate Asset",
      captureBtn: "Capture Latest",
      assetsHeading: "Saved Project Assets",
      refreshBtn: "Refresh",
      assetsEmptyHeading: "No assets saved yet",
      assetsEmptyDesc: "Images and videos saved from Google Flow will appear here.",
      useRefBtn: "Use as Ref",
      sendChatBtn: "Attach to Chat",
      debugHeading: "Logs & Google Flow DOM Debug",
      inspectBtn: "Inspect Flow DOM",
      clearLogBtn: "Clear log",
      logEmpty: "No log entries yet.",
      needPrompt: "Enter an asset prompt before generating.",
      refPicked: (p) => `Selected ${p} as reference image / start frame.`,
      sentChat: (p) => `Attached ${p} reference to chat composer.`,
      savedToast: (n) => `Saved ${n} asset(s) from Google Flow.`,
      stoppedMsg: "Stopped managed Google Flow browser.",
    };

const STORE_KEY = "panelSettings";

let logLines = [];
let lastStatus = null;
let lastAssetsCount = 0;
let activeVideoUrls = [];
let refreshToken = 0;

function populateSelect(el, map, defaultVal) {
  el.replaceChildren(
    ...Object.entries(map).map(([val, label]) => new Option(label, val, val === defaultVal, val === defaultVal)),
  );
  if (defaultVal) el.value = defaultVal;
}

function initStaticText() {
  $("btn-launch").textContent = TEXT.launchBtn;
  $("btn-stop").textContent = TEXT.stopBtn;
  $("btn-check").textContent = TEXT.checkBtn;
  $("conn-status").textContent = TEXT.checking;
  $("flow-state-badge").textContent = TEXT.offlineBadge;

  $("profile-disclosure").setAttribute("heading", TEXT.profileHeading);
  $("profile-mode").setAttribute("label", TEXT.profileModeLabel);
  populateSelect($("profile-mode"), TEXT.profileModes, "dedicated");
  $("browser-type").setAttribute("label", TEXT.browserTypeLabel);
  populateSelect($("browser-type"), TEXT.browserTypes, "auto");
  $("cdp-port").setAttribute("label", TEXT.cdpPortLabel);
  $("flow-url").setAttribute("label", TEXT.flowUrlLabel);
  $("program-hint").textContent = TEXT.programHint;

  $("generate-section").setAttribute("heading", TEXT.genHeading);
  $("asset-type").setAttribute("label", TEXT.assetTypeLabel);
  populateSelect($("asset-type"), TEXT.assetTypes, "sprite");
  $("prompt-input").setAttribute("label", TEXT.promptLabel);
  $("prompt-input").setAttribute("placeholder", TEXT.promptPlaceholder);
  $("aspect-ratio").setAttribute("label", TEXT.aspectRatioLabel);
  $("outputs-count").setAttribute("label", TEXT.outputsLabel);
  $("output-folder").setAttribute("label", TEXT.outputFolderLabel);

  $("ref-disclosure").setAttribute("heading", TEXT.refHeading);
  $("ref-image-pick").setAttribute("label", TEXT.refPickLabel);
  $("ref-image-pick").replaceChildren(new Option(TEXT.refNone, ""));
  $("ref-image-path").setAttribute("label", TEXT.refPathLabel);
  $("ref-role").setAttribute("label", TEXT.refRoleLabel);
  populateSelect($("ref-role"), TEXT.refRoles, "ingredient");
  $("extract-frames").setAttribute("label", TEXT.extractFramesLabel);

  $("btn-generate").textContent = TEXT.generateBtn;
  $("btn-capture").textContent = TEXT.captureBtn;

  $("assets-section").setAttribute("heading", TEXT.assetsHeading);
  $("btn-refresh-assets").textContent = TEXT.refreshBtn;
  $("assets-empty").setAttribute("heading", TEXT.assetsEmptyHeading);
  $("assets-empty").setAttribute("description", TEXT.assetsEmptyDesc);

  $("debug-disclosure").setAttribute("heading", TEXT.debugHeading);
  $("btn-inspect").textContent = TEXT.inspectBtn;
  $("btn-clear-log").textContent = TEXT.clearLogBtn;
  $("debug-log").setAttribute("empty", TEXT.logEmpty);
}

function appendLog(line) {
  const ts = new Date().toTimeString().slice(0, 8);
  logLines = [...logLines.slice(-120), `[${ts}] ${line}`];
  $("debug-log").text = logLines.join("\n");
}

function getBrowserOverrides() {
  return {
    browserType: $("browser-type").value || "auto",
    profileMode: $("profile-mode").value === "cdp-only" ? "cdp-only" : "dedicated",
    cdpPort: Number($("cdp-port").value) || 9222,
    flowUrl: $("flow-url").value.trim() || "https://flow.google.com/",
  };
}

function syncModeHint() {
  $("mode-hint").textContent =
    $("profile-mode").value === "cdp-only" ? TEXT.modeHintCdpOnly : TEXT.modeHintDedicated;
}

function showBanner(tone, heading, message) {
  const banner = $("status-banner");
  if (!message) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  banner.setAttribute("tone", tone || "info");
  banner.setAttribute("heading", heading || "");
  banner.textContent = message;
  banner.hidden = false;
}

function publishPanelState() {
  const cdp = lastStatus?.cdpConnected ? `connected :${lastStatus.cdpPort}` : "offline";
  const assetType = $("asset-type").value || "sprite";
  const outFolder = $("output-folder").value.trim() || "assets/flow";
  const refPath = $("ref-image-path").value.trim() || null;
  omg.state(
    `Google Flow (${cdp}), preset=${assetType}, ${lastAssetsCount} saved asset(s) in ${outFolder}`,
    {
      cdpConnected: Boolean(lastStatus?.cdpConnected),
      cdpPort: lastStatus?.cdpPort ?? (Number($("cdp-port").value) || 9222),
      inWorkspace: Boolean(lastStatus?.pageState?.inWorkspace),
      needsLogin: Boolean(lastStatus?.pageState?.needsLogin),
      assetType,
      outputFolder: outFolder,
      referenceImagePath: refPath,
      savedAssetsCount: lastAssetsCount,
    },
  );
}

async function savePanelSettings() {
  try {
    await omg.store.set(STORE_KEY, {
      ...getBrowserOverrides(),
      assetType: $("asset-type").value,
      aspectRatio: $("aspect-ratio").value,
      outputs: Number($("outputs-count").value || 1),
      outputFolder: $("output-folder").value.trim() || "assets/flow",
      refRole: $("ref-role").value,
      extractFrames: $("extract-frames").checked,
    });
  } catch {}
}

async function loadPanelSettings() {
  try {
    const saved = await omg.store.get(STORE_KEY);
    if (saved && typeof saved === "object") {
      if (saved.browserType === "chrome" || saved.browserType === "edge" || saved.browserType === "auto") {
        $("browser-type").value = saved.browserType;
      }
      if (saved.profileMode === "dedicated" || saved.profileMode === "cdp-only") {
        $("profile-mode").value = saved.profileMode;
      }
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
  syncModeHint();
}

function applyStatusResult(data) {
  lastStatus = data || null;
  if (!data) return;

  $("btn-stop").hidden = data.managedProcess?.status !== "running";

  if (!data.cdpConnected) {
    $("conn-status").setAttribute("tone", "warning");
    $("conn-status").textContent = TEXT.offlineStatus(data.cdpPort);
    $("flow-state-badge").setAttribute("tone", "neutral");
    $("flow-state-badge").textContent = TEXT.offlineBadge;
    showBanner("info", TEXT.offlineHeading, TEXT.offlineMsg);
    publishPanelState();
    return;
  }

  $("conn-status").setAttribute("tone", "good");
  $("conn-status").textContent = TEXT.connectedStatus(data.cdpPort, data.browserVersion);

  if (!data.pageState) {
    $("flow-state-badge").setAttribute("tone", "info");
    $("flow-state-badge").textContent = TEXT.noTabBadge;
    showBanner("info", TEXT.noTabHeading, TEXT.noTabMsg);
  } else if (data.pageState.needsLogin) {
    $("flow-state-badge").setAttribute("tone", "warning");
    $("flow-state-badge").textContent = TEXT.loginBadge;
    showBanner("warning", TEXT.loginHeading, TEXT.loginMsg);
  } else if (data.pageState.inWorkspace) {
    $("flow-state-badge").setAttribute("tone", "good");
    $("flow-state-badge").textContent = TEXT.readyBadge;
    showBanner(null, "", "");
  } else {
    $("flow-state-badge").setAttribute("tone", "info");
    $("flow-state-badge").textContent = TEXT.homeBadge;
    showBanner("info", TEXT.homeHeading, TEXT.homeMsg);
  }
  publishPanelState();
}

async function runAction(btn, tag, fn) {
  if (btn) btn.busy = true;
  try {
    return await fn();
  } catch (err) {
    const msg = err?.message || String(err);
    appendLog(`${tag} error: ${msg}`);
    showBanner("bad", "", msg);
    return null;
  } finally {
    if (btn) btn.busy = false;
  }
}

async function checkStatus() {
  $("conn-status").setAttribute("tone", "busy");
  $("conn-status").textContent = TEXT.checking;
  const res = await runAction($("btn-check"), "status", async () => {
    const { cdpPort, flowUrl } = getBrowserOverrides();
    const out = await omg.call("google_flow_assets_status", { cdpPort, flowUrl });
    applyStatusResult(out?.data);
    appendLog(`status: CDP=${out?.data?.cdpConnected}, FlowTabs=${out?.data?.flowTabsCount ?? 0}`);
    return out;
  });
  if (!res) {
    $("conn-status").setAttribute("tone", "bad");
    $("conn-status").textContent = TEXT.offlineBadge;
  }
}

function revokeVideoUrls() {
  for (const url of activeVideoUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }
  activeVideoUrls = [];
}

async function refreshProjectAssets() {
  const token = ++refreshToken;
  try {
    const rawOut = $("output-folder").value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const outDir = rawOut || "assets/flow";
    const res = await omg.call("project_assets");
    if (token !== refreshToken) return;

    const assets = Array.isArray(res?.data?.assets) ? res.data.assets : [];
    const refImages = assets
      .filter((a) => a.inGame && a.kind === "image")
      .map((a) => a.path)
      .sort()
      .slice(0, 120);
    const flowFiles = assets
      .filter((a) => (a.kind === "image" || a.kind === "video") && a.path.startsWith(`${outDir}/`))
      .slice(0, 48);
    lastAssetsCount = flowFiles.length;

    const refPick = $("ref-image-pick");
    const prevRef = refPick.value;
    refPick.replaceChildren(
      new Option(TEXT.refNone, ""),
      ...refImages.map((p) => new Option(p, p)),
    );
    if (prevRef && refImages.includes(prevRef)) refPick.value = prevRef;

    revokeVideoUrls();
    const grid = $("assets-grid");
    const empty = $("assets-empty");
    if (flowFiles.length === 0) {
      empty.hidden = false;
      grid.hidden = true;
      grid.replaceChildren();
      publishPanelState();
      return;
    }

    empty.hidden = true;
    grid.hidden = false;
    const cards = flowFiles.slice(0, 24).map((file) => {
      const card = document.createElement("omg-card");
      card.className = "asset-card";

      const isVideo = file.kind === "video";
      if (isVideo) {
        const video = document.createElement("video");
        video.className = "asset-video";
        video.controls = true;
        video.loop = true;
        video.muted = true;
        omg
          .fileUrl(file.path)
          .then((url) => {
            if (token !== refreshToken) {
              URL.revokeObjectURL(url);
              return;
            }
            activeVideoUrls.push(url);
            video.src = url;
          })
          .catch(() => {});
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
        useRefBtn.setAttribute("size", "sm");
        useRefBtn.textContent = TEXT.useRefBtn;
        useRefBtn.addEventListener("click", () => {
          $("ref-image-path").value = file.path;
          showBanner("good", "", TEXT.refPicked(file.path));
          publishPanelState();
        });
        actions.append(useRefBtn);
      }

      const sendChatBtn = document.createElement("omg-button");
      sendChatBtn.setAttribute("variant", "ghost");
      sendChatBtn.setAttribute("size", "sm");
      sendChatBtn.textContent = TEXT.sendChatBtn;
      sendChatBtn.addEventListener("click", () =>
        void runAction(null, "attach", async () => {
          await omg.attach({
            name: file.path.split("/").pop() || "asset",
            text: `Use the generated Google Flow asset at \`${file.path}\` in the game.`,
          });
          showBanner("good", "", TEXT.sentChat(file.path));
        }),
      );
      actions.append(sendChatBtn);

      card.append(actions);
      return card;
    });

    grid.replaceChildren(...cards);
    publishPanelState();
  } catch (err) {
    appendLog(`project_assets error: ${err?.message || err}`);
  }
}

// Control listeners
for (const id of [
  "profile-mode",
  "browser-type",
  "cdp-port",
  "flow-url",
  "asset-type",
  "aspect-ratio",
  "outputs-count",
  "output-folder",
  "ref-role",
  "extract-frames",
]) {
  $(id).addEventListener("change", () => {
    if (id === "profile-mode") syncModeHint();
    void savePanelSettings();
    if (id === "output-folder") void refreshProjectAssets();
    publishPanelState();
  });
}

$("ref-image-pick").addEventListener("change", () => {
  $("ref-image-path").value = $("ref-image-pick").value;
  publishPanelState();
});
$("ref-image-path").addEventListener("change", () => publishPanelState());

// Action buttons
$("btn-check").addEventListener("click", () => void checkStatus());

$("btn-launch").addEventListener("click", () =>
  void runAction($("btn-launch"), "launch", async () => {
    appendLog("Launching / connecting browser for Google Flow…");
    const res = await omg.call("google_flow_assets_launch", getBrowserOverrides(), ({ message }) => {
      if (message) appendLog(`[launch] ${message}`);
    });
    appendLog(res?.text || "Browser ready.");
    // When a new managed browser launches, process.changed already triggers checkStatus()
    if (!res?.data?.launched) await checkStatus();
  }),
);

$("btn-stop").addEventListener("click", () =>
  void runAction($("btn-stop"), "stop", async () => {
    const res = await omg.call("google_flow_assets_stop");
    appendLog(res?.text || TEXT.stoppedMsg);
  }),
);

$("btn-generate").addEventListener("click", () => {
  const prompt = $("prompt-input").value.trim();
  if (!prompt) {
    showBanner("warning", "", TEXT.needPrompt);
    return;
  }
  void runAction($("btn-generate"), "generate", async () => {
    const input = {
      ...getBrowserOverrides(),
      prompt,
      assetType: $("asset-type").value || "sprite",
      aspectRatio: $("aspect-ratio").value || "1:1",
      outputs: Number($("outputs-count").value || 1),
      outputFolder: $("output-folder").value.trim() || "assets/flow",
      referenceRole: $("ref-role").value || "ingredient",
      extractFrames: Boolean($("extract-frames").checked),
      autoLaunch: true,
    };
    const refPath = $("ref-image-path").value.trim();
    if (refPath) input.referenceImagePath = refPath;

    appendLog(`Generating [${input.assetType}]: ${prompt}`);
    const res = await omg.call("google_flow_assets_generate", input, ({ message }) => {
      if (message) appendLog(`[generate] ${message}`);
    });
    const saved = res?.data?.saved || [];
    appendLog(`Done! Saved ${saved.length} file(s): ${saved.map((s) => s.path).join(", ")}`);
    showBanner("good", "", TEXT.savedToast(saved.length));
  });
});

$("btn-capture").addEventListener("click", () =>
  void runAction($("btn-capture"), "capture", async () => {
    const { cdpPort, flowUrl } = getBrowserOverrides();
    const res = await omg.call(
      "google_flow_assets_capture_latest",
      {
        cdpPort,
        flowUrl,
        outputFolder: $("output-folder").value.trim() || "assets/flow",
        count: 4,
        extractFrames: Boolean($("extract-frames").checked),
      },
      ({ message }) => {
        if (message) appendLog(`[capture] ${message}`);
      },
    );
    const savedCount = res?.data?.saved?.length || 0;
    appendLog(`Captured ${savedCount} asset(s) from Flow tab.`);
    showBanner("good", "", TEXT.savedToast(savedCount));
  }),
);

$("btn-inspect").addEventListener("click", () =>
  void runAction($("btn-inspect"), "inspect", async () => {
    const { cdpPort, flowUrl } = getBrowserOverrides();
    const res = await omg.call("google_flow_assets_inspect", { cdpPort, flowUrl });
    appendLog(`DOM Inspect:\n${JSON.stringify(res?.data, null, 2)}`);
  }),
);

$("btn-refresh-assets").addEventListener("click", () => void refreshProjectAssets());
$("btn-clear-log").addEventListener("click", () => {
  logLines = [];
  $("debug-log").text = "";
});

// Subscribe to v3 events for live refresh
omg.subscribe(["job.finished", "process.changed"], (event) => {
  if (event.type === "process.changed") {
    appendLog(`process ${event.data?.id}: ${event.data?.status}`);
    void checkStatus();
  } else if (event.type === "job.finished" && Array.isArray(event.data?.files) && event.data.files.length > 0) {
    void refreshProjectAssets();
  }
});

initStaticText();
await loadPanelSettings();
await Promise.all([checkStatus(), refreshProjectAssets()]);
