/**
 * ILIYA GAME STUDIO — Character Animation Runtime
 * Three.js r170-compatible animation state controller for rigged GLB characters.
 * Drives existing clips; it does not auto-rig static meshes or invent missing clips.
 */
export const CHARACTER_STATES = Object.freeze(["idle", "walk", "run", "jump", "land", "interact"]);

const CLIP_PATTERNS = Object.freeze({
  idle: [/\bidle\b/, /\brest\b/, /\bstand(?:ing)?\b/, /\bbreathe\b/, /\bbreathing\b/],
  walk: [/\bwalk(?:ing)?\b/, /\bstroll\b/, /\bslowwalk\b/],
  run: [/\brun(?:ning)?\b/, /\bsprint\b/, /\bjog\b/],
  jump: [/\bjump(?:ing)?\b/, /\bleap\b/, /\bbound\b/],
  land: [/\bland(?:ing)?\b/, /\btouchdown\b/],
  interact: [/\binteract(?:ion)?\b/, /\buse\b/, /\bpick[\s_-]?up\b/, /\bgrab\b/, /\bopen\b/, /\bclose\b/, /\bwave\b/, /\bpoint\b/]
});

function normalizedName(value) {
  return String(value || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function classifyAnimationClip(name) {
  const normalized = normalizedName(name);
  if (!normalized) return null;
  for (const state of CHARACTER_STATES) {
    if (CLIP_PATTERNS[state].some((pattern) => pattern.test(normalized))) return state;
  }
  return null;
}

function getTrackPath(track) {
  const name = String(track?.name || "");
  const match = name.match(/\.(position|quaternion|scale|rotation|morphTargetInfluences)$/);
  return match ? match[1] : "other";
}

export function inspectCharacter(root, animations = []) {
  if (!root || typeof root.traverse !== "function") throw new TypeError("inspectCharacter requires a Three.js Object3D root.");
  if (!Array.isArray(animations)) throw new TypeError("animations must be an array of AnimationClip objects.");

  const skinnedMeshes = [];
  const meshes = [];
  const bones = new Map();
  const materials = new Set();
  let nodeCount = 0;
  let vertexCount = 0;
  let morphMeshCount = 0;

  root.traverse((object) => {
    nodeCount += 1;
    if (object.isMesh || object.isSkinnedMesh || object.isInstancedMesh) {
      meshes.push(object);
      vertexCount += object.geometry?.getAttribute?.("position")?.count || 0;
      if (object.morphTargetInfluences?.length) morphMeshCount += 1;
      for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        if (material) materials.add(material);
      }
    }
    if (object.isSkinnedMesh) {
      skinnedMeshes.push(object);
      for (const bone of object.skeleton?.bones || []) if (bone && !bones.has(bone.uuid)) bones.set(bone.uuid, bone);
    }
  });

  const clipDetails = animations.map((clip, index) => {
    const channels = { position: 0, quaternion: 0, scale: 0, rotation: 0, morphTargetInfluences: 0, other: 0 };
    for (const track of clip?.tracks || []) channels[getTrackPath(track)] += 1;
    return {
      index,
      name: clip?.name || ("Animation " + (index + 1)),
      duration: Number.isFinite(clip?.duration) ? clip.duration : 0,
      trackCount: Array.isArray(clip?.tracks) ? clip.tracks.length : 0,
      channels,
      semantic: classifyAnimationClip(clip?.name)
    };
  });

  const availableStates = Object.fromEntries(
    CHARACTER_STATES.map((state) => [state, clipDetails.filter((clip) => clip.semantic === state).map((clip) => clip.name)])
  );
  const issues = [];
  if (!meshes.length) issues.push({ severity: "warning", code: "NO_MESHES", message: "No renderable meshes were found." });
  if (!skinnedMeshes.length) issues.push({ severity: "warning", code: "NO_SKINNED_MESH", message: "No SkinnedMesh was found. The model is not ready for skeletal animation." });
  if (skinnedMeshes.length && !bones.size) issues.push({ severity: "error", code: "SKIN_WITHOUT_BONES", message: "A skinned mesh exists but its skeleton has no bones." });
  for (const mesh of skinnedMeshes) {
    if (!mesh.geometry?.getAttribute?.("skinIndex") || !mesh.geometry?.getAttribute?.("skinWeight")) {
      issues.push({
        severity: "error",
        code: "SKIN_ATTRIBUTES_MISSING",
        message: "Skinned mesh " + (mesh.name || mesh.uuid) + " is missing skinIndex or skinWeight vertex attributes."
      });
    }
  }
  if (!animations.length) issues.push({ severity: "warning", code: "NO_ANIMATIONS", message: "No animation clips were embedded in this model." });
  for (const state of ["idle", "walk", "run", "jump", "interact"]) {
    if (!availableStates[state].length) {
      issues.push({ severity: "info", code: "CLIP_" + state.toUpperCase() + "_MISSING", message: "No clip was recognized for " + state + ". Add or rename a suitable animation clip." });
    }
  }

  return {
    schema: "igs.character-audit.v1",
    name: root.name || "Unnamed character",
    nodes: nodeCount,
    meshCount: meshes.length,
    skinnedMeshCount: skinnedMeshes.length,
    vertexCount,
    materialCount: materials.size,
    morphMeshCount,
    boneCount: bones.size,
    boneNames: [...bones.values()].map((bone) => bone.name || bone.uuid),
    animations: clipDetails,
    availableStates,
    rigReady: skinnedMeshes.length > 0 && bones.size > 0 &&
      skinnedMeshes.every((mesh) => mesh.geometry?.getAttribute?.("skinIndex") && mesh.geometry?.getAttribute?.("skinWeight")),
    issues
  };
}

export function createCharacterAnimator(THREE, root, clips = [], options = {}) {
  if (!THREE?.AnimationMixer || !root || typeof root.traverse !== "function") {
    throw new TypeError("createCharacterAnimator requires Three.js and a character Object3D root.");
  }
  if (!Array.isArray(clips)) throw new TypeError("clips must be an array.");
  const fadeSeconds = Number.isFinite(options.fadeSeconds) ? Math.max(0, options.fadeSeconds) : 0.22;
  const mixer = new THREE.AnimationMixer(root);
  const semanticClips = new Map();
  const knownActions = new Set();

  for (const clip of clips) {
    const semantic = classifyAnimationClip(clip?.name);
    if (semantic && !semanticClips.has(semantic)) semanticClips.set(semantic, clip);
  }

  let currentAction = null;
  let currentState = "none";
  let oneShotAction = null;
  let oneShotSemantic = null;
  let oneShotReturnState = "idle";
  let locomotionState = semanticClips.has("idle") ? "idle" : (semanticClips.has("walk") ? "walk" : "none");
  let playbackRate = 1;
  let disposed = false;

  function ensureUsable() {
    if (disposed) throw new Error("CharacterAnimator has been disposed.");
  }

  function transitionTo(clip, state, settings = {}) {
    ensureUsable();
    if (!clip) return false;
    const duration = Number.isFinite(settings.fadeSeconds) ? Math.max(0, settings.fadeSeconds) : fadeSeconds;
    const loop = settings.loop !== false;
    const restart = settings.restart === true;
    const action = mixer.clipAction(clip);
    knownActions.add(action);
    if (action === currentAction && !restart && !oneShotAction) {
      currentState = state;
      return true;
    }

    const previous = currentAction;
    action.enabled = true;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.setEffectiveTimeScale(playbackRate);
    action.setEffectiveWeight(1);
    action.play();

    if (previous && previous !== action) previous.crossFadeTo(action, duration, false);
    else action.fadeIn(duration);

    currentAction = action;
    currentState = state;
    return true;
  }

  function playLoop(state, settings = {}) {
    const clip = semanticClips.get(state);
    if (!clip) return false;
    if (oneShotAction) {
      oneShotAction = null;
      oneShotSemantic = null;
    }
    const result = transitionTo(clip, state, { ...settings, loop: true });
    if (result) locomotionState = state;
    return result;
  }

  function playOneShot(state, settings = {}) {
    const clip = semanticClips.get(state);
    if (!clip) return false;
    const returnState = settings.returnState || locomotionState || "idle";
    const result = transitionTo(clip, state, { ...settings, loop: false, restart: true });
    if (result) {
      oneShotAction = currentAction;
      oneShotSemantic = state;
      oneShotReturnState = returnState;
    }
    return result;
  }

  function onFinished(event) {
    if (event?.action !== oneShotAction) return;
    oneShotAction = null;
    oneShotSemantic = null;
    const next = oneShotReturnState;
    if (next !== "none" && semanticClips.has(next)) playLoop(next);
    else {
      currentAction = null;
      currentState = "none";
    }
  }

  mixer.addEventListener("finished", onFinished);

  const api = {
    mixer,
    get state() { return currentState; },
    get locomotion() { return locomotionState; },
    get availableStates() { return [...semanticClips.keys()]; },

    setState(state, settings = {}) {
      if (["jump", "land", "interact"].includes(state)) return playOneShot(state, settings);
      if (["idle", "walk", "run"].includes(state)) return playLoop(state, settings);
      throw new TypeError("Unsupported character state: " + state);
    },

    setLocomotion({ speed = 0, grounded = true, walkThreshold = 0.08, runThreshold = 4.5 } = {}) {
      ensureUsable();
      if (![speed, walkThreshold, runThreshold].every(Number.isFinite) || walkThreshold < 0 || runThreshold <= walkThreshold) {
        throw new TypeError("Locomotion speed and thresholds must be finite, with runThreshold greater than walkThreshold.");
      }
      const desired = speed >= runThreshold ? "run" : (speed > walkThreshold ? "walk" : "idle");
      if (semanticClips.has(desired)) locomotionState = desired;

      if (!grounded) {
        if (oneShotSemantic !== "jump" && semanticClips.has("jump")) return playOneShot("jump", { returnState: locomotionState });
        return oneShotSemantic === "jump";
      }

      if (oneShotSemantic === "jump") {
        oneShotAction = null;
        oneShotSemantic = null;
        if (semanticClips.has("land")) return playOneShot("land", { returnState: locomotionState });
      }
      if (oneShotSemantic) return true;
      return playLoop(desired);
    },

    jump(settings = {}) {
      ensureUsable();
      return playOneShot("jump", { returnState: locomotionState, ...settings });
    },

    interact(settings = {}) {
      ensureUsable();
      return playOneShot("interact", { returnState: locomotionState, ...settings });
    },

    playClip(nameOrIndex, settings = {}) {
      ensureUsable();
      const clip = typeof nameOrIndex === "number" ? clips[nameOrIndex] : clips.find((item) => item?.name === nameOrIndex);
      if (!clip) return false;
      return transitionTo(clip, clip.name || "custom", {
        loop: settings.loop !== false,
        restart: settings.restart !== false,
        fadeSeconds: settings.fadeSeconds
      });
    },

    stop() {
      ensureUsable();
      mixer.stopAllAction();
      currentAction = null;
      oneShotAction = null;
      oneShotSemantic = null;
      currentState = "stopped";
      return true;
    },

    setPlaybackRate(rate) {
      ensureUsable();
      if (!Number.isFinite(rate) || rate < 0.1 || rate > 3) throw new RangeError("Playback rate must be between 0.1 and 3.");
      playbackRate = rate;
      for (const action of knownActions) action.setEffectiveTimeScale(rate);
      return playbackRate;
    },

    update(deltaSeconds) {
      ensureUsable();
      if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return;
      mixer.update(Math.min(deltaSeconds, 0.1));
    },

    dispose() {
      if (disposed) return;
      mixer.removeEventListener("finished", onFinished);
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      knownActions.clear();
      currentAction = null;
      oneShotAction = null;
      oneShotSemantic = null;
      disposed = true;
    }
  };

  if (options.autoPlay !== false && locomotionState !== "none") playLoop(locomotionState, { fadeSeconds: 0 });
  return api;
}
