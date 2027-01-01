import test from "node:test";
import assert from "node:assert/strict";
import {
  profileGraphics, compareGraphicsProfiles, createFrameTimeSampler
} from "./graphics_profiler.mjs";

function makeScene(objects) {
  return {
    traverse(callback) {
      const visit = object => {
        callback(object);
        for (const child of object.children || []) visit(child);
      };
      visit({children:objects});
    }
  };
}
function makeRenderer(overrides={}) {
  return {
    getSize(target) { return target.set(400, 800); },
    getDrawingBufferSize(target) { return target.set(600, 1200); },
    getPixelRatio() { return 1.5; },
    shadowMap:{enabled:true,type:2,autoUpdate:true},
    toneMapping:4,toneMappingExposure:1,outputColorSpace:"srgb",
    info:{render:{calls:90,triangles:40000,points:0,lines:0,frame:12},memory:{geometries:24,textures:18}},
    ...overrides
  };
}
function light(type, width=1024, height=1024) {
  return {
    isLight:true,type,visible:true,castShadow:true,
    shadow:{mapSize:{width,height},bias:0.001,normalBias:0.02,radius:2}
  };
}
function mesh(material={}) {
  return {isMesh:true,visible:true,castShadow:true,receiveShadow:true,geometry:{uuid:"geo-1"},material,children:[]};
}

test("profiles renderer resolution, light types, shadows, and visible objects", () => {
  const objects=[
    {isDirectionalLight:true,...light("DirectionalLight",2048,2048)},
    {isPointLight:true,...light("PointLight",512,512)},
    mesh()
  ];
  const report=profileGraphics(makeScene(objects),makeRenderer(),{timestamp:"fixed"});
  assert.equal(report.generatedAt,"fixed");
  assert.equal(report.renderer.pixelRatio,1.5);
  assert.equal(report.renderer.drawingBufferPixels,720000);
  assert.equal(report.lights.counts.total,2);
  assert.equal(report.lights.shadowLights.length,2);
  assert.equal(report.lights.totalShadowMapPixels,2048*2048+512*512*6);
  assert.equal(report.objects.visibleRenderables,1);
  assert.equal(report.objects.shadowCasters,1);
});

test("counts texture maps once and estimates dimensions without claiming exact VRAM", () => {
  const sharedTexture={isTexture:true,uuid:"tex-1",name:"shared",image:{width:256,height:128},generateMipmaps:true,type:1009,format:1023};
  const mat={map:sharedTexture,normalMap:sharedTexture,roughnessMap:{isTexture:true,uuid:"tex-2",image:{width:64,height:64},generateMipmaps:false}};
  const report=profileGraphics(makeScene([mesh(mat),mesh(mat)]),makeRenderer());
  assert.equal(report.textures.count,2);
  assert.equal(report.materials.total,2);
  assert.equal(report.textures.maps.normalMaps,2);
  assert.equal(report.textures.maps.roughnessMaps,2);
  assert.equal(report.textures.estimatedBytes,Math.ceil((256*128*4*4/3)+(64*64*4)));
  assert.ok(report.textures.estimatedBytes>0);
});

test("marks compressed texture memory unknown rather than guessing", () => {
  const compressed={isTexture:true,isCompressedTexture:true,uuid:"compressed-1",image:{width:1024,height:1024},mipmaps:[]};
  const report=profileGraphics(makeScene([mesh({map:compressed})]),makeRenderer());
  assert.equal(report.textures.unknownDimensions,1);
  assert.equal(report.textures.details[0].estimatedBytes,null);
  assert.equal(report.warnings.some(item=>item.metric==="textureDimensions" && item.severity==="info"),true);
  assert.equal(report.passed,true);
});

test("inspects enabled and disabled post-processing passes", () => {
  class BloomPass {}
  class FilmPass {}
  const report=profileGraphics(makeScene([]),makeRenderer(),{
    passes:[new BloomPass(),{constructor:{name:"FilmPass"},enabled:false}]
  });
  assert.equal(report.postProcessing.totalCount,2);
  assert.equal(report.postProcessing.enabledCount,1);
  assert.equal(report.postProcessing.passes[1].name,"FilmPass");
});

test("mobile budget produces targeted findings without mutating renderer or scene", () => {
  const renderer=makeRenderer({getPixelRatio:()=>2,info:{render:{calls:500,triangles:900000},memory:{geometries:20,textures:220}}});
  const scene=makeScene([light("DirectionalLight",4096,4096),light("PointLight",2048,2048),mesh()]);
  const report=profileGraphics(scene,renderer,{target:"mobile",composer:{passes:[{enabled:true},{enabled:true},{enabled:true},{enabled:true}]}});
  assert.equal(report.passed,false);
  assert.ok(report.warnings.length>=5);
  assert.ok(report.recommendations.some(item=>item.area==="point-light-shadows"));
  assert.equal(renderer.shadowMap.enabled,true);
  assert.equal(scene.traverse instanceof Function,true);
});

test("disabled renderer shadows are reported as configured but not active", () => {
  const scene=makeScene([light("DirectionalLight",2048,2048)]);
  const renderer=makeRenderer({shadowMap:{enabled:false,type:2}});
  const report=profileGraphics(scene,renderer,{target:"custom",budget:{maxShadowLights:0,maxShadowMapPixels:0}});
  assert.equal(report.lights.shadowLights.length,1);
  assert.equal(report.lights.activeShadowLights.length,0);
  assert.equal(report.lights.totalShadowMapPixels,0);
  assert.equal(report.warnings.length,0);
});

test("custom target requires explicit budgets and rejects invalid budgets", () => {
  assert.throws(()=>profileGraphics(makeScene([]),makeRenderer(),{target:"custom"}),/requires/);
  assert.throws(()=>profileGraphics(makeScene([]),makeRenderer(),{target:"mobile",budget:{maxDrawCalls:-1}}),/non-negative/);
  assert.throws(()=>profileGraphics(makeScene([]),makeRenderer(),{target:"laptop"}),/target/);
});

test("compare profiles returns deltas but does not infer FPS", () => {
  const scene=makeScene([mesh()]);
  const before=profileGraphics(scene,makeRenderer());
  const after=profileGraphics(scene,makeRenderer({info:{render:{calls:60,triangles:20000},memory:{geometries:12,textures:9}}}));
  const diff=compareGraphicsProfiles(before,after);
  assert.equal(diff.find(item=>item.metric==="renderer.render.calls").delta,-30);
  assert.equal(diff.find(item=>item.metric==="renderer.render.triangles").delta,-20000);
  assert.equal(diff.some(item=>item.metric.toLowerCase().includes("fps")),false);
});

test("frame-time sampler reports average, p95, over-budget frames and rolling window", () => {
  const sampler=createFrameTimeSampler({maxSamples:3,targetFps:60});
  sampler.recordDuration(10);
  sampler.recordDuration(16);
  sampler.recordDuration(30);
  const stats=sampler.recordDuration(20);
  assert.equal(stats.sampleCount,3);
  assert.equal(stats.averageMs,22);
  assert.equal(stats.maxMs,30);
  assert.equal(stats.overBudgetFrames,2);
  assert.equal(stats.p95Ms,30);
  sampler.reset();
  assert.equal(sampler.snapshot().sampleCount,0);
});

test("frame-time sampler validates inputs", () => {
  assert.throws(()=>createFrameTimeSampler({maxSamples:1}),/maxSamples/);
  const sampler=createFrameTimeSampler();
  assert.throws(()=>sampler.recordDuration(-1),/durationMs/);
});
