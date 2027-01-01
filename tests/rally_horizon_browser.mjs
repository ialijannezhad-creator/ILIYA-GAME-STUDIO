import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(process.argv[2] || "examples/rally-horizon");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

async function createServer() {
  const server = http.createServer(async (request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
    } catch {
      response.writeHead(400).end("Bad request");
      return;
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.resolve(root, "." + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    try {
      const bytes = await fs.readFile(file);
      response.writeHead(200, {
        "content-type": mime[path.extname(file).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff"
      });
      response.end(bytes);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end("File unavailable");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return { server, url: "http://127.0.0.1:" + address.port + "/" };
}

async function waitForState(page, expected) {
  await page.waitForFunction(
    (state) => window.__IGS_RALLY_TEST__?.snapshot().state === state,
    expected,
    { timeout: 10000 }
  );
}

const { server, url } = await createServer();
let browser;
const failures = [];
try {
  browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl"]
  });

  const browserContext = await browser.newContext({
    viewport: { width: 1365, height: 768 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1
  });
  const desktop = await browserContext.newPage();
  desktop.on("pageerror", (error) => failures.push("desktop pageerror: " + error.message));
  desktop.on("console", (message) => {
    if (message.type() === "error") failures.push("desktop console: " + message.text());
  });
  const response = await desktop.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  assert.equal(response?.status(), 200, "desktop game entry should load");
  await desktop.waitForFunction(() => window.__IGS_RALLY_TEST__?.ready === true, null, { timeout: 20000 });
  const initialProfile = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(initialProfile.state, "ready");
  assert.equal(initialProfile.coins, 180, "new profiles should receive starter credits");
  assert.equal(initialProfile.quality, "ultra", "desktop should default to the high-fidelity preset");
  assert.equal(initialProfile.postProcessing, true, "desktop should enable bloom and motion blur post-processing");
  assert.equal(initialProfile.dynamicShadows, true, "directional shadow lighting should be enabled");
  assert.equal(initialProfile.shadowMapSize, 2048, "ultra preset should use high-resolution dynamic shadows");
  assert.equal(initialProfile.animatedWheels, true, "vehicle should expose four animated wheel rigs");
  assert.ok(initialProfile.modelParts > 35, "vehicle should be assembled from detailed 3D mesh parts");
  assert.equal(initialProfile.vehicleModel, "trailfox");
  await desktop.locator("#igs-quality").click();
  assert.equal((await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "performance");
  await desktop.locator("#igs-quality").click();
  assert.equal((await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "balanced");
  await desktop.locator("#igs-quality").click();
  assert.equal((await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "ultra");
  assert.equal(await desktop.locator("#vehicle-options [data-vehicle]").count(), 3, "garage should show three vehicles");
  assert.equal(await desktop.locator("#track-options [data-track]").count(), 3, "championship should show three routes");
  assert.equal(await desktop.locator('[data-track="redstone-canyon"]').isDisabled(), true, "later routes should start locked");

  await desktop.locator('[data-vehicle="dust-runner"]').click();
  let garageProfile = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(garageProfile.selectedVehicle, "dust-runner", "purchased vehicle should be selected");
  assert.equal(garageProfile.coins, 20, "vehicle purchase should deduct credits");
  await desktop.locator('[data-vehicle="trailfox"]').click();

  await desktop.locator("#igs-start").click();
  await waitForState(desktop, "running");
  await desktop.evaluate(() => window.__IGS_RALLY_TEST__.finishStage());
  await waitForState(desktop, "finished");
  let careerProfile = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(careerProfile.coins, 70, "finishing Highland should award the stage credits");
  assert.ok(careerProfile.unlockedTracks.includes("redstone-canyon"), "finishing Highland should unlock Redstone Canyon");
  assert.equal(await desktop.locator('[data-track="redstone-canyon"]').isDisabled(), false);

  await desktop.locator("#igs-next-stage").click();
  await waitForState(desktop, "ready");
  assert.equal((await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().selectedTrack)), "redstone-canyon");
  await desktop.locator("#igs-start").click();
  await waitForState(desktop, "running");
  await desktop.evaluate(() => window.__IGS_RALLY_TEST__.finishStage());
  await waitForState(desktop, "finished");
  careerProfile = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(careerProfile.coins, 140, "Redstone Canyon should award its larger stage reward");
  assert.ok(careerProfile.unlockedTracks.includes("dune-crossing"), "finishing Redstone Canyon should unlock Dune Crossing");

  await desktop.locator("#igs-next-stage").click();
  await waitForState(desktop, "ready");
  assert.equal((await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().selectedTrack)), "dune-crossing");
  await desktop.reload({ waitUntil: "domcontentloaded" });
  await desktop.waitForFunction(() => window.__IGS_RALLY_TEST__?.ready === true, null, { timeout: 20000 });
  const persistedProfile = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(persistedProfile.coins, 140, "credits should persist after reload");
  assert.equal(persistedProfile.selectedTrack, "dune-crossing", "selected route should persist after reload");
  assert.ok(persistedProfile.ownedVehicles.includes("dust-runner"), "purchased vehicle ownership should persist");
  await desktop.locator('[data-track="highland-run"]').click();

  await desktop.locator("#igs-start").click();
  await waitForState(desktop, "running");
  const startProgress = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().progress);

  await desktop.keyboard.down("ArrowRight");
  await desktop.waitForFunction(
    () => window.__IGS_RALLY_TEST__?.snapshot().laneOffset > 0.35,
    null,
    { timeout: 8000 }
  );
  await desktop.keyboard.up("ArrowRight");
  const steered = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.ok(steered.laneOffset > 0.35, "keyboard steering should change the vehicle lane");
  assert.ok(steered.progress > startProgress, "the rally should advance while running");

  await desktop.locator("#igs-pause").click();
  await waitForState(desktop, "paused");
  const pausedProgress = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().progress);
  await desktop.waitForTimeout(550);
  const stillPausedProgress = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().progress);
  assert.ok(Math.abs(stillPausedProgress - pausedProgress) < 0.02, "progress must stop while paused");

  await desktop.locator("#igs-pause").click();
  await waitForState(desktop, "running");
  await desktop.waitForFunction(
    (previousProgress) => window.__IGS_RALLY_TEST__?.snapshot().progress > previousProgress,
    pausedProgress,
    { timeout: 8000 }
  );
  const resumedProgress = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().progress);
  assert.ok(resumedProgress > pausedProgress, "resume should continue the stage");

  await desktop.locator("#igs-restart").click();
  await waitForState(desktop, "running");
  const restarted = await desktop.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.ok(restarted.progress < 0.1, "restart should reset stage progress");
  assert.equal(restarted.tokensCollected, 0, "restart should reset collectibles");

  // Reuse the same browser context so the pinned Three.js addons are served from cache.
  // A narrow viewport plus touch-enabled context exercises the phone layout and pointer path.
  const mobile = await browserContext.newPage();
  await mobile.setViewportSize({ width: 360, height: 800 });
  await mobile.bringToFront();
  mobile.on("pageerror", (error) => failures.push("mobile pageerror: " + error.message));
  mobile.on("console", (message) => {
    if (message.type() === "error") failures.push("mobile console: " + message.text());
  });
  const mobileResponse = await mobile.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  assert.equal(mobileResponse?.status(), 200, "mobile game entry should load");
  await mobile.waitForFunction(() => window.__IGS_RALLY_TEST__?.ready === true, null, { timeout: 20000 });
  const mobileGraphics = await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.equal(mobileGraphics.quality, "balanced", "mobile should start with a balanced graphics preset");
  assert.equal(mobileGraphics.animatedWheels, true, "mobile model should also have animated wheel rigs");
  assert.equal(mobileGraphics.shadowMapSize, 1024, "mobile balanced preset should use a reduced shadow map");
  await mobile.locator("#igs-quality").click();
  assert.equal((await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "ultra");
  await mobile.locator("#igs-quality").click();
  assert.equal((await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "performance");
  await mobile.locator("#igs-quality").click();
  assert.equal((await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot().quality)), "balanced");
  assert.ok(await mobile.locator("#touch-left").isVisible(), "left touch control should be visible");
  assert.ok(await mobile.locator("#touch-right").isVisible(), "right touch control should be visible");
  assert.ok(await mobile.locator("#touch-gas").isVisible(), "gas pedal should be visible");

  await mobile.bringToFront();
  await mobile.locator("#igs-start").click();
  await waitForState(mobile, "running");
  await mobile.locator("#touch-right").dispatchEvent("pointerdown", {
    pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true
  });
  await mobile.waitForFunction(
    () => {
      const snapshot = window.__IGS_RALLY_TEST__?.snapshot();
      return snapshot?.state === "running" && snapshot.touchInput?.right === true;
    },
    null,
    { timeout: 5000 }
  );
  // Some headless mobile emulators throttle requestAnimationFrame in secondary pages.
  // Step the exact same production updateGame loop deterministically after the real pointer event.
  await mobile.evaluate(() => {
    for (let frame = 0; frame < 8; frame += 1) {
      window.__IGS_RALLY_TEST__.stepFrame(1 / 30);
    }
  });
  const touchSteered = await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.ok(touchSteered.laneOffset > 0.2, "touch steering should change the vehicle lane");
  await mobile.locator("#touch-right").dispatchEvent("pointerup", {
    pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true
  });
  const mobileState = await mobile.evaluate(() => window.__IGS_RALLY_TEST__.snapshot());
  assert.ok(mobileState.laneOffset > 0.2, "touch steering should change the vehicle lane");
  assert.ok(mobileState.progress > 0, "mobile race should advance");

  await fs.mkdir(path.resolve("artifacts"), { recursive: true });
  await mobile.screenshot({ path: path.resolve("artifacts/rally-horizon-mobile.png"), fullPage: true });
  assert.deepEqual(failures, [], "browser should not emit page or console errors");
  console.log("Rally Horizon browser smoke passed:");
  console.log("- Detailed 3D mesh vehicle, animated wheel rigs and garage showroom");
  console.log("- Ultra / balanced / performance graphics presets, dynamic shadows and post-processing");
  console.log("- Three vehicle garage, coin purchase and saved ownership");
  console.log("- Three-stage championship, stage rewards, route unlocks and saved career progress");
  console.log("- Desktop start, steering, pause, resume and restart");
  console.log("- Mobile layout, touch steering and active gameplay");
  console.log("- No uncaught page or console errors");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
