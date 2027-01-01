#!/usr/bin/env python3
"""Deterministic, mobile-aware procedural world generator for ILIYA GAME STUDIO."""
from __future__ import annotations

import argparse
import html
import json
import math
import sys
from pathlib import Path
from typing import Any

VERSION = "1.16.0"
BIOMES = {"forest", "desert", "alpine", "canyon", "swamp"}
QUALITIES = {"mobile", "balanced", "high"}
DEFAULT_CONFIG: dict[str, Any] = {
    "schema_version": 1, "name": "IGS Procedural World", "seed": 41721,
    "biome": "forest", "quality": "mobile",
    "size": {"width": 180, "depth": 180},
    "terrain": {"segments": 72, "amplitude": 10.0},
    "route": {"enabled": True, "width": 7.0,
              "points": [[0.08, 0.82], [0.25, 0.64], [0.42, 0.69], [0.61, 0.42], [0.82, 0.18]]},
    "vegetation": {"count": 320}, "rocks": {"count": 90}, "water": {"enabled": False},
}


class WorldConfigError(ValueError):
    pass


def _merge_known(default: dict[str, Any], supplied: dict[str, Any], where: str = "config") -> dict[str, Any]:
    unknown = sorted(set(supplied) - set(default))
    if unknown:
        raise WorldConfigError(f"Unknown {where} field(s): {', '.join(unknown)}")
    merged = {}
    for key, default_value in default.items():
        value = supplied.get(key, default_value)
        if isinstance(default_value, dict):
            if not isinstance(value, dict):
                raise WorldConfigError(f"{where}.{key} must be an object")
            merged[key] = _merge_known(default_value, value, f"{where}.{key}")
        else:
            merged[key] = value
    return merged


def _number(value: Any, name: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(float(value)):
        raise WorldConfigError(f"{name} must be a finite number")
    result = float(value)
    if not low <= result <= high:
        raise WorldConfigError(f"{name} must be between {low:g} and {high:g}")
    return result


def _integer(value: Any, name: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise WorldConfigError(f"{name} must be an integer")
    if not low <= value <= high:
        raise WorldConfigError(f"{name} must be between {low} and {high}")
    return value


def normalize_config(raw: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise WorldConfigError("The world configuration root must be a JSON object")
    cfg = _merge_known(DEFAULT_CONFIG, raw)
    if cfg["schema_version"] != 1:
        raise WorldConfigError("schema_version must be 1")
    if not isinstance(cfg["name"], str) or not cfg["name"].strip():
        raise WorldConfigError("name must be a non-empty string")
    cfg["name"] = cfg["name"].strip()[:80]
    cfg["seed"] = _integer(cfg["seed"], "seed", -2147483648, 2147483647)
    if cfg["biome"] not in BIOMES:
        raise WorldConfigError(f"biome must be one of: {', '.join(sorted(BIOMES))}")
    if cfg["quality"] not in QUALITIES:
        raise WorldConfigError(f"quality must be one of: {', '.join(sorted(QUALITIES))}")
    cfg["size"]["width"] = _number(cfg["size"]["width"], "size.width", 40, 500)
    cfg["size"]["depth"] = _number(cfg["size"]["depth"], "size.depth", 40, 500)
    cfg["terrain"]["segments"] = _integer(cfg["terrain"]["segments"], "terrain.segments", 24, 192)
    cfg["terrain"]["amplitude"] = _number(cfg["terrain"]["amplitude"], "terrain.amplitude", 1, 40)
    if not isinstance(cfg["route"]["enabled"], bool):
        raise WorldConfigError("route.enabled must be true or false")
    cfg["route"]["width"] = _number(cfg["route"]["width"], "route.width", 2, 24)
    points = cfg["route"]["points"]
    if not isinstance(points, list) or not 3 <= len(points) <= 10:
        raise WorldConfigError("route.points must contain 3 to 10 [x, z] normalized points")
    cfg["route"]["points"] = [
        [_number(point[0], f"route.points[{i}][0]", 0, 1),
         _number(point[1], f"route.points[{i}][1]", 0, 1)]
        for i, point in enumerate(points)
        if isinstance(point, list) and len(point) == 2
    ]
    if len(cfg["route"]["points"]) != len(points):
        raise WorldConfigError("Each route point must be a two-number array")
    cfg["vegetation"]["count"] = _integer(cfg["vegetation"]["count"], "vegetation.count", 0, 2500)
    cfg["rocks"]["count"] = _integer(cfg["rocks"]["count"], "rocks.count", 0, 1200)
    if not isinstance(cfg["water"]["enabled"], bool):
        raise WorldConfigError("water.enabled must be true or false")
    return cfg


def read_config(path: Path) -> dict[str, Any]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise WorldConfigError(f"Configuration file not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise WorldConfigError(f"Invalid JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}") from exc
    except OSError as exc:
        raise WorldConfigError(f"Cannot read configuration: {exc}") from exc
    return normalize_config(raw)


RUNTIME_TEMPLATE = r'''// Generated by ILIYA GAME STUDIO World Builder.
const CONFIG = __CONFIG_JSON__;
const PALETTES = {
 forest:{low:"#294b32",high:"#82935b",foliage:"#397c45",trunk:"#62462e",rock:"#626e5d",road:"#80664a",water:"#3f8790"},
 desert:{low:"#9a6d43",high:"#e3c58d",foliage:"#66834a",trunk:"#765035",rock:"#92765d",road:"#805b3d",water:"#467c88"},
 alpine:{low:"#4d6259",high:"#c5d4d1",foliage:"#426b59",trunk:"#59483b",rock:"#78858a",road:"#77766e",water:"#5c9ca8"},
 canyon:{low:"#794a37",high:"#c68a5b",foliage:"#71804b",trunk:"#644431",rock:"#9b684b",road:"#6c4b3c",water:"#4c8990"},
 swamp:{low:"#344b3f",high:"#87906a",foliage:"#536f43",trunk:"#514536",rock:"#59685e",road:"#74624b",water:"#477f78"}
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
function makeRandom(seed){
 let state=seed>>>0;
 return ()=>{state+=0x6D2B79F5;let v=state;v=Math.imul(v^(v>>>15),v|1);v^=v+Math.imul(v^(v>>>7),v|61);return ((v^(v>>>14))>>>0)/4294967296;};
}
function hashGrid(x,z){const n=Math.sin(x*127.1+z*311.7+CONFIG.seed*.013)*43758.5453123;return (n-Math.floor(n))*2-1;}
function noise2(x,z){
 const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz;
 const sx=fx*fx*(3-2*fx),sz=fz*fz*(3-2*fz);
 const a=lerp(hashGrid(ix,iz),hashGrid(ix+1,iz),sx);
 const b=lerp(hashGrid(ix,iz+1),hashGrid(ix+1,iz+1),sx);
 return lerp(a,b,sz);
}
function makeHeight(amplitude){
 return (x,z)=>{
  const broad=noise2(x*.022,z*.022),detail=noise2(x*.067+13,z*.067-9),fine=noise2(x*.15-21,z*.15+17);
  let h=(broad*.64+detail*.25+fine*.11)*amplitude;
  if(CONFIG.biome==="desert")h+=Math.sin(z*.047+broad*2.1)*amplitude*.13;
  if(CONFIG.biome==="alpine")h+=Math.max(0,broad)*amplitude*.12;
  if(CONFIG.biome==="canyon")h+=Math.abs(broad)*amplitude*.13;
  if(CONFIG.biome==="swamp")h*=.58;
  return h;
 };
}
function addTerrain(THREE,group,heightAt,palette){
 const g=new THREE.PlaneGeometry(CONFIG.size.width,CONFIG.size.depth,CONFIG.terrain.segments,CONFIG.terrain.segments);
 g.rotateX(-Math.PI/2);const p=g.attributes.position,c=new Float32Array(p.count*3);
 const low=new THREE.Color(palette.low),high=new THREE.Color(palette.high),color=new THREE.Color(),amp=CONFIG.terrain.amplitude;
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),y=heightAt(x,z);p.setY(i,y);color.copy(low).lerp(high,clamp((y+amp*1.25)/(amp*2.5),0,1));color.toArray(c,i*3);}
 p.needsUpdate=true;g.setAttribute("color",new THREE.BufferAttribute(c,3));g.computeVertexNormals();
 const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0}));
 mesh.name="IGS_Terrain";mesh.receiveShadow=true;group.add(mesh);return mesh;
}
function createRouteCurve(THREE){
 if(!CONFIG.route.enabled)return null;
 const pts=CONFIG.route.points.map(p=>new THREE.Vector3((p[0]-.5)*CONFIG.size.width,0,(p[1]-.5)*CONFIG.size.depth));
 return new THREE.CatmullRomCurve3(pts,false,"catmullrom",.5);
}
function addRoute(THREE,group,curve,heightAt,palette){
 if(!curve)return null;
 const steps=Math.max(100,CONFIG.terrain.segments*2),half=CONFIG.route.width*.5,vertices=[],uvs=[],indices=[];
 for(let i=0;i<=steps;i++){
  const t=i/steps,p=curve.getPointAt(t),d=curve.getTangentAt(t),len=Math.hypot(d.x,d.z)||1,nx=d.z/len,nz=-d.x/len,y=heightAt(p.x,p.z)+.16;
  vertices.push(p.x+nx*half,y,p.z+nz*half,p.x-nx*half,y,p.z-nz*half);uvs.push(0,t*12,1,t*12);
  if(i<steps){const a=i*2,b=a+1,c=a+2,e=a+3;indices.push(a,b,c,b,e,c);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();
 const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:palette.road,roughness:.96}));
 mesh.name="IGS_Generated_Route";mesh.receiveShadow=true;group.add(mesh);return mesh;
}
function clearOfRoute(curve,x,z,clearance){
 if(!curve)return true;
 for(let i=0;i<=72;i++){const p=curve.getPointAt(i/72),dx=p.x-x,dz=p.z-z;if(dx*dx+dz*dz<clearance*clearance)return false;}
 return true;
}
function transform(mesh,index,dummy,x,y,z,sx,sy,sz,rotation){
 dummy.position.set(x,y,z);dummy.rotation.set(0,rotation,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
}
function addVegetation(THREE,group,curve,heightAt,palette,random){
 const count=CONFIG.vegetation.count;if(!count)return 0;
 const desert=CONFIG.biome==="desert",alpine=CONFIG.biome==="alpine",swamp=CONFIG.biome==="swamp";
 const trunkG=new THREE.CylinderGeometry(.13,.23,desert?2.25:2.4,6);
 const canopyG=desert?new THREE.DodecahedronGeometry(.8,0):alpine?new THREE.ConeGeometry(1.05,2.5,7):new THREE.SphereGeometry(.9,7,5);
 const trunks=new THREE.InstancedMesh(trunkG,new THREE.MeshStandardMaterial({color:palette.trunk,roughness:1}),count);
 const crowns=new THREE.InstancedMesh(canopyG,new THREE.MeshStandardMaterial({color:palette.foliage,roughness:.95}),count);
 trunks.name="IGS_Instanced_Vegetation_Trunks";crowns.name="IGS_Instanced_Vegetation_Canopies";
 trunks.castShadow=true;crowns.castShadow=true;trunks.receiveShadow=true;crowns.receiveShadow=true;
 const dummy=new THREE.Object3D();let placed=0;
 for(let attempt=0;attempt<count*8+40&&placed<count;attempt++){
  const x=(random()-.5)*CONFIG.size.width*.94,z=(random()-.5)*CONFIG.size.depth*.94,scale=.65+random()*.85;
  if(!clearOfRoute(curve,x,z,CONFIG.route.width*.85+1.4*scale))continue;
  const ground=heightAt(x,z),h=(desert?1.8:2.5+random()*1.4)*scale,cs=(alpine?.8:1+random()*.45)*scale;
  transform(trunks,placed,dummy,x,ground+h*.5,z,scale,h/2.4,scale,random()*Math.PI*2);
  transform(crowns,placed,dummy,x,ground+h+(swamp?.35:.55)*scale,z,cs,cs*(alpine?1.35:1),cs,random()*Math.PI*2);
  const variation=.84+random()*.28;
  trunks.setColorAt(placed,new THREE.Color(palette.trunk).multiplyScalar(variation));
  crowns.setColorAt(placed,new THREE.Color(palette.foliage).multiplyScalar(variation));placed++;
 }
 trunks.count=placed;crowns.count=placed;trunks.instanceMatrix.needsUpdate=true;crowns.instanceMatrix.needsUpdate=true;
 if(trunks.instanceColor)trunks.instanceColor.needsUpdate=true;if(crowns.instanceColor)crowns.instanceColor.needsUpdate=true;
 group.add(trunks,crowns);return placed;
}
function addRocks(THREE,group,curve,heightAt,palette,random){
 const count=CONFIG.rocks.count;if(!count)return 0;
 const rocks=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:palette.rock,roughness:1}),count);
 rocks.name="IGS_Instanced_Rocks";rocks.castShadow=true;rocks.receiveShadow=true;
 const dummy=new THREE.Object3D();let placed=0;
 for(let attempt=0;attempt<count*7+30&&placed<count;attempt++){
  const x=(random()-.5)*CONFIG.size.width*.96,z=(random()-.5)*CONFIG.size.depth*.96,s=.3+random()*(CONFIG.biome==="canyon"?2:1.15);
  if(!clearOfRoute(curve,x,z,CONFIG.route.width*.75+s))continue;
  transform(rocks,placed,dummy,x,heightAt(x,z)+s*.52,z,s*(.8+random()*.4),s*(.55+random()*.65),s*(.8+random()*.4),random()*Math.PI*2);
  rocks.setColorAt(placed,new THREE.Color(palette.rock).multiplyScalar(.82+random()*.3));placed++;
 }
 rocks.count=placed;rocks.instanceMatrix.needsUpdate=true;if(rocks.instanceColor)rocks.instanceColor.needsUpdate=true;group.add(rocks);return placed;
}
function addWater(THREE,group,heightAt,palette){
 if(!CONFIG.water.enabled)return 0;
 const mat=new THREE.MeshStandardMaterial({color:palette.water,roughness:.28,metalness:.12,transparent:true,opacity:.78});
 const patches=[[-.23,-.18,9],[.24,.22,6.5],[.02,-.34,4.5]];
 for(let i=0;i<patches.length;i++){const x=patches[i][0]*CONFIG.size.width,z=patches[i][1]*CONFIG.size.depth,m=new THREE.Mesh(new THREE.CircleGeometry(patches[i][2],28),mat);m.rotation.x=-Math.PI/2;m.position.set(x,heightAt(x,z)-.18,z);m.name="IGS_Water_Patch_"+(i+1);m.receiveShadow=true;group.add(m);}
 return patches.length;
}
export const worldConfig=CONFIG;
export function createWorld(THREE,options={}){
 if(!THREE||!THREE.Group||!THREE.PlaneGeometry||!THREE.InstancedMesh)throw new TypeError("createWorld requires a compatible Three.js namespace.");
 const random=makeRandom(CONFIG.seed),palette=PALETTES[CONFIG.biome],group=new THREE.Group();
 group.name="IGS_World_"+CONFIG.name.replace(/[^a-zA-Z0-9_-]+/g,"_");
 const heightAt=makeHeight(CONFIG.terrain.amplitude);
 addTerrain(THREE,group,heightAt,palette);
 const curve=createRouteCurve(THREE);addRoute(THREE,group,curve,heightAt,palette);
 const vegetationInstances=addVegetation(THREE,group,curve,heightAt,palette,random);
 const rockInstances=addRocks(THREE,group,curve,heightAt,palette,random);
 const waterPatches=addWater(THREE,group,heightAt,palette);
 const metadata={name:CONFIG.name,seed:CONFIG.seed,biome:CONFIG.biome,quality:CONFIG.quality,terrainSegments:CONFIG.terrain.segments,routeEnabled:CONFIG.route.enabled,vegetationInstances,rockInstances,waterPatches,dimensions:CONFIG.size};
 group.userData.igsWorld=metadata;
 return {group,metadata,dispose(){
  const geometries=new Set(),materials=new Set();
  group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>materials.add(m));else materials.add(o.material);}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());group.clear();
 }};
}
'''


def _runtime_source(config: dict[str, Any]) -> str:
    embedded = json.dumps(config, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return RUNTIME_TEMPLATE.replace("__CONFIG_JSON__", embedded)


def _preview_html(name: str) -> str:
    title = html.escape(name, quote=True)
    return """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>IGS World Preview - """ + title + """</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101820;color:#eaf0f4;font:14px system-ui,sans-serif}
canvas{display:block;width:100%;height:100%;touch-action:none}
#panel{position:fixed;left:14px;top:14px;max-width:min(420px,calc(100vw - 28px));padding:12px 15px;border:1px solid #ffffff24;border-radius:12px;background:#101820d9;pointer-events:none}
#panel strong{display:block;font-size:15px;margin-bottom:5px}#meta{color:#c4d1d9;font-size:12px;line-height:1.55}
#hint{position:fixed;right:14px;bottom:14px;padding:8px 11px;border-radius:9px;background:#101820c9;color:#d5e0e5;font-size:12px}
#error{display:none;position:fixed;inset:15% 6% auto;padding:16px;border-radius:12px;background:#4b2525;color:white;white-space:pre-wrap}
</style>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
</head><body>
<div id="panel"><strong>""" + title + """</strong><div id="meta">Generating procedural terrain…</div></div>
<div id="hint">Drag to orbit - Pinch or wheel to zoom</div><div id="error"></div>
<script type="module">
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {createWorld} from "./world.generated.mjs";
try{
 const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight);
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;document.body.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x9bb3bd);scene.fog=new THREE.Fog(0x9bb3bd,130,340);
 const camera=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.1,700);camera.position.set(105,95,115);
 const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.enableDamping=true;controls.dampingFactor=.06;controls.maxPolarAngle=Math.PI*.49;
 scene.add(new THREE.HemisphereLight(0xdceeff,0x4b493d,1.55));
 const sun=new THREE.DirectionalLight(0xffe2b5,2.1);sun.position.set(-85,135,70);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
 sun.shadow.camera.left=-125;sun.shadow.camera.right=125;sun.shadow.camera.top=125;sun.shadow.camera.bottom=-125;sun.shadow.bias=-.00025;scene.add(sun);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const world=createWorld(THREE);scene.add(world.group);const m=world.metadata;
 document.getElementById("meta").textContent=m.biome.toUpperCase()+" - seed "+m.seed+" - "+m.terrainSegments+" terrain segments - "+m.vegetationInstances+" vegetation instances - "+m.rockInstances+" rocks";
 function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);}
 addEventListener("resize",resize);function frame(){requestAnimationFrame(frame);controls.update();renderer.render(scene,camera);}frame();
 addEventListener("beforeunload",()=>world.dispose());
}catch(error){const panel=document.getElementById("error");panel.style.display="block";panel.textContent="World preview could not start. Serve this folder over HTTP and check WebGL support.\\n\\n"+(error&&error.stack?error.stack:String(error));}
</script></body></html>"""


def generate_world(config_path: Path, output_dir: Path) -> dict[str, Any]:
    config = read_config(config_path)
    output_dir.mkdir(parents=True, exist_ok=True)
    runtime = output_dir / "world.generated.mjs"
    descriptor = output_dir / "world.generated.json"
    preview = output_dir / "preview.html"
    report_json = output_dir / "report.json"
    report_md = output_dir / "report.md"
    runtime.write_text(_runtime_source(config), encoding="utf-8")
    world_data = {"schema": "igs.world.v1", "generated_by": {"name": "ILIYA GAME STUDIO World Builder", "version": VERSION}, "configuration": config}
    descriptor.write_text(json.dumps(world_data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    preview.write_text(_preview_html(config["name"]), encoding="utf-8")
    report = {
        "tool": "IGS World Builder", "version": VERSION, "status": "passed",
        "world": config["name"], "seed": config["seed"], "biome": config["biome"], "quality": config["quality"],
        "outputs": {"runtime_module": runtime.name, "world_descriptor": descriptor.name, "browser_preview": preview.name},
        "configuration_summary": {
            "dimensions": config["size"], "terrain_segments": config["terrain"]["segments"],
            "vegetation_requested": config["vegetation"]["count"], "rocks_requested": config["rocks"]["count"],
            "route_enabled": config["route"]["enabled"], "water_enabled": config["water"]["enabled"],
        },
        "notes": [
            "Procedural output is deterministic for a fixed configuration and seed.",
            "The generated module requires a compatible Three.js namespace at runtime.",
            "The browser preview imports Three.js r170 from jsDelivr and needs network access.",
            "The generator does not create AI-authored meshes, textures, or native Godot/Unity scenes.",
            "Visual quality and performance still require browser and physical-device review.",
        ],
    }
    report_json.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    md = [
        "# IGS World Builder Report", "", f"- Status: {report['status']}", f"- World: {config['name']}",
        f"- Biome: {config['biome']}", f"- Seed: {config['seed']}", f"- Quality: {config['quality']}",
        f"- Terrain: {config['terrain']['segments']} x {config['terrain']['segments']} segments",
        f"- Vegetation requested: {config['vegetation']['count']} (instanced at runtime)",
        f"- Rocks requested: {config['rocks']['count']} (instanced at runtime)",
        f"- Route: {'enabled' if config['route']['enabled'] else 'disabled'}",
        f"- Water: {'enabled' if config['water']['enabled'] else 'disabled'}", "",
        "## Generated files", "", "- world.generated.mjs — executable Three.js world factory",
        "- world.generated.json — normalized versioned configuration", "- preview.html — orbitable browser preview",
        "- report.json and report.md — generation evidence and limitations", "",
        "## Integration", "", "Import createWorld from the generated module, call createWorld(THREE), then add the returned group to your scene. Call dispose() when unloading the world.", "",
        "## Evidence limitations", "", "Generation and structural smoke checks do not prove artistic quality, GPU performance, or target-device compatibility. Preview and benchmark on intended devices.", "",
    ]
    report_md.write_text("\n".join(md), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate a deterministic Three.js world from an IGS JSON config.")
    parser.add_argument("--config", type=Path, required=True, help="Path to igs.world.json")
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/igs-world"), help="Directory for generated outputs")
    parser.add_argument("--validate-only", action="store_true", help="Validate configuration without generating files")
    args = parser.parse_args()
    try:
        config = read_config(args.config)
        if args.validate_only:
            print(json.dumps({"status": "passed", "name": config["name"], "biome": config["biome"], "seed": config["seed"]}, ensure_ascii=False))
            return 0
        print(json.dumps(generate_world(args.config, args.output_dir), ensure_ascii=False, indent=2))
        return 0
    except (WorldConfigError, OSError) as exc:
        print(f"IGS World Builder error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
