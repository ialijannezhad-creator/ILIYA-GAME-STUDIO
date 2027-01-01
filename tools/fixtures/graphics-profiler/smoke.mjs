import {
  profileGraphics, createFrameTimeSampler
} from "../../graphics_profiler.mjs";

const scene = {
  traverse(callback) {
    const objects = [
      { isLight:true, isDirectionalLight:true, type:"DirectionalLight", visible:true, castShadow:true, shadow:{mapSize:{width:2048,height:2048}} },
      { isLight:true, isPointLight:true, type:"PointLight", visible:true, castShadow:true, shadow:{mapSize:{width:512,height:512}} },
      { isMesh:true, visible:true, castShadow:true, receiveShadow:true, geometry:{uuid:"g1"}, material:{map:{isTexture:true,uuid:"t1",image:{width:512,height:512},generateMipmaps:true}} }
    ];
    for (const object of objects) callback(object);
  }
};
const renderer = {
  getSize(target){return target.set(360,780);},
  getDrawingBufferSize(target){return target.set(540,1170);},
  getPixelRatio(){return 1.5;},
  shadowMap:{enabled:true,type:2},
  info:{render:{calls:75,triangles:80000,points:0,lines:0},memory:{geometries:18,textures:24}}
};
const report=profileGraphics(scene,renderer,{target:"mobile",timestamp:"CI"});
if(report.lights.counts.total!==2 || report.lights.shadowLights.length!==2) throw new Error("Light profiling failed.");
if(report.lights.totalShadowMapPixels!==2048*2048+512*512*6) throw new Error("Shadow pixel budget calculation failed.");
if(report.textures.count!==1 || report.renderer.drawingBufferPixels!==540*1170) throw new Error("Texture/resolution profiling failed.");
const frames=createFrameTimeSampler({targetFps:60});
[14,16,18,22,13,17].forEach(value=>frames.recordDuration(value));
const frameStats=frames.snapshot();
if(frameStats.sampleCount!==6 || frameStats.overBudgetFrames!==3) throw new Error("Frame-time sampler failed.");
console.log(JSON.stringify({
  target:report.target,
  lights:report.lights.counts,
  shadowLights:report.lights.shadowLights.length,
  shadowMapPixels:report.lights.totalShadowMapPixels,
  rendererDrawCalls:report.renderer.render.calls,
  triangles:report.renderer.render.triangles,
  textures:report.textures.count,
  estimatedTextureMiB:report.textures.estimatedMiB,
  warnings:report.warnings.length,
  frameStats
},null,2));
