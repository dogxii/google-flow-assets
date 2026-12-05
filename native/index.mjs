import path from "node:path";
import {
  discoverLocalProfiles,
  ensureBrowserWithCdp,
  findBrowserExecutable,
  getCdpTargets,
  getCdpVersion,
} from "./cdp.mjs";
import {
  captureLatestFlowMedia,
  findOrOpenFlowTab,
  generateFlowAsset,
  inspectFlowPage,
} from "./flow-driver.mjs";

function parsePort(value, fallback = 9222) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : fallback;
}

function resolveBrowserOptions(context, config, input = {}) {
  const cfg = config || context.configuration || {};
  const dedicatedProfileDir = path.join(context.dataFolder, "browser-profile");
  return {
    browserType: input.browserType || cfg.browserType || "auto",
    browserExecutable: input.browserExecutable || cfg.browserExecutable || "",
    profileMode: input.profileMode || cfg.profileMode || "dedicated",
    userDataDir: input.userDataDir || cfg.userDataDir || "",
    profileDirectory: input.profileDirectory || cfg.profileDirectory || "Default",
    cdpPort: parsePort(input.cdpPort ?? cfg.cdpPort, 9222),
    flowUrl: input.flowUrl || cfg.flowUrl || "https://flow.google.com/",
    outputFolder: input.outputFolder || cfg.outputFolder || "assets/flow",
    timeoutSeconds: Number(input.timeoutSeconds || cfg.timeoutSeconds || 180) || 180,
    dedicatedProfileDir,
  };
}

async function runCheckStatus(context, input, call) {
  const opts = resolveBrowserOptions(context, call?.configuration, input);
  const version = await getCdpVersion(opts.cdpPort);
  const targets = version ? await getCdpTargets(opts.cdpPort) : [];
  const flowTabs = targets.filter(
    (t) => t.type === "page" && /flow\.google\.com|labs\.google/i.test(t.url || ""),
  );

  let pageState = null;
  if (version && flowTabs.length > 0) {
    try {
      const { cdp } = await findOrOpenFlowTab(opts.cdpPort, opts.flowUrl);
      try {
        pageState = await inspectFlowPage(cdp);
      } finally {
        cdp.close();
      }
    } catch (err) {
      pageState = { error: err.message };
    }
  }

  const exe = findBrowserExecutable(opts.browserType, opts.browserExecutable);
  const profiles = discoverLocalProfiles();

  return {
    cdpConnected: Boolean(version),
    cdpPort: opts.cdpPort,
    browserVersion: version?.Browser || null,
    detectedExecutable: exe,
    profileMode: opts.profileMode,
    dedicatedProfileDir: opts.dedicatedProfileDir,
    flowTabsCount: flowTabs.length,
    flowTabs: flowTabs.map((t) => ({ id: t.id, title: t.title, url: t.url })),
    pageState: pageState
      ? {
          url: pageState.url,
          title: pageState.title,
          needsLogin: pageState.needsLogin,
          inWorkspace: pageState.inWorkspace,
          hasPromptBox: Boolean(pageState.promptBox),
          hasGenerateButton: Boolean(pageState.generateButton),
          mediaCount: pageState.media?.length || 0,
          alerts: pageState.alerts || [],
          error: pageState.error || null,
        }
      : null,
    localProfiles: profiles,
  };
}

async function runLaunchBrowser(context, input, call) {
  const opts = resolveBrowserOptions(context, call?.configuration, input);
  call?.progress?.("Đang khởi chạy / kết nối Browser Profile…");
  const launchInfo = await ensureBrowserWithCdp({
    ...opts,
    onProgress: (msg) => call?.progress?.(msg),
  });

  const { cdp } = await findOrOpenFlowTab(opts.cdpPort, opts.flowUrl);
  try {
    const state = await inspectFlowPage(cdp);
    return {
      ok: true,
      ...launchInfo,
      url: state.url,
      title: state.title,
      needsLogin: state.needsLogin,
      inWorkspace: state.inWorkspace,
      message: state.needsLogin
        ? "Đã mở Google Flow. Hãy đăng nhập tài khoản Google trong cửa sổ trình duyệt vừa mở, sau đó quay lại tạo asset."
        : state.inWorkspace
          ? "Trình duyệt đã sẵn sàng trong project Google Flow."
          : "Đã mở Google Flow. Hãy mở hoặc tạo một project để bắt đầu tạo asset.",
    };
  } finally {
    cdp.close();
  }
}

async function runInspectPage(context, input, call) {
  const opts = resolveBrowserOptions(context, call?.configuration, input);
  const version = await getCdpVersion(opts.cdpPort);
  if (!version) {
    throw new Error(
      `Chưa kết nối được cổng CDP ${opts.cdpPort}. Hãy bấm "Mở Browser Profile" trước.`,
    );
  }
  const { cdp } = await findOrOpenFlowTab(opts.cdpPort, opts.flowUrl);
  try {
    return await inspectFlowPage(cdp);
  } finally {
    cdp.close();
  }
}

export function activate(context) {
  const requireProject = () => {
    const folder = context.project?.folder;
    if (!folder) {
      throw new Error("Không tìm thấy thư mục project đang mở.");
    }
    return folder;
  };

  context.registerTool("flow_browser_status", async (input, call) => {
    return await runCheckStatus(context, input || {}, call);
  });

  context.registerTool("flow_launch_browser", async (input, call) => {
    return await runLaunchBrowser(context, input || {}, call);
  });

  context.registerTool("flow_inspect_page", async (input, call) => {
    return await runInspectPage(context, input || {}, call);
  });

  context.registerTool("flow_generate_asset", async (input, call) => {
    const projectFolder = requireProject();
    const opts = resolveBrowserOptions(context, call?.configuration, input || {});
    return await generateFlowAsset({
      projectFolder,
      browserOptions: opts,
      input: input || {},
      signal: call?.signal,
      onProgress: (msg) => call?.progress?.(msg),
    });
  });

  context.registerCommand("checkStatus", async (input, call) => {
    return await runCheckStatus(context, input || {}, call);
  });

  context.registerCommand("listProfiles", async () => {
    return {
      profiles: discoverLocalProfiles(),
      dedicatedProfileDir: path.join(context.dataFolder, "browser-profile"),
    };
  });

  context.registerCommand("launchBrowser", async (input, call) => {
    return await runLaunchBrowser(context, input || {}, call);
  });

  context.registerCommand("launchBrowserDefault", async (_input, call) => {
    return await runLaunchBrowser(context, {}, call);
  });

  context.registerCommand("inspectPage", async (input, call) => {
    return await runInspectPage(context, input || {}, call);
  });

  context.registerCommand("generateAsset", async (input, call) => {
    const projectFolder = requireProject();
    const opts = resolveBrowserOptions(context, call?.configuration, input || {});
    return await generateFlowAsset({
      projectFolder,
      browserOptions: opts,
      input: input || {},
      signal: call?.signal,
      onProgress: (msg) => call?.progress?.(msg),
    });
  });

  context.registerCommand("captureLatest", async (input, call) => {
    const projectFolder = requireProject();
    const opts = resolveBrowserOptions(context, call?.configuration, input || {});
    return await captureLatestFlowMedia({
      projectFolder,
      browserOptions: opts,
      input: input || {},
      onProgress: (msg) => call?.progress?.(msg),
    });
  });
}
