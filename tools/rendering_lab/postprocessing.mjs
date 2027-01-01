import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export function createPostProcessing(THREE, renderer, scene, camera, options = {}) {
  if (!THREE || !renderer || !scene || !camera) {
    throw new TypeError("createPostProcessing requires Three.js, renderer, scene and camera.");
  }
  const width = Math.max(1, options.width || renderer.domElement?.clientWidth || 1);
  const height = Math.max(1, options.height || renderer.domElement?.clientHeight || 1);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    Number.isFinite(options.strength) ? options.strength : 0.45,
    Number.isFinite(options.radius) ? options.radius : 0.45,
    Number.isFinite(options.threshold) ? options.threshold : 0.88
  );
  const output = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  bloom.enabled = options.enabled === true;

  let disposed = false;
  return {
    composer,
    renderPass,
    bloomPass: bloom,
    outputPass: output,
    render() {
      if (!disposed) composer.render();
    },
    setBloom(enabled, settings = {}) {
      if (disposed) throw new Error("Post-processing pipeline has been disposed.");
      bloom.enabled = Boolean(enabled);
      if (Number.isFinite(settings.strength)) bloom.strength = Math.max(0, Math.min(3, settings.strength));
      if (Number.isFinite(settings.radius)) bloom.radius = Math.max(0, Math.min(1, settings.radius));
      if (Number.isFinite(settings.threshold)) bloom.threshold = Math.max(0, Math.min(1, settings.threshold));
      return bloom.enabled;
    },
    resize(nextWidth, nextHeight) {
      if (disposed) return;
      const w = Math.max(1, Math.floor(nextWidth));
      const h = Math.max(1, Math.floor(nextHeight));
      composer.setSize(w, h);
    },
    dispose() {
      if (disposed) return;
      composer.passes.forEach((pass) => pass.dispose?.());
      composer.renderTarget1?.dispose?.();
      composer.renderTarget2?.dispose?.();
      disposed = true;
    }
  };
}
