#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";

export const PROFILES = {
  mobile: { textureSize: 1024, compression: "meshopt", textureFormat: "webp" },
  balanced: { textureSize: 2048, compression: "meshopt", textureFormat: "webp" },
  quality: { textureSize: 4096, compression: "none", textureFormat: "auto" }
};

const SUPPORTED = new Set([".glb", ".gltf"]);

export function parseArgs(argv) {
  const options = {
    mode: "optimize", input: "", output: "", profile: "mobile",
    textureSize: null, compression: null, textureFormat: null,
    lodRatios: [0.75, 0.5, 0.25], simplifyError: 0.001,
    allowAnimatedLod: false, overwrite: false, dryRun: false,
    cli: process.env.GLTF_TRANSFORM_BIN || "gltf-transform", help: false
  };
  const valueFlags = new Set([
    "--mode", "--input", "--output", "--profile", "--texture-size",
    "--compression", "--texture-format", "--lod-ratios", "--simplify-error", "--cli", "--report"
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") { options.help = true; continue; }
    if (arg === "--overwrite") { options.overwrite = true; continue; }
    if (arg === "--dry-run") { options.dryRun = true; continue; }
    if (arg === "--allow-animated-lod") { options.allowAnimatedLod = true; continue; }
    if (!valueFlags.has(arg)) throw new Error("Unknown argument: " + arg);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error("Missing value for " + arg);
    switch (arg) {
      case "--mode": options.mode = value; break;
      case "--input": options.input = value; break;
      case "--output": options.output = value; break;
      case "--profile": options.profile = value; break;
      case "--texture-size": options.textureSize = Number(value); break;
      case "--compression": options.compression = value; break;
      case "--texture-format": options.textureFormat = value; break;
      case "--lod-ratios": options.lodRatios = value.split(",").map(Number); break;
      case "--simplify-error": options.simplifyError = Number(value); break;
      case "--cli": options.cli = value; break;
      case "--report": options.report = value; break;
    }
  }
  return options;
}

export function resolveOptimizeSettings(options) {
  const profile = PROFILES[options.profile];
  if (!profile) throw new Error("Profile must be mobile, balanced, or quality.");
  const settings = {
    textureSize: options.textureSize ?? profile.textureSize,
    compression: options.compression ?? profile.compression,
    textureFormat: options.textureFormat ?? profile.textureFormat
  };
  if (!Number.isInteger(settings.textureSize) || settings.textureSize < 128 || settings.textureSize > 8192) {
    throw new Error("--texture-size must be an integer from 128 to 8192.");
  }
  if (!["none", "meshopt", "draco", "quantize"].includes(settings.compression)) {
    throw new Error("--compression must be none, meshopt, draco, or quantize.");
  }
  if (!["none", "auto", "webp", "avif"].includes(settings.textureFormat)) {
    throw new Error("--texture-format must be none, auto, webp, or avif.");
  }
  return settings;
}

export function buildOptimizeArgs(input, output, settings) {
  return [
    "optimize", input, output,
    "--instance", "false",
    "--palette", "false",
    "--flatten", "false",
    "--join", "false",
    "--simplify", "false",
    "--prune", "true",
    "--compress", settings.compression === "none" ? "false" : settings.compression,
    "--texture-compress", settings.textureFormat === "none" ? "false" : settings.textureFormat,
    "--texture-size", String(settings.textureSize)
  ];
}

export function validateInputOutput(input, output) {
  const inputPath = path.resolve(input);
  const outputPath = path.resolve(output);
  if (inputPath === outputPath) throw new Error("Input and output must be different. Original assets are never overwritten in place.");
  if (!SUPPORTED.has(path.extname(inputPath).toLowerCase())) throw new Error("Input must be a .glb or .gltf file.");
  if (path.extname(outputPath).toLowerCase() !== ".glb") throw new Error("Output must be a .glb file so external buffers and textures are packed into a single portable asset.");
  return { inputPath, outputPath };
}

export function parseAssetFeatures(buffer, extension) {
  let document;
  if (extension.toLowerCase() === ".glb" || buffer.subarray(0, 4).toString("ascii") === "glTF") {
    if (buffer.length < 20 || buffer.subarray(0, 4).toString("ascii") !== "glTF") {
      throw new Error("Invalid or truncated GLB header.");
    }
    const version = buffer.readUInt32LE(4);
    const declaredLength = buffer.readUInt32LE(8);
    if (version !== 2 || declaredLength !== buffer.length) throw new Error("Only well-formed GLB 2.0 files are supported for LOD safety checks.");
    let offset = 12;
    let jsonChunk = null;
    while (offset + 8 <= buffer.length) {
      const length = buffer.readUInt32LE(offset);
      const type = buffer.readUInt32LE(offset + 4);
      offset += 8;
      if (offset + length > buffer.length) throw new Error("GLB chunk extends beyond the file.");
      if (type === 0x4E4F534A && jsonChunk === null) jsonChunk = buffer.subarray(offset, offset + length);
      offset += length;
    }
    if (!jsonChunk) throw new Error("GLB JSON chunk is missing.");
    document = JSON.parse(jsonChunk.toString("utf8").replace(/[\u0000 ]+$/g, ""));
  } else {
    document = JSON.parse(buffer.toString("utf8"));
  }
  const animations = Array.isArray(document.animations) ? document.animations.length : 0;
  const skins = Array.isArray(document.skins) ? document.skins.length : 0;
  let morphTargets = 0;
  for (const mesh of document.meshes || []) {
    for (const primitive of mesh.primitives || []) morphTargets += Array.isArray(primitive.targets) ? primitive.targets.length : 0;
  }
  return { animations, skins, morphTargets };
}

export function validateLodFeatures(features, allowAnimated = false) {
  const protectedFeatures = features.animations || features.skins || features.morphTargets;
  if (protectedFeatures && !allowAnimated) {
    throw new Error("This asset contains animation, skinning, or morph targets. LOD simplification is blocked by default; inspect a copy and explicitly pass --allow-animated-lod only after confirming your runtime/asset pipeline supports it.");
  }
  return true;
}

export function buildLodArgs(input, output, ratio, error) {
  return ["simplify", input, output, "--ratio", String(ratio), "--error", String(error)];
}

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], shell: false });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => reject(new Error("Could not start '" + command + "': " + error.message)));
    child.on("close", (code) => {
      if (code !== 0) {
        const detail = (stderr || stdout).trim().slice(-5000);
        reject(new Error("'" + command + "' exited with code " + code + (detail ? ": " + detail : "")));
      } else resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function tempPathFor(outputPath) {
  const extension = path.extname(outputPath);
  const stem = outputPath.slice(0, -extension.length);
  return stem + ".igs-tmp-" + process.pid + "-" + Date.now() + extension;
}

async function assertAvailable(outputPath, overwrite) {
  if (overwrite) return;
  try {
    await fs.access(outputPath);
    throw new Error("Output already exists: " + outputPath + ". Use --overwrite to replace it.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function commitOutput(tempPath, outputPath, overwrite) {
  if (!overwrite) {
    try { await fs.access(outputPath); throw new Error("Output already exists. Use --overwrite to replace it."); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  if (overwrite) await fs.rm(outputPath, { force: true });
  await fs.rename(tempPath, outputPath);
}

function sizeDelta(before, after) {
  const saved = before > 0 ? ((before - after) / before) * 100 : 0;
  return { inputBytes: before, outputBytes: after, bytesSaved: before - after, percentSaved: Number(saved.toFixed(2)) };
}

async function writeJson(reportPath, data) {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

async function optimize(options) {
  const { inputPath, outputPath } = validateInputOutput(options.input, options.output);
  const inputStat = await fs.stat(inputPath);
  if (!inputStat.isFile()) throw new Error("Input must be a file.");
  const settings = resolveOptimizeSettings(options);
  const temporary = tempPathFor(outputPath);
  const args = buildOptimizeArgs(inputPath, temporary, settings);
  const reportPath = path.resolve(options.report || outputPath + ".igs-optimization.json");
  if (options.dryRun) {
    return { mode: "optimize", profile: options.profile, input: inputPath, output: outputPath, settings, command: options.cli + " " + args.map((x) => JSON.stringify(x)).join(" "), dryRun: true };
  }
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await assertAvailable(outputPath, options.overwrite);
  await assertAvailable(reportPath, options.overwrite);
  try {
    const version = await runCommand(options.cli, ["--version"]);
    const run = await runCommand(options.cli, args);
    await runCommand(options.cli, ["validate", temporary]);
    const outputStat = await fs.stat(temporary);
    if (!outputStat.isFile() || outputStat.size === 0) throw new Error("Optimizer produced an empty output.");
    await commitOutput(temporary, outputPath, options.overwrite);
    const delta = sizeDelta(inputStat.size, outputStat.size);
    const report = {
      tool: "IGS Asset Optimizer", version: "1.0.0", engine: "glTF Transform CLI",
      cliVersion: version.stdout || version.stderr, profile: options.profile,
      input: inputPath, output: outputPath, settings, result: delta,
      validation: "passed", command: [options.cli, ...args],
      notes: [
        "Scene flattening, mesh joining, instancing, palette merging, and lossy mesh simplification are disabled by default to protect node hierarchy and animation behavior.",
        "Meshopt/Draco/quantization require compatible decoder support in the target runtime when used.",
        "WebP/AVIF mainly reduce transfer and package size; they do not guarantee lower decoded GPU texture memory."
      ],
      optimizerOutput: run.stdout.slice(-8000)
    };
    await writeJson(reportPath, report);
    return report;
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

async function generateLods(options) {
  const inputPath = path.resolve(options.input);
  const extension = path.extname(inputPath).toLowerCase();
  if (!SUPPORTED.has(extension)) throw new Error("LOD input must be a .glb or .gltf file.");
  const inputStat = await fs.stat(inputPath);
  if (!inputStat.isFile()) throw new Error("Input must be a file.");
  const features = parseAssetFeatures(await fs.readFile(inputPath), extension);
  validateLodFeatures(features, options.allowAnimatedLod);
  if (!options.lodRatios.length || options.lodRatios.some((ratio) => !Number.isFinite(ratio) || ratio <= 0 || ratio >= 1)) {
    throw new Error("LOD ratios must be comma-separated numbers greater than 0 and less than 1 (for example 0.75,0.5,0.25).");
  }
  if (new Set(options.lodRatios).size !== options.lodRatios.length) throw new Error("LOD ratios must be unique.");
  if (new Set(options.lodRatios.map((ratio) => Math.round(ratio * 100))).size !== options.lodRatios.length) {
    throw new Error("LOD ratios must produce different integer percentage filenames.");
  }
  const outputDir = path.resolve(options.output);
  if (!options.dryRun) await fs.mkdir(outputDir, { recursive: true });
  const stem = path.basename(inputPath, extension);
  const report = {
    tool: "IGS LOD Generator", version: "1.0.0", input: inputPath,
    assetFeatures: features, outputs: [],
    warning: "LOD files are independent simplified variants. Runtime distance-based switching, cross-fading, collision variants, and visual silhouette checks are not generated."
  };
  const targets = options.lodRatios.map((ratio) => {
    const percent = Math.round(ratio * 100);
    return { ratio, outputPath: path.join(outputDir, stem + ".lod-" + percent + ".glb") };
  });
  if (!options.dryRun) {
    for (const target of targets) await assertAvailable(target.outputPath, options.overwrite);
    await assertAvailable(path.join(outputDir, "igs-lod-report.json"), options.overwrite);
  }
  for (const target of targets) {
    const ratio = target.ratio;
    const outputPath = target.outputPath;
    const temp = tempPathFor(outputPath);
    const args = buildLodArgs(inputPath, temp, ratio, options.simplifyError);
    if (options.dryRun) {
      report.outputs.push({ output: outputPath, ratio, command: options.cli + " " + args.map((x) => JSON.stringify(x)).join(" "), dryRun: true });
      continue;
    }
    try {
      await runCommand(options.cli, args);
      await runCommand(options.cli, ["validate", temp]);
      const outputStat = await fs.stat(temp);
      if (!outputStat.size) throw new Error("LOD command produced an empty file.");
      await commitOutput(temp, outputPath, options.overwrite);
      report.outputs.push({ output: outputPath, ratio, ...sizeDelta(inputStat.size, outputStat.size), validation: "passed" });
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => {});
      throw error;
    }
  }
  if (!options.dryRun) await writeJson(path.join(outputDir, "igs-lod-report.json"), report);
  return report;
}

function help() {
  return [
    "IGS Asset Optimizer — GLB/glTF optimization workflow",
    "",
    "Optimize (output is a single-file GLB):",
    "  node tools/asset_optimizer.mjs --mode optimize --input model.glb --output build/model.mobile.glb --profile mobile",
    "  node tools/asset_optimizer.mjs --mode optimize --input model.glb --output build/model.glb --profile balanced --overwrite",
    "",
    "Generate separate LOD variants (static assets only by default):",
    "  node tools/asset_optimizer.mjs --mode lod --input prop.glb --output build/lods --lod-ratios 0.75,0.5,0.25",
    "",
    "Profiles: mobile (1024 px textures, Meshopt, WebP), balanced (2048 px, Meshopt, WebP), quality (4096 px, no geometry compression, auto texture handling).",
    "Options: --texture-size N --compression none|meshopt|draco|quantize --texture-format none|auto|webp|avif",
    "Safety: input and output must differ; existing outputs require --overwrite; aggressive geometry simplification is only exposed by the explicit LOD mode.",
    "LOD safety: animated/skinned/morph-target assets are blocked unless --allow-animated-lod is explicitly passed.",
    "Requires @gltf-transform/cli. Install with: npm install --global @gltf-transform/cli",
    "Use --dry-run to print commands without running them."
  ].join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) { console.log(help()); return 0; }
  if (!options.input) throw new Error("--input is required.");
  if (!options.output) throw new Error("--output is required.");
  if (!["optimize", "lod"].includes(options.mode)) throw new Error("--mode must be optimize or lod.");
  if (!Number.isFinite(options.simplifyError) || options.simplifyError <= 0) throw new Error("--simplify-error must be greater than 0.");
  if (options.mode === "optimize") {
    if (!PROFILES[options.profile]) throw new Error("--profile must be mobile, balanced, or quality.");
    const report = await optimize(options);
    console.log(JSON.stringify(report, null, 2));
  } else {
    const report = await generateLods(options);
    console.log(JSON.stringify(report, null, 2));
  }
  return 0;
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  main().then((code) => { process.exitCode = code; }).catch((error) => {
    console.error("IGS Asset Optimizer: " + error.message);
    process.exitCode = 1;
  });
}
