import {
  AdaptiveQualityController,
  createQualityApplier
} from "../../adaptive_quality.mjs";

const renderer={
  ratio:2,
  getPixelRatio(){return this.ratio;},
  setPixelRatio(value){this.ratio=value;},
  shadowMap:{enabled:true}
};
const particles={visible:true,userData:{igsQualityFeature:"particles"}};
const fog={visible:true,userData:{igsQualityFeature:"volumetricFog"}};
const scene={traverse(callback){callback(particles);callback(fog);}};
const bloom={name:"bloom",enabled:true};
const composer={passes:[bloom]};
const applier=createQualityApplier({renderer,scene,composer});

const changes=[];
const quality=new AdaptiveQualityController({
  initialProfileId:"balanced",
  windowSamples:4,
  downgradeWindows:2,
  upgradeWindows:3,
  cooldownMs:1000,
  onProfileChange(profile,context){
    applier.apply(profile);
    changes.push({id:profile.id,reason:context.reason});
  }
});
applier.apply(quality.currentProfile);

let time=0;
for(let i=0;i<8;i++){time+=30;quality.recordFrame(30,time);}
if(quality.currentProfile.id!=="low") throw new Error("Sustained overload did not downgrade quality.");
if(renderer.ratio!==1.1 || particles.visible!==false || bloom.enabled!==true) throw new Error("Low quality profile was not applied as configured.");
const lowProfile=quality.currentProfile.id;

for(let i=0;i<40;i++){time+=8;quality.recordFrame(8,time);}
const result={
  lowProfile,
  currentProfile:quality.currentProfile.id,
  currentPixelRatio:renderer.ratio,
  particlesVisible:particles.visible,
  bloomEnabled:bloom.enabled,
  changes,
  controller:quality.getSnapshot()
};
applier.restore();
if(renderer.ratio!==2 || particles.visible!==true) throw new Error("Quality baseline restore failed.");
console.log(JSON.stringify({...result,restored:true},null,2));
