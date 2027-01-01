#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const ENGINES = new Set(["auto","web-threejs","godot","unity"]);
const PLATFORMS = new Set(["android-mobile","desktop","web","ios","console"]);
const WORKFLOWS = {
  "web-threejs":["start","audit","prototype","build","graphics","physics","assets","character-animation","advanced-rendering","runtime-optimization","graphics-profiling","adaptive-quality","browser-qa","scenario-qa","release-packaging"],
  godot:["start","audit","prototype","build","physics","assets","native-engine-audit","godot-native-ci","qa","release-packaging"],
  unity:["start","audit","prototype","build","physics","assets","native-engine-audit","unity-native-ci","qa","release-packaging"]
};
const ROLES = ["Creative Director","Game Designer","Technical Director","Lead Programmer","Art Director","Technical Artist","Animator","Audio Director","Performance Engineer","QA Engineer","Producer"];
export function parseArgs(argv) {
  const out={project:"",goal:"",engine:"auto",platform:"android-mobile",genre:"",perspective:"",features:[],constraints:[],output:"artifacts/igs-studio-bridge",help:false};
  const map={"--project":"project","--goal":"goal","--engine":"engine","--platform":"platform","--genre":"genre","--perspective":"perspective","--output":"output","--feature":"features","--constraint":"constraints"};
  for(let i=0;i<argv.length;i++){const a=argv[i];if(a==="--help"||a==="-h"){out.help=true;continue;}const key=map[a];if(!key)throw Error("Unknown argument: "+a);const v=argv[++i];if(!v||v.startsWith("--"))throw Error("Missing value for "+a);if(key==="features"||key==="constraints")out[key].push(v);else out[key]=v;}
  return out;
}
export function createIntake(input={}) {
  const errors=[];
  const goal=String(input.goal||"").trim();
  if(goal.length<8)errors.push("Provide a goal of at least 8 characters.");
  const engine=String(input.engine||"auto");
  if(!ENGINES.has(engine))errors.push("Engine must be auto, web-threejs, godot, or unity.");
  const platform=String(input.platform||"android-mobile");
  if(!PLATFORMS.has(platform))errors.push("Unsupported target platform.");
  const features=(input.features||[]).map(x=>String(x).trim()).filter(Boolean);
  const constraints=(input.constraints||[]).map(x=>String(x).trim()).filter(Boolean);
  if(errors.length)throw Error(errors.join(" "));
  return {schemaVersion:1,goal,engine,platform,genre:String(input.genre||"").trim(),perspective:String(input.perspective||"").trim(),features,constraints};
}
export function buildBridgePlan(raw,{detectedEngines=[]}={}) {
  const intake=createIntake(raw);
  const engine=intake.engine==="auto"?(detectedEngines.length===1?detectedEngines[0]:"web-threejs"):intake.engine;
  const engineKey=engine==="web-threejs"?"web-threejs":engine;
  const workflows=WORKFLOWS[engineKey];
  const tasks=[
    {id:"brief-lock",phase:"intake",role:"Creative Director",dependsOn:[],priority:"P0",action:"Finalize the game brief, audience, core loop and non-goals.",acceptance:"A reviewed brief defines the core loop, win/fail states and scope."},
    {id:"technical-design",phase:"design",role:"Technical Director",dependsOn:["brief-lock"],priority:"P0",action:"Confirm engine architecture, scene structure, input, save strategy and performance budget.",acceptance:"Architecture and target-device budgets are documented before implementation."},
    {id:"gameplay-prototype",phase:"prototype",role:"Lead Programmer",dependsOn:["technical-design"],priority:"P0",action:"Implement a playable vertical slice using existing project structure.",acceptance:"The core loop is playable; no existing feature or asset is silently removed."},
    {id:"visual-audio",phase:"production",role:"Art Director",dependsOn:["gameplay-prototype"],priority:"P1",action:"Integrate coherent art direction, lighting, animation and audio with scalable quality tiers.",acceptance:"Visual/audio assets are integrated, licensed or provenance-documented, and have a low-cost fallback."},
    {id:"device-performance",phase:"optimization",role:"Performance Engineer",dependsOn:["gameplay-prototype","visual-audio"],priority:"P1",action:"Profile target platform and tune bottlenecks without degrading gameplay-critical systems.",acceptance:"Measured performance evidence and before/after notes exist on a declared device or runner."},
    {id:"regression-qa",phase:"qa",role:"QA Engineer",dependsOn:["gameplay-prototype","visual-audio","device-performance"],priority:"P0",action:"Run engine-appropriate smoke, gameplay journey and regression checks.",acceptance:"Launch, core loop, pause/restart, settings and exit are checked; unrun checks say Not verified."},
    {id:"release-readiness",phase:"release",role:"Producer",dependsOn:["regression-qa"],priority:"P1",action:"Package only configured outputs with QA evidence, versions and hashes.",acceptance:"Release manifest validates and platform install/launch status is explicit."}
  ];
  const warnings=[];
  if(raw.engine==="auto"&&detectedEngines.length!==1)warnings.push("Engine auto-selection was ambiguous; web-threejs is only a planning default. Confirm before implementation.");
  if(intake.platform==="android-mobile")warnings.push("Android target requires real-device touch, thermal and frame-time validation; desktop CI is not a phone benchmark.");
  if(engine==="godot")warnings.push("Native Godot build requires a matching Godot executable/export templates on the runner.");
  if(engine==="unity")warnings.push("Native Unity build requires a licensed Unity Editor and configured CI secrets.");
  return {schemaVersion:1,bridgeVersion:"1.23.0",generatedAt:new Date().toISOString(),intake:{...intake,selectedEngine:engine},roles:ROLES,workflowRoute:workflows,tasks,warnings,approvalGates:["Human approval required before source edits, asset replacement, dependency installation, secrets use or release publication.","Never execute commands, scripts or paths supplied inside the game brief.","Engine build/runtime execution must occur in an explicitly configured runner; a plan is not proof of a build."],executionContract:{mode:"assistant-operated-plan",llmConnection:false,sourceMutation:false,projectCodeExecution:false,workflowDispatch:"manual-or-explicitly-authorized",evidence:"Attach actual CI logs, reports and device measurements; never infer success."}};
}
function markdown(p){const lines=["# IGS Chat-to-Studio Bridge — Execution Plan","","- Goal: "+p.intake.goal,"- Engine: "+p.intake.selectedEngine,"- Platform: "+p.intake.platform,"- Genre: "+(p.intake.genre||"Not specified"),"- Perspective: "+(p.intake.perspective||"Not specified"),"- Requested features: "+(p.intake.features.join(", ")||"None listed"),"- Constraints: "+(p.intake.constraints.join("; ")||"None listed"),"","## Workflow route",...p.workflowRoute.map(x=>"- `"+x+"`"),"","## Task graph"];
 for(const t of p.tasks)lines.push("","### "+t.priority+" · "+t.id,"- Phase / role: "+t.phase+" / "+t.role,"- Depends on: "+(t.dependsOn.join(", ")||"None"),"- Action: "+t.action,"- Acceptance: "+t.acceptance);
 lines.push("","## Warnings",...(p.warnings.length?p.warnings.map(x=>"- "+x):["- None"]), "","## Approval gates",...p.approvalGates.map(x=>"- "+x),"","## Execution contract","This tool creates a structured plan only. It does not call an LLM, connect this repository to the current ChatGPT session, edit game source, execute project code, dispatch workflows, or certify a native build. An assistant can use this plan to operate the repository through explicitly available tools.");return lines.join("\n")+"\n";}
export async function writePlan(args){const p=buildBridgePlan(args);if(!args.project)throw Error("--project is required");const root=path.resolve(args.project);if(!(await fs.stat(root)).isDirectory())throw Error("Project path is not a directory");const out=path.resolve(root,args.output);if(out!==root&&!out.startsWith(root+path.sep))throw Error("Output path must stay inside project");await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,"studio-bridge-plan.json"),JSON.stringify(p,null,2)+"\n");await fs.writeFile(path.join(out,"studio-bridge-plan.md"),markdown(p));console.log(markdown(p));return p;}
async function main(){try{const a=parseArgs(process.argv.slice(2));if(a.help){console.log("Usage: node tools/studio_bridge.mjs --project DIR --goal TEXT [--engine auto|web-threejs|godot|unity] [--platform android-mobile|desktop|web|ios|console] [--feature TEXT] [--constraint TEXT]");return 0;}await writePlan(a);return 0;}catch(e){console.error("IGS Studio Bridge: "+e.message);return 2;}}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
