import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ADAPTIVE_PROFILES,
  AdaptiveQualityController,
  validateQualityProfiles,
  createQualityApplier
} from "./adaptive_quality.mjs";

function controller(options={}) {
  return new AdaptiveQualityController({
    windowSamples:4,
    downgradeWindows:2,
    upgradeWindows:2,
    cooldownMs:0,
    ...options
  });
}
function addFrames(instance, values, start=0) {
  let timestamp=start;
  let result;
  for(const value of values) {
    timestamp+=value;
    result=instance.recordFrame(value,timestamp);
  }
  return result;
}

test("default profiles are ordered from highest to lowest quality",()=>{
  const profiles=validateQualityProfiles(DEFAULT_ADAPTIVE_PROFILES);
  assert.deepEqual(profiles.map(item=>item.id),["high","balanced","low","very-low"]);
  assert.ok(profiles[0].maxPixelRatio>profiles[1].maxPixelRatio);
  assert.ok(profiles[1].maxPixelRatio>profiles[2].maxPixelRatio);
});

test("validates duplicate ids and unsafe profile settings",()=>{
  assert.throws(()=>validateQualityProfiles([{id:"same"},{id:"same"}]),/unique/);
  assert.throws(()=>validateQualityProfiles([{id:"a",maxPixelRatio:0},{id:"b"}]),/positive/);
  assert.throws(()=>validateQualityProfiles([{id:"a",features:{particles:1}},{id:"b"}]),/booleans/);
  assert.throws(()=>validateQualityProfiles([{id:"a",disabledPasses:"bloom"},{id:"b"}]),/array/);
});

test("downgrades only after multiple sustained overloaded windows",()=>{
  const instance=controller();
  assert.equal(instance.currentProfile.id,"balanced");
  addFrames(instance,Array(7).fill(30));
  assert.equal(instance.currentProfile.id,"balanced");
  const last=instance.recordFrame(30);
  assert.equal(last.changed,true);
  assert.equal(last.change.profileId,"low");
  assert.equal(instance.currentProfile.id,"low");
});

test("a transient slow window does not cause a quality downgrade",()=>{
  const instance=controller();
  addFrames(instance,[10,10,10,40,10,10,10,10]);
  assert.equal(instance.currentProfile.id,"balanced");
  assert.equal(instance.getSnapshot().badWindows,0);
});

test("upgrades only after sustained recovery and respects cooldown",()=>{
  const instance=controller({initialProfileId:"low",upgradeWindows:2});
  addFrames(instance,Array(8).fill(8));
  assert.equal(instance.currentProfile.id,"balanced");
});

test("cooldown blocks immediate repeated downgrades",()=>{
  const instance=controller({cooldownMs:5000});
  const result=addFrames(instance,Array(8).fill(30));
  assert.equal(instance.currentProfile.id,"low");
  assert.equal(result.profileId,"low");
  addFrames(instance,Array(8).fill(30),240);
  assert.equal(instance.currentProfile.id,"low");
  assert.equal(instance.getSnapshot().lastDecision,"cooldown");
});

test("pause ignores samples and resume starts a clean window",()=>{
  const instance=controller();
  instance.pause();
  addFrames(instance,Array(20).fill(40));
  assert.equal(instance.currentProfile.id,"balanced");
  instance.resume();
  addFrames(instance,Array(8).fill(30),800);
  assert.equal(instance.currentProfile.id,"low");
});

test("timestamps must be monotonic and frame durations non-negative",()=>{
  const instance=controller();
  instance.recordFrame(10,100);
  assert.throws(()=>instance.recordFrame(10,99),/monotonic/);
  assert.throws(()=>instance.recordFrame(-1),/non-negative/);
});

test("manual profile selection calls the callback and resets history",()=>{
  const events=[];
  const instance=controller({onProfileChange:(profile,context)=>events.push([profile.id,context.reason])});
  instance.recordFrame(12);
  const change=instance.setProfile("low",{reason:"user-override"});
  assert.equal(change.changed,true);
  assert.deepEqual(events,[["low","user-override"]]);
  assert.equal(instance.getSnapshot().windowSamples,0);
  assert.throws(()=>instance.setProfile("balanced",{timestampMs:1}),/monotonic/);
});

test("quality applier caps pixel ratio and touches only tagged features and listed passes",()=>{
  const renderer={
    ratio:2,
    getPixelRatio(){return this.ratio;},
    setPixelRatio(value){this.ratio=value;},
    shadowMap:{enabled:true}
  };
  const optional={visible:true,userData:{igsQualityFeature:"particles"}};
  const normal={visible:true,userData:{}};
  const hiddenInitially={visible:false,userData:{igsQualityFeature:"particles"}};
  const scene={traverse(fn){[optional,normal,hiddenInitially].forEach(fn);}};
  const bloom={name:"bloom",enabled:true};
  const vignette={name:"vignette",enabled:true};
  const applier=createQualityApplier({renderer,scene,composer:{passes:[bloom,vignette]}});
  const result=applier.apply({id:"low",maxPixelRatio:1.1,shadows:false,disabledPasses:["bloom"],features:{particles:false}});
  assert.equal(result.pixelRatio,1.1);
  assert.equal(renderer.shadowMap.enabled,false);
  assert.equal(bloom.enabled,false);
  assert.equal(vignette.enabled,true);
  assert.equal(optional.visible,false);
  assert.equal(normal.visible,true);
  assert.equal(hiddenInitially.visible,false);
});

test("quality applier can restore original renderer, pass and object states",()=>{
  const renderer={ratio:1.75,getPixelRatio(){return this.ratio;},setPixelRatio(v){this.ratio=v;},shadowMap:{enabled:false}};
  const feature={visible:true,userData:{igsQualityFeature:"fog"}};
  const pass={name:"bloom",enabled:true};
  const scene={traverse(fn){fn(feature);}};
  const applier=createQualityApplier({renderer,scene,composer:{passes:[pass]}});
  applier.apply({id:"very-low",maxPixelRatio:0.8,shadows:true,disabledPasses:["bloom"],features:{fog:false}});
  assert.equal(renderer.shadowMap.enabled,false);
  const restored=applier.restore();
  assert.equal(restored.restored,true);
  assert.equal(renderer.ratio,1.75);
  assert.equal(renderer.shadowMap.enabled,false);
  assert.equal(pass.enabled,true);
  assert.equal(feature.visible,true);
  assert.equal(applier.restore().restored,false);
  assert.throws(()=>applier.apply({id:"high"}),/restored/);
});

test("disabled global shadows are never accidentally enabled by quality profiles",()=>{
  const renderer={ratio:1,getPixelRatio(){return this.ratio;},setPixelRatio(v){this.ratio=v;},shadowMap:{enabled:false}};
  const scene={traverse(){}};
  const applier=createQualityApplier({renderer,scene});
  assert.equal(applier.apply({id:"high",maxPixelRatio:1.5,shadows:true}).shadowsEnabled,false);
  applier.restore();
});

test("quality applier validates required adapters and profile fields",()=>{
  assert.throws(()=>createQualityApplier({renderer:{},scene:{traverse(){}}}),/getPixelRatio/);
  assert.throws(()=>createQualityApplier({renderer:{getPixelRatio(){return 1;},setPixelRatio(){}},scene:{}}),/traverse/);
  const renderer={getPixelRatio(){return 1;},setPixelRatio(){},shadowMap:{enabled:true}};
  const applier=createQualityApplier({renderer,scene:{traverse(){}}});
  assert.throws(()=>applier.apply({id:"x",maxPixelRatio:0}),/positive/);
});
