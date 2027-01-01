import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createStaticServer,
  matchesIgnored,
  parseArgs,
  validateConfig
} from "./web_qa.mjs";

test("parseArgs accepts project and port", () => {
  const args = parseArgs(["--project","./game","--port","9001"]);
  assert.equal(args.project,"./game");
  assert.equal(args.port,9001);
});

test("parseArgs rejects unknown flags and invalid ports", () => {
  assert.throws(() => parseArgs(["--mystery"]),/Unknown argument/);
  assert.throws(() => parseArgs(["--port","70000"]),/port/);
});

test("validateConfig merges viewport defaults", () => {
  const config = validateConfig({entry:"index.html"});
  assert.equal(config.entry,"index.html");
  assert.equal(config.viewports.length,2);
});

test("validateConfig rejects paths escaping the project", () => {
  assert.throws(() => validateConfig({entry:"../outside.html"}),/relative path/);
  assert.throws(() => validateConfig({entry:"/absolute.html"}),/relative path/);
});

test("validateConfig rejects malformed viewports and actions", () => {
  assert.throws(() => validateConfig({viewports:[]}),/viewports/);
  assert.throws(() => validateConfig({actions:[{}]}),/selector/);
});

test("matchesIgnored safely handles invalid regular expressions", () => {
  assert.equal(matchesIgnored("WebGL warning",["webgl"]),true);
  assert.equal(matchesIgnored("anything",["["]),false);
});

test("performance metrics are enabled with bounded defaults", () => {
  const config = validateConfig({entry:"index.html"});
  assert.equal(config.capturePerformance,true);
  assert.equal(config.performanceSampleMs,2500);
  assert.equal(config.performanceWarningFps,30);
});

test("performance settings reject unsafe or invalid values", () => {
  assert.throws(() => validateConfig({performanceSampleMs:100}),/performanceSampleMs/);
  assert.throws(() => validateConfig({performanceWarningFps:0}),/performanceWarningFps/);
  assert.throws(() => validateConfig({capturePerformance:"yes"}),/capturePerformance/);
});

test("static server serves a file and blocks traversal", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"igs-webqa-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(path.join(root,"index.html"),"<!doctype html><title>IGS test</title>");
  const server = await createStaticServer(root,0);
  t.after(() => server.close());
  const response = await fetch(server.url);
  assert.equal(response.status,200);
  assert.match(await response.text(),/IGS test/);
  const traversal = await fetch(server.url + "%2e%2e/%2e%2e/etc/passwd");
  assert.ok([403,404].includes(traversal.status));
});
