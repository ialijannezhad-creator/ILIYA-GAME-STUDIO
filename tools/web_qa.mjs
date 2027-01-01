#!/usr/bin/env node
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const DEFAULTS = {
  entry: "index.html",
  expectedTitleContains: "",
  requireCanvas: false,
  requiredSelectors: [],
  viewports: [
    { name: "mobile", width: 360, height: 800, isMobile: true, hasTouch: true },
    { name: "desktop", width: 1365, height: 768 }
  ],
  settleMs: 1000,
  pageLoadTimeoutMs: 20000,
  actions: [],
  ignoredConsolePatterns: [],
  ignoredRequestPatterns: [],
  failOnRequestFailure: false,
  capturePerformance: true,
  performanceSampleMs: 2500,
  performanceWarningFps: 30
};
const MIME = {
  ".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
  ".json":"application/json; charset=utf-8",".png":"image/png",
  ".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",
  ".svg":"image/svg+xml",".wasm":"application/wasm",".glb":"model/gltf-binary",
  ".gltf":"model/gltf+json",".mp3":"audio/mpeg",".ogg":"audio/ogg",
  ".wav":"audio/wav",".mp4":"video/mp4",".webm":"video/webm",
  ".woff":"font/woff",".woff2":"font/woff2",".ico":"image/x-icon"
};

export function parseArgs(argv) {
  const out = { project: process.cwd(), config: "igs.webqa.json", output: "artifacts/igs-web-qa", url: "", port: 0, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") { out.help = true; continue; }
    if (!["--project","--config","--output","--url","--port"].includes(arg)) throw new Error("Unknown argument: " + arg);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error("Missing value for " + arg);
    const key = arg.slice(2);
    out[key] = key === "port" ? Number(value) : value;
  }
  if (!Number.isInteger(out.port) || out.port < 0 || out.port > 65535) throw new Error("--port must be 0 or 1–65535.");
  return out;
}

export function validateConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("QA config must be a JSON object.");
  const c = { ...DEFAULTS, ...raw };
  if (typeof c.entry !== "string" || !c.entry.trim() || path.isAbsolute(c.entry) || c.entry.split(/[\\/]/).includes("..")) {
    throw new Error("'entry' must be a non-empty relative path inside the project.");
  }
  if (!Array.isArray(c.viewports) || !c.viewports.length) throw new Error("'viewports' must be a non-empty array.");
  for (const [i,v] of c.viewports.entries()) {
    if (!v || typeof v.name !== "string" || !Number.isInteger(v.width) || !Number.isInteger(v.height) || v.width < 1 || v.height < 1) {
      throw new Error("Invalid viewport at index " + i + ".");
    }
  }
  for (const key of ["requiredSelectors","actions","ignoredConsolePatterns","ignoredRequestPatterns"]) {
    if (!Array.isArray(c[key])) throw new Error("'" + key + "' must be an array.");
  }
  if (!Number.isFinite(c.settleMs) || c.settleMs < 0 || c.settleMs > 60000) throw new Error("'settleMs' must be between 0 and 60000.");
  if (!Number.isFinite(c.pageLoadTimeoutMs) || c.pageLoadTimeoutMs < 1000 || c.pageLoadTimeoutMs > 120000) throw new Error("'pageLoadTimeoutMs' must be 1000–120000.");
  for (const action of c.actions) {
    if (!action || typeof action.selector !== "string" || !action.selector.trim()) throw new Error("Every action needs a CSS selector.");
  }
  if (typeof c.capturePerformance !== "boolean") throw new Error("'capturePerformance' must be boolean.");
  if (!Number.isFinite(c.performanceSampleMs) || c.performanceSampleMs < 500 || c.performanceSampleMs > 30000) throw new Error("'performanceSampleMs' must be between 500 and 30000.");
  if (!Number.isFinite(c.performanceWarningFps) || c.performanceWarningFps < 1 || c.performanceWarningFps > 240) throw new Error("'performanceWarningFps' must be between 1 and 240.");
  return c;
}

export function matchesIgnored(value, patterns = []) {
  return patterns.some((pattern) => {
    try { return new RegExp(pattern, "i").test(value); } catch { return false; }
  });
}

export function createStaticServer(projectRoot, port = 0) {
  const root = path.resolve(projectRoot);
  const server = http.createServer(async (req,res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname); }
    catch { res.writeHead(400); res.end("Bad request"); return; }
    if (pathname.endsWith("/")) pathname += "index.html";
    const clean = pathname.replace(/^\/+/, "");
    const file = path.resolve(root, clean);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
    try {
      const bytes = await fs.readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control":"no-store", "x-content-type-options":"nosniff" });
      res.end(bytes);
    } catch (e) {
      const code = e && e.code === "ENOENT" ? 404 : 500;
      res.writeHead(code, { "content-type":"text/plain; charset=utf-8" });
      res.end(code === 404 ? "Not found" : "Server error");
    }
  });
  return new Promise((resolve,reject) => {
    server.once("error",reject);
    server.listen(port,"127.0.0.1",() => {
      const address = server.address();
      resolve({ server, url:"http://127.0.0.1:" + address.port + "/", close:() => new Promise((done,fail) => server.close(e => e ? fail(e) : done())) });
    });
  });
}

function finding(report, level, code, message, viewport = "") {
  report.findings.push({ level, code, message, viewport });
}
function makeMarkdown(report) {
  const count = (level) => report.findings.filter(x => x.level === level).length;
  const rows = [
    "# ILIYA GAME STUDIO — Browser QA Report",
    "",
    "- Started: " + report.startedAt,
    "- Target: " + report.target,
    "- Entry: " + report.entry,
    "- Result: **" + (count("error") ? "FAILED" : "PASSED") + "**",
    "- Errors: " + count("error") + " | Warnings: " + count("warning") + " | Info: " + count("info"),
    "- Viewports: " + report.viewports.map(v => v.name + " (" + v.width + "×" + v.height + ")").join(", "),
    "",
    "> Browser smoke tests do not prove game balance, visual quality, native-device performance, or correctness of every gameplay system.",
    "",
    "## Performance samples",
    ...((report.performance || []).map(p => "- **" + p.viewport + "**: " + (p.averageFps === null ? "FPS unavailable" : p.averageFps.toFixed(1) + " FPS") + ", mean " + (p.meanFrameTimeMs === null ? "n/a" : p.meanFrameTimeMs.toFixed(2) + " ms/frame") + ", p95 " + (p.p95FrameTimeMs === null ? "n/a" : p.p95FrameTimeMs.toFixed(2) + " ms") + ", long tasks " + p.longTaskCount)),
    "",
    "## Findings"
  ];
  if (!report.findings.length) rows.push("- No findings.");
  for (const item of report.findings) rows.push("- **" + item.level.toUpperCase() + " · " + item.code + "**" + (item.viewport ? " (" + item.viewport + ")" : "") + ": " + item.message);
  rows.push("", "## Screenshots");
  if (!report.screenshots.length) rows.push("- No screenshots captured.");
  for (const item of report.screenshots) rows.push("- " + item);
  return rows.join("\n") + "\n";
}

async function collectPerformance(page, sampleMs) {
  return page.evaluate(async (durationMs) => {
    const frameTimes = [];
    let firstFrame = 0;
    let previousFrame = 0;
    let longTaskCount = 0;
    let longTaskDurationMs = 0;
    let observer = null;

    try {
      if ("PerformanceObserver" in window) {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            longTaskCount += 1;
            longTaskDurationMs += entry.duration;
          }
        });
        observer.observe({ type: "longtask", buffered: true });
      }
    } catch {
      observer = null;
    }

    await new Promise((resolve) => {
      const tick = (timestamp) => {
        if (!firstFrame) {
          firstFrame = timestamp;
          previousFrame = timestamp;
        } else {
          frameTimes.push(timestamp - previousFrame);
          previousFrame = timestamp;
        }
        if (timestamp - firstFrame >= durationMs) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    if (observer) observer.disconnect();
    const elapsedMs = Math.max(1, previousFrame - firstFrame);
    const sorted = [...frameTimes].sort((a, b) => a - b);
    const percentile = (p) => sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]
      : null;
    const meanFrameTimeMs = frameTimes.length
      ? frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length
      : null;
    const resources = performance.getEntriesByType("resource");
    const navigation = performance.getEntriesByType("navigation")[0] || null;
    const navTiming = navigation ? {
      dnsMs: navigation.domainLookupEnd - navigation.domainLookupStart,
      tcpMs: navigation.connectEnd - navigation.connectStart,
      responseMs: navigation.responseStart - navigation.requestStart,
      domContentLoadedMs: navigation.domContentLoadedEventEnd,
      loadEventMs: navigation.loadEventEnd
    } : null;

    return {
      sampleDurationMs: elapsedMs,
      frameCount: frameTimes.length,
      averageFps: frameTimes.length ? frameTimes.length * 1000 / elapsedMs : null,
      meanFrameTimeMs,
      p95FrameTimeMs: percentile(0.95),
      maxFrameTimeMs: sorted.length ? sorted[sorted.length - 1] : null,
      framesOver50ms: frameTimes.filter((value) => value > 50).length,
      framesOver100ms: frameTimes.filter((value) => value > 100).length,
      longTaskCount,
      longTaskDurationMs,
      resourceCount: resources.length,
      transferSizeBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
      navigation: navTiming
    };
  }, sampleMs);
}

async function runQA(args) {
  let chromium;
  try { ({ chromium } = await import("playwright")); }
  catch { throw new Error("Playwright is required. Install it with: npm install --no-save playwright && npx playwright install chromium"); }

  const root = path.resolve(args.project);
  const configFile = path.resolve(root,args.config);
  const config = validateConfig(JSON.parse(await fs.readFile(configFile,"utf8")));
  const entryFile = path.resolve(root,config.entry);
  if (entryFile !== root && !entryFile.startsWith(root + path.sep)) throw new Error("Entry path escapes the project directory.");
  await fs.access(entryFile);

  const output = path.resolve(root,args.output);
  await fs.mkdir(output,{recursive:true});
  let server = null;
  let baseURL = args.url;
  if (!baseURL) { server = await createStaticServer(root,args.port); baseURL = server.url; }
  const target = new URL(config.entry.replaceAll("\\","/"),baseURL.endsWith("/") ? baseURL : baseURL + "/").href;
  const report = { startedAt:new Date().toISOString(), target, entry:config.entry, viewports:config.viewports, findings:[], screenshots:[], performance:[] };
  let browser = null;

  try {
    browser = await chromium.launch({headless:true});
    for (const viewport of config.viewports) {
      const context = await browser.newContext({
        viewport:{width:viewport.width,height:viewport.height},
        deviceScaleFactor:viewport.deviceScaleFactor || 1,
        isMobile:Boolean(viewport.isMobile),
        hasTouch:Boolean(viewport.hasTouch)
      });
      const page = await context.newPage();
      page.setDefaultTimeout(config.pageLoadTimeoutMs);
      page.on("console",msg => {
        if (msg.type() === "error" && !matchesIgnored(msg.text(),config.ignoredConsolePatterns)) finding(report,"error","BROWSER_CONSOLE",msg.text(),viewport.name);
      });
      page.on("pageerror",err => finding(report,"error","UNCAUGHT_EXCEPTION",err.message || String(err),viewport.name));
      page.on("requestfailed",req => {
        const msg = req.url() + " — " + (req.failure()?.errorText || "request failed");
        if (!matchesIgnored(msg,config.ignoredRequestPatterns)) finding(report,config.failOnRequestFailure ? "error" : "warning","REQUEST_FAILED",msg,viewport.name);
      });
      page.on("response",res => {
        if (res.status() >= 400) {
          const msg = res.status() + " " + res.url();
          if (!matchesIgnored(msg,config.ignoredRequestPatterns)) finding(report,"error","HTTP_ERROR",msg,viewport.name);
        }
      });

      try {
        const response = await page.goto(target,{waitUntil:"domcontentloaded",timeout:config.pageLoadTimeoutMs});
        if (!response) finding(report,"warning","NO_MAIN_RESPONSE","No main-document response was exposed.",viewport.name);
        if (response && response.status() >= 400) finding(report,"error","ENTRY_HTTP_ERROR","Entry returned HTTP " + response.status(),viewport.name);
        if (config.settleMs) await page.waitForTimeout(config.settleMs);

        if (config.capturePerformance) {
          const metrics = await collectPerformance(page, config.performanceSampleMs);
          report.performance.push({ viewport: viewport.name, ...metrics });
          if (metrics.averageFps !== null && metrics.averageFps < config.performanceWarningFps) {
            finding(report, "warning", "LOW_BROWSER_FPS", "Measured browser FPS " + metrics.averageFps.toFixed(1) + " is below configured warning threshold " + config.performanceWarningFps + ".", viewport.name);
          }
          if (metrics.framesOver50ms > 0) {
            finding(report, "warning", "LONG_FRAME_TIMES", metrics.framesOver50ms + " frame(s) exceeded 50 ms in the sample.", viewport.name);
          }
        }

        const title = await page.title();
        if (!title.trim()) finding(report,"warning","EMPTY_TITLE","Document title is empty.",viewport.name);
        if (config.expectedTitleContains && !title.includes(config.expectedTitleContains)) {
          finding(report,"error","TITLE_MISMATCH","Expected title to contain " + JSON.stringify(config.expectedTitleContains) + "; got " + JSON.stringify(title),viewport.name);
        }

        for (const selector of config.requiredSelectors) {
          const visible = await page.locator(selector).first().isVisible().catch(() => false);
          if (!visible) finding(report,"error","REQUIRED_SELECTOR_MISSING","Required visible selector not found: " + selector,viewport.name);
        }

        if (config.requireCanvas) {
          const count = await page.locator("canvas").count();
          if (!count) finding(report,"error","CANVAS_MISSING","No canvas element was found.",viewport.name);
          else {
            const dimensions = await page.locator("canvas").first().evaluate(el => {
              const r = el.getBoundingClientRect();
              return {width:r.width,height:r.height,bufferWidth:el.width,bufferHeight:el.height};
            });
            if (dimensions.width < 2 || dimensions.height < 2 || dimensions.bufferWidth < 2 || dimensions.bufferHeight < 2) {
              finding(report,"error","CANVAS_ZERO_SIZE","Canvas has zero or negligible dimensions: " + JSON.stringify(dimensions),viewport.name);
            }
          }
        }

        const screenshotName = viewport.name.replace(/[^a-z0-9_-]+/gi,"_") + ".png";
        const screenshotPath = path.join(output,screenshotName);
        await page.screenshot({path:screenshotPath,fullPage:true,animations:"disabled"});
        report.screenshots.push(path.relative(root,screenshotPath).split(path.sep).join("/"));

        for (const action of config.actions) {
          try {
            const button = page.locator(action.selector).first();
            await button.waitFor({state:"visible",timeout:5000});
            await button.click();
            if (action.expectVisible) await page.locator(action.expectVisible).first().waitFor({state:"visible",timeout:5000});
            finding(report,"info","ACTION_PASSED","Clicked " + action.selector + (action.expectVisible ? " and observed " + action.expectVisible : ""),viewport.name);
          } catch (e) {
            finding(report,"error","ACTION_FAILED",(action.name || action.selector) + ": " + (e.message || String(e)),viewport.name);
          }
        }
      } catch (e) {
        finding(report,"error","NAVIGATION_OR_CHECK_FAILED",e.message || String(e),viewport.name);
      } finally {
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
  }

  await fs.writeFile(path.join(output,"report.json"),JSON.stringify(report,null,2) + "\n","utf8");
  await fs.writeFile(path.join(output,"report.md"),makeMarkdown(report),"utf8");
  console.log(makeMarkdown(report));
  console.log("Reports saved in: " + output);
  return report.findings.some(x => x.level === "error") ? 1 : 0;
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      console.log("Usage: node tools/web_qa.mjs [--project DIR] [--config FILE] [--output DIR] [--url URL] [--port PORT]");
      console.log("See tools/WEB_QA.md. Playwright is required.");
      return 0;
    }
    return await runQA(args);
  } catch (e) {
    console.error("IGS Web QA: " + (e.message || String(e)));
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
