import fs from "node:fs/promises";
import path from "node:path";
import {
  MANAGED_BROWSER_ID,
  ensureBrowserWithCdp,
  getCdpTargets,
  getCdpVersion,
} from "./native/cdp.mjs";
import {
  captureLatestFlowMedia,
  connectFlowTab,
  findOrOpenFlowTab,
  generateFlowAsset,
  inspectFlowPage,
  isFlowTab,
  sanitizeRelativeOutputFolder,
} from "./native/flow-driver.mjs";

function parsePort(value, fallback = 9222) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : fallback;
}

async function readSavedDefaults(dataDir) {
  if (!dataDir) return {};
  try {
    const raw = await fs.readFile(path.join(dataDir, "store.json"), "utf8");
    const parsed = JSON.parse(raw);
    const panel = parsed?.panelSettings;
    return panel && typeof panel === "object" ? panel : {};
  } catch {
    return {};
  }
}

async function resolveBrowserOptions(host, input = {}) {
  const saved = await readSavedDefaults(host.data);
  const rawMode = input.profileMode || saved.profileMode || "dedicated";
  const rawType = input.browserType || saved.browserType || "auto";
  const rawTimeout = Number(input.timeoutSeconds ?? saved.timeoutSeconds);
  return {
    browserType: rawType === "chrome" || rawType === "edge" ? rawType : "auto",
    profileMode: rawMode === "cdp-only" ? "cdp-only" : "dedicated",
    cdpPort: parsePort(input.cdpPort ?? saved.cdpPort, 9222),
    flowUrl:
      String(input.flowUrl || saved.flowUrl || "https://flow.google.com/").trim() ||
      "https://flow.google.com/",
    outputFolder: sanitizeRelativeOutputFolder(
      input.outputFolder || saved.outputFolder || "assets/flow",
    ),
    timeoutSeconds: Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : undefined,
    dedicatedProfileDir: path.join(host.data, "browser-profile"),
  };
}

export default [
  {
    name: "status",
    summary: "Check CDP browser connection, managed browser process, and Google Flow tab state",
    description:
      "Checks whether Chrome, Edge, and ffmpeg are available, reports the status of the managed browser process, probes the configured CDP port, and inspects any open Google Flow tab without stealing focus or opening tabs.",
    risk: "read",
    scope: "global",
    input: {
      type: "object",
      properties: {
        cdpPort: {
          type: "integer",
          minimum: 1024,
          maximum: 65535,
          description: "CDP remote debugging port (default 9222)",
        },
        flowUrl: {
          type: "string",
          description: "Google Flow URL to match tabs against (default https://flow.google.com/)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: {},
        about: "Check CDP connection, managed browser state, and installed programs",
      },
    ],
    async run(input, host) {
      const opts = await resolveBrowserOptions(host, input || {});
      const [chromePath, edgePath, ffmpegPath, managedProcess, version] = await Promise.all([
        host.which("chrome").catch(() => null),
        host.which("edge").catch(() => null),
        host.which("ffmpeg").catch(() => null),
        host.process.get(MANAGED_BROWSER_ID).catch(() => null),
        getCdpVersion(opts.cdpPort, { fetchFn: host.fetch }),
      ]);

      const targets = version ? await getCdpTargets(opts.cdpPort, { fetchFn: host.fetch }) : [];
      const flowTabs = targets.filter(isFlowTab);

      let pageState = null;
      if (version && flowTabs.length > 0) {
        try {
          const cdp = await connectFlowTab(flowTabs[0]);
          try {
            pageState = await inspectFlowPage(cdp);
          } finally {
            cdp.close();
          }
        } catch (err) {
          pageState = { error: err instanceof Error ? err.message : String(err) };
        }
      }

      const data = {
        cdpConnected: Boolean(version),
        cdpPort: opts.cdpPort,
        browserVersion: version?.Browser || null,
        profileMode: opts.profileMode,
        dedicatedProfileDir: opts.dedicatedProfileDir,
        programs: { chrome: chromePath, edge: edgePath, ffmpeg: ffmpegPath },
        managedProcess: managedProcess
          ? {
              id: managedProcess.id,
              program: managedProcess.program,
              status: managedProcess.status,
              pid: managedProcess.pid ?? null,
            }
          : null,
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
      };

      const lines = [
        data.cdpConnected
          ? `CDP connected on :${opts.cdpPort} (${data.browserVersion || "Browser"})`
          : `CDP offline on :${opts.cdpPort}`,
        `Programs: chrome=${chromePath ? "found" : "missing"}, edge=${edgePath ? "found" : "missing"}, ffmpeg=${ffmpegPath ? "found" : "missing"}`,
        data.managedProcess
          ? `Managed browser process: ${data.managedProcess.status} (${data.managedProcess.program}${data.managedProcess.pid ? `, pid ${data.managedProcess.pid}` : ""})`
          : "Managed browser process: none",
      ];
      if (data.pageState) {
        lines.push(
          data.pageState.error
            ? `Flow tab error: ${data.pageState.error}`
            : data.pageState.needsLogin
              ? "Google Flow tab requires sign-in"
              : data.pageState.inWorkspace
                ? `Google Flow workspace ready (${data.pageState.mediaCount} media items)`
                : `Google Flow open (${data.pageState.title || data.pageState.url})`,
        );
      }

      return { text: lines.join("\n"), data };
    },
  },
  {
    name: "launch",
    summary: "Launch or attach to Chrome/Edge with CDP enabled and open Google Flow",
    description:
      "Starts a managed Chrome/Edge browser in global scope using a dedicated persistent profile under plugin data (remembering Google sign-in across projects), or attaches to an existing CDP port in cdp-only mode, and opens Google Flow.",
    risk: "write",
    scope: "global",
    input: {
      type: "object",
      properties: {
        browserType: {
          type: "string",
          enum: ["auto", "chrome", "edge"],
          default: "auto",
          description: "Browser to launch: auto (Chrome then Edge), chrome, or edge",
        },
        profileMode: {
          type: "string",
          enum: ["dedicated", "cdp-only"],
          default: "dedicated",
          description:
            "dedicated: launch Chrome/Edge with the plugin's persistent profile folder; cdp-only: connect to an already-open browser listening on cdpPort",
        },
        cdpPort: {
          type: "integer",
          minimum: 1024,
          maximum: 65535,
          description: "CDP remote debugging port (default 9222)",
        },
        flowUrl: {
          type: "string",
          description: "Google Flow URL to open (default https://flow.google.com/)",
        },
        skipInspect: {
          type: "boolean",
          default: false,
          description:
            "Start/attach CDP only without opening or inspecting a Flow tab (used when generate auto-launches)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: { browserType: "auto", profileMode: "dedicated", cdpPort: 9222 },
        about: "Launch dedicated browser profile on CDP port 9222",
      },
    ],
    async run(input, host) {
      const opts = await resolveBrowserOptions(host, input || {});
      host.progress("Đang khởi chạy / kết nối Browser Profile…");
      const launchInfo = await ensureBrowserWithCdp({
        host,
        ...opts,
        onProgress: (msg) => host.progress(msg),
      });

      if (input?.skipInspect) {
        return {
          text: `CDP ready on :${launchInfo.port}.`,
          data: { ok: true, ...launchInfo },
        };
      }

      const { cdp } = await findOrOpenFlowTab(opts.cdpPort, opts.flowUrl, {
        fetchFn: host.fetch,
        signal: host.signal,
      });
      try {
        const state = await inspectFlowPage(cdp);
        const message = state.needsLogin
          ? "Đã mở Google Flow. Hãy đăng nhập tài khoản Google trong cửa sổ trình duyệt vừa mở, sau đó quay lại tạo asset."
          : state.inWorkspace
            ? "Trình duyệt đã sẵn sàng trong project Google Flow."
            : "Đã mở Google Flow. Hãy mở hoặc tạo một project để bắt đầu tạo asset.";
        return {
          text: message,
          data: {
            ok: true,
            ...launchInfo,
            url: state.url,
            title: state.title,
            needsLogin: state.needsLogin,
            inWorkspace: state.inWorkspace,
            message,
          },
        };
      } finally {
        cdp.close();
      }
    },
  },
  {
    name: "stop",
    summary: "Stop the managed Google Flow browser process",
    description:
      "Cleanly stops the Chrome/Edge process launched by `omg google-flow-assets launch` via OhMyGame's managed process lifecycle (does not terminate externally launched cdp-only browsers).",
    risk: "write",
    scope: "global",
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(_input, host) {
      const result = await host.process.stop(MANAGED_BROWSER_ID);
      return {
        text: result.stopped
          ? "Đã dừng trình duyệt Google Flow do plugin quản lý."
          : "Không có tiến trình trình duyệt nào đang chạy do plugin quản lý.",
        data: result,
      };
    },
  },
  {
    name: "inspect",
    summary: "Inspect DOM controls and generated media currently visible on the Google Flow tab",
    description:
      "Connects read-only over CDP to an already-open Google Flow tab (without activating or opening tabs) and reports URL, title, login state, prompt box, buttons, alerts, and detected images/videos for debugging.",
    risk: "read",
    scope: "global",
    input: {
      type: "object",
      properties: {
        cdpPort: {
          type: "integer",
          minimum: 1024,
          maximum: 65535,
          description: "CDP port (default 9222)",
        },
        flowUrl: {
          type: "string",
          description: "Google Flow URL",
        },
      },
      additionalProperties: false,
    },
    async run(input, host) {
      const opts = await resolveBrowserOptions(host, input || {});
      const version = await getCdpVersion(opts.cdpPort, { fetchFn: host.fetch });
      if (!version) {
        throw new Error(
          `Chưa kết nối được cổng CDP ${opts.cdpPort}. Hãy chạy "omg google-flow-assets launch" trước.`,
        );
      }
      const targets = await getCdpTargets(opts.cdpPort, { fetchFn: host.fetch });
      const flowTab = targets.find(isFlowTab);
      if (!flowTab) {
        throw new Error(
          `Chưa thấy tab Google Flow nào đang mở trên cổng CDP ${opts.cdpPort}. Hãy chạy "omg google-flow-assets launch" trước.`,
        );
      }
      const cdp = await connectFlowTab(flowTab);
      try {
        const state = await inspectFlowPage(cdp);
        return {
          text: `${state.title || "Google Flow"} (${state.url})\nneedsLogin=${state.needsLogin}, inWorkspace=${state.inWorkspace}, media=${state.media?.length ?? 0}`,
          data: state,
        };
      } finally {
        cdp.close();
      }
    },
  },
  {
    name: "generate",
    summary: "Generate a game asset (image, spritesheet, or video animation) via Google Flow",
    description:
      "Drives the logged-in Google Flow browser tab to upload an optional reference image/start frame, configure mode and aspect ratio, submit a formatted game-asset prompt, wait for outputs, and write saved files into the project (optionally extracting GIF & PNG frames with ffmpeg).",
    risk: "write",
    scope: "project",
    positional: ["prompt"],
    input: {
      type: "object",
      required: ["prompt"],
      properties: {
        prompt: {
          type: "string",
          minLength: 1,
          description: "Description of the game asset to generate",
        },
        assetType: {
          type: "string",
          enum: ["sprite", "item", "environment", "tileset", "ui", "spritesheet", "animation", "custom"],
          default: "sprite",
          description:
            "Game asset preset: sprite, item, environment, tileset, ui, spritesheet, animation (video), or custom (raw prompt)",
        },
        mode: {
          type: "string",
          enum: ["auto", "image", "video"],
          default: "auto",
          description: "Google Flow mode (auto selects video for animation and image otherwise)",
        },
        aspectRatio: {
          type: "string",
          enum: ["1:1", "16:9", "9:16", "4:3", "3:4"],
          description: "Output aspect ratio",
        },
        outputs: {
          type: "integer",
          minimum: 1,
          maximum: 4,
          default: 1,
          description: "Number of results to generate (1-4)",
        },
        referenceImagePath: {
          type: "string",
          description: "Project-relative path to a reference image or start frame (e.g. assets/hero.png)",
        },
        referenceRole: {
          type: "string",
          enum: ["ingredient", "start_frame"],
          default: "ingredient",
          description: "How to attach the reference image: ingredient or start_frame",
        },
        outputFolder: {
          type: "string",
          description: "Project-relative folder to save outputs (default assets/flow)",
        },
        fileNamePrefix: {
          type: "string",
          description: "Optional saved filename prefix",
        },
        extractFrames: {
          type: "boolean",
          default: false,
          description: "For animation videos, extract a looping GIF and PNG frame sequence using ffmpeg if available",
        },
        autoLaunch: {
          type: "boolean",
          default: true,
          description: "Automatically launch the dedicated browser profile if CDP is not yet running (default true)",
        },
        timeoutSeconds: {
          type: "integer",
          minimum: 15,
          maximum: 600,
          description: "Maximum wait time in seconds (15-600; defaults to 300s for video, 180s for image)",
        },
        browserType: {
          type: "string",
          enum: ["auto", "chrome", "edge"],
          description: "Browser binary to launch if autoLaunch triggers",
        },
        profileMode: {
          type: "string",
          enum: ["dedicated", "cdp-only"],
          description: "Profile mode: dedicated or cdp-only",
        },
        cdpPort: {
          type: "integer",
          minimum: 1024,
          maximum: 65535,
          description: "CDP remote debugging port (default 9222)",
        },
        flowUrl: {
          type: "string",
          description: "Google Flow URL (default https://flow.google.com/)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        about: "Generate a 2D pixel art character sprite via Google Flow",
        input: {
          prompt: "pixel art knight holding a glowing sword",
          assetType: "sprite",
          aspectRatio: "1:1",
          outputs: 1,
        },
      },
    ],
    async run(input, host) {
      const opts = await resolveBrowserOptions(host, input || {});
      const result = await generateFlowAsset({
        host,
        projectFolder: host.project,
        browserOptions: opts,
        input: input || {},
        ensureBrowserLaunched: () =>
          host.call("google_flow_assets_launch", {
            browserType: opts.browserType,
            profileMode: opts.profileMode,
            cdpPort: opts.cdpPort,
            flowUrl: opts.flowUrl,
            skipInspect: true,
          }),
        signal: host.signal,
        onProgress: (msg) => host.progress(msg),
      });
      const paths = result.saved.map((s) => s.path).join(", ");
      return {
        text: `Generated ${result.saved.length} ${result.assetType} asset(s): ${paths}`,
        data: {
          ok: true,
          assetType: result.assetType,
          mode: result.mode,
          finalPrompt: result.finalPrompt,
          saved: result.saved,
        },
        ...(result.extraFiles.length ? { files: result.extraFiles } : {}),
      };
    },
  },
  {
    name: "capture_latest",
    command: ["capture-latest"],
    summary: "Download the latest generated images or videos from the open Google Flow tab",
    description:
      "Recovers or saves the newest visible images/videos from the active Google Flow browser tab directly into the project's output folder.",
    risk: "write",
    scope: "project",
    input: {
      type: "object",
      properties: {
        count: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 4,
          description: "Number of newest media items to download (1-10, default 4)",
        },
        mediaType: {
          type: "string",
          enum: ["all", "image", "video"],
          default: "all",
          description: "Filter captured media kind: all, image, or video",
        },
        outputFolder: {
          type: "string",
          description: "Project-relative folder to save files (default assets/flow)",
        },
        fileNamePrefix: {
          type: "string",
          description: "Optional saved filename prefix",
        },
        extractFrames: {
          type: "boolean",
          default: false,
          description: "For captured videos, extract GIF and PNG frames using ffmpeg if available",
        },
        cdpPort: {
          type: "integer",
          minimum: 1024,
          maximum: 65535,
        },
        flowUrl: {
          type: "string",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        about: "Capture the 2 newest images from the open Google Flow tab",
        input: { count: 2, mediaType: "image" },
      },
    ],
    async run(input, host) {
      const opts = await resolveBrowserOptions(host, input || {});
      const result = await captureLatestFlowMedia({
        host,
        projectFolder: host.project,
        browserOptions: opts,
        input: input || {},
        signal: host.signal,
        onProgress: (msg) => host.progress(msg),
      });
      const paths = result.saved.map((s) => s.path).join(", ");
      return {
        text: `Captured ${result.saved.length} asset(s) from Google Flow: ${paths}`,
        data: { ok: true, saved: result.saved },
        ...(result.extraFiles.length ? { files: result.extraFiles } : {}),
      };
    },
  },
];
