export const DEFAULT_ADAPTIVE_PROFILES = [
  {
    id: "high",
    label: "High",
    maxPixelRatio: 1.75,
    shadows: true,
    disabledPasses: [],
    features: { particles: true, volumetricFog: true, ambientEffects: true }
  },
  {
    id: "balanced",
    label: "Balanced",
    maxPixelRatio: 1.4,
    shadows: true,
    disabledPasses: ["volumetric-fog"],
    features: { particles: true, volumetricFog: false, ambientEffects: true }
  },
  {
    id: "low",
    label: "Low",
    maxPixelRatio: 1.1,
    shadows: true,
    disabledPasses: ["volumetric-fog", "ssao"],
    features: { particles: false, volumetricFog: false, ambientEffects: true }
  },
  {
    id: "very-low",
    label: "Very Low",
    maxPixelRatio: 0.9,
    shadows: false,
    disabledPasses: ["volumetric-fog", "ssao", "bloom"],
    features: { particles: false, volumetricFog: false, ambientEffects: false }
  }
];

function validatePositive(value, label) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(label + " must be a positive finite number.");
  return value;
}

function validateNonNegative(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(label + " must be a non-negative finite number.");
  return value;
}

export function validateQualityProfiles(profiles) {
  if (!Array.isArray(profiles) || profiles.length < 2) {
    throw new TypeError("profiles must contain at least two quality levels, ordered highest to lowest.");
  }
  const ids = new Set();
  return profiles.map((profile, index) => {
    if (!profile || typeof profile !== "object" || typeof profile.id !== "string" || !profile.id.trim()) {
      throw new TypeError("Every quality profile needs a non-empty id.");
    }
    if (ids.has(profile.id)) throw new RangeError("Quality profile ids must be unique: " + profile.id);
    ids.add(profile.id);
    if (profile.maxPixelRatio !== undefined) validatePositive(profile.maxPixelRatio, profile.id + ".maxPixelRatio");
    if (profile.shadows !== undefined && typeof profile.shadows !== "boolean") {
      throw new TypeError(profile.id + ".shadows must be a boolean.");
    }
    if (profile.disabledPasses !== undefined &&
      (!Array.isArray(profile.disabledPasses) || profile.disabledPasses.some(name => typeof name !== "string" || !name.trim()))) {
      throw new TypeError(profile.id + ".disabledPasses must be an array of non-empty pass names.");
    }
    if (profile.features !== undefined) {
      if (!profile.features || typeof profile.features !== "object" || Array.isArray(profile.features)) {
        throw new TypeError(profile.id + ".features must be an object of boolean feature switches.");
      }
      for (const [name, enabled] of Object.entries(profile.features)) {
        if (!name.trim() || typeof enabled !== "boolean") {
          throw new TypeError(profile.id + ".features values must be booleans with non-empty names.");
        }
      }
    }
    return {
      ...profile,
      label: profile.label || profile.id,
      disabledPasses: [...(profile.disabledPasses || [])],
      features: { ...(profile.features || {}) },
      order: index
    };
  });
}

function summarizeSamples(values, targetFrameMs) {
  const sorted = [...values].sort((a, b) => a - b);
  const averageMs = values.reduce((sum, item) => sum + item, 0) / values.length;
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  return {
    sampleCount: values.length,
    averageMs,
    p95Ms,
    maxMs: sorted[sorted.length - 1],
    targetFrameMs,
    overBudgetFrames: values.filter(value => value > targetFrameMs).length
  };
}

export class AdaptiveQualityController {
  constructor(options = {}) {
    const profiles = validateQualityProfiles(options.profiles || DEFAULT_ADAPTIVE_PROFILES);
    const targetFps = validatePositive(options.targetFps ?? 60, "targetFps");
    const windowSamples = options.windowSamples ?? 30;
    const downgradeWindows = options.downgradeWindows ?? 2;
    const upgradeWindows = options.upgradeWindows ?? 6;
    const cooldownMs = options.cooldownMs ?? 8000;
    const overloadAverageRatio = options.overloadAverageRatio ?? 1.08;
    const overloadP95Ratio = options.overloadP95Ratio ?? 1.2;
    const recoveryAverageRatio = options.recoveryAverageRatio ?? 0.82;
    const recoveryP95Ratio = options.recoveryP95Ratio ?? 1.05;

    if (!Number.isInteger(windowSamples) || windowSamples < 2) throw new RangeError("windowSamples must be an integer >= 2.");
    if (!Number.isInteger(downgradeWindows) || downgradeWindows < 1) throw new RangeError("downgradeWindows must be an integer >= 1.");
    if (!Number.isInteger(upgradeWindows) || upgradeWindows < 1) throw new RangeError("upgradeWindows must be an integer >= 1.");
    validateNonNegative(cooldownMs, "cooldownMs");
    for (const [key, value] of Object.entries({
      overloadAverageRatio, overloadP95Ratio, recoveryAverageRatio, recoveryP95Ratio
    })) validatePositive(value, key);

    const initialProfileId = options.initialProfileId || "balanced";
    const initialIndex = profiles.findIndex(profile => profile.id === initialProfileId);
    if (initialIndex < 0) throw new RangeError("Unknown initial quality profile: " + initialProfileId);

    this.profiles = profiles;
    this.profileIndex = initialIndex;
    this.targetFps = targetFps;
    this.targetFrameMs = 1000 / targetFps;
    this.windowSamples = windowSamples;
    this.downgradeWindows = downgradeWindows;
    this.upgradeWindows = upgradeWindows;
    this.cooldownMs = cooldownMs;
    this.overloadAverageRatio = overloadAverageRatio;
    this.overloadP95Ratio = overloadP95Ratio;
    this.recoveryAverageRatio = recoveryAverageRatio;
    this.recoveryP95Ratio = recoveryP95Ratio;
    this.onProfileChange = typeof options.onProfileChange === "function" ? options.onProfileChange : null;

    this.samples = [];
    this.badWindows = 0;
    this.goodWindows = 0;
    this.lastWindow = null;
    this.lastChangeAt = Number.NEGATIVE_INFINITY;
    this.lastTimestamp = null;
    this.elapsedMs = 0;
    this.paused = false;
    this.lastCallbackError = null;
    this.lastDecision = "waiting-for-samples";
  }

  get currentProfile() {
    return this.profiles[this.profileIndex];
  }

  getProfile(id) {
    const profile = this.profiles.find(item => item.id === id);
    if (!profile) throw new RangeError("Unknown quality profile: " + id);
    return profile;
  }

  getSnapshot() {
    return {
      profileId: this.currentProfile.id,
      profileLabel: this.currentProfile.label,
      profileIndex: this.profileIndex,
      profileCount: this.profiles.length,
      targetFps: this.targetFps,
      targetFrameMs: this.targetFrameMs,
      windowSamples: this.samples.length,
      requiredWindowSamples: this.windowSamples,
      badWindows: this.badWindows,
      goodWindows: this.goodWindows,
      cooldownRemainingMs: this.lastTimestamp === null
        ? 0
        : Math.max(0, this.cooldownMs - (this.lastTimestamp - this.lastChangeAt)),
      paused: this.paused,
      lastWindow: this.lastWindow,
      lastDecision: this.lastDecision,
      lastCallbackError: this.lastCallbackError
    };
  }

  pause() {
    this.paused = true;
    this.lastDecision = "paused";
    return this.getSnapshot();
  }

  resume() {
    this.paused = false;
    this.samples.length = 0;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.lastDecision = "resumed-waiting-for-samples";
    return this.getSnapshot();
  }

  resetSamples() {
    this.samples.length = 0;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.lastWindow = null;
    this.lastDecision = "samples-reset";
    return this.getSnapshot();
  }

  setProfile(id, options = {}) {
    const nextIndex = this.profiles.findIndex(profile => profile.id === id);
    if (nextIndex < 0) throw new RangeError("Unknown quality profile: " + id);
    if (nextIndex === this.profileIndex) return { changed: false, profile: this.currentProfile, snapshot: this.getSnapshot() };

    const previous = this.currentProfile;
    this.profileIndex = nextIndex;
    const timestamp = options.timestampMs ?? this.lastTimestamp ?? this.elapsedMs;
    validateNonNegative(timestamp, "timestampMs");
    if (this.lastTimestamp !== null && timestamp < this.lastTimestamp) {
      throw new RangeError("timestampMs must be monotonic.");
    }
    this.lastChangeAt = timestamp;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.samples.length = 0;
    this.lastDecision = options.reason || "manual-profile-change";
    this._notify(previous, this.currentProfile, this.lastDecision);
    return {
      changed: true,
      previousProfile: previous,
      profile: this.currentProfile,
      snapshot: this.getSnapshot()
    };
  }

  recordFrame(frameDurationMs, timestampMs = undefined) {
    validateNonNegative(frameDurationMs, "frameDurationMs");
    const now = timestampMs === undefined ? this.elapsedMs + frameDurationMs : timestampMs;
    validateNonNegative(now, "timestampMs");
    if (this.lastTimestamp !== null && now < this.lastTimestamp) {
      throw new RangeError("timestampMs must be monotonic.");
    }
    this.lastTimestamp = now;
    this.elapsedMs = now;

    if (this.paused) return { ...this.getSnapshot(), changed: false, change: null };

    this.samples.push(frameDurationMs);
    if (this.samples.length < this.windowSamples) {
      return { ...this.getSnapshot(), changed: false, change: null };
    }

    this.lastWindow = summarizeSamples(this.samples, this.targetFrameMs);
    this.samples.length = 0;

    const overloaded =
      this.lastWindow.averageMs > this.targetFrameMs * this.overloadAverageRatio &&
      this.lastWindow.p95Ms > this.targetFrameMs * this.overloadP95Ratio;
    const recovered =
      this.lastWindow.averageMs < this.targetFrameMs * this.recoveryAverageRatio &&
      this.lastWindow.p95Ms < this.targetFrameMs * this.recoveryP95Ratio;

    if (overloaded) {
      this.badWindows++;
      this.goodWindows = 0;
      this.lastDecision = "sustained-over-budget";
    } else if (recovered) {
      this.goodWindows++;
      this.badWindows = 0;
      this.lastDecision = "sustained-headroom";
    } else {
      this.badWindows = 0;
      this.goodWindows = 0;
      this.lastDecision = "within-hysteresis-band";
    }

    const cooldownActive = now - this.lastChangeAt < this.cooldownMs;
    if (cooldownActive) {
      this.lastDecision = "cooldown";
      this.badWindows = 0;
      this.goodWindows = 0;
      return { ...this.getSnapshot(), changed: false, change: null };
    }

    if (this.badWindows >= this.downgradeWindows && this.profileIndex < this.profiles.length - 1) {
      return this._changeBy(1, now, "sustained-over-budget");
    }
    if (this.goodWindows >= this.upgradeWindows && this.profileIndex > 0) {
      return this._changeBy(-1, now, "sustained-headroom");
    }
    if (this.profileIndex === this.profiles.length - 1 && this.lastDecision === "sustained-over-budget") {
      this.lastDecision = "lowest-profile-still-over-budget";
    } else if (this.profileIndex === 0 && this.lastDecision === "sustained-headroom") {
      this.lastDecision = "highest-profile-has-headroom";
    }
    return { ...this.getSnapshot(), changed: false, change: null };
  }

  _changeBy(direction, now, reason) {
    const previous = this.currentProfile;
    this.profileIndex += direction;
    const next = this.currentProfile;
    this.lastChangeAt = now;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.lastDecision = reason;
    this._notify(previous, next, reason);
    const change = { previousProfileId: previous.id, profileId: next.id, reason, timestampMs: now };
    return { ...this.getSnapshot(), changed: true, change };
  }

  _notify(previous, next, reason) {
    this.lastCallbackError = null;
    if (!this.onProfileChange) return;
    try {
      this.onProfileChange(next, { previousProfile: previous, reason });
    } catch (error) {
      this.lastCallbackError = error instanceof Error ? error.message : String(error);
    }
  }
}

/**
 * Applies only explicitly declared quality controls and remembers their
 * initial state so a profile can be changed or restored without cumulative loss.
 */
export function createQualityApplier({ renderer, scene, composer } = {}) {
  if (!renderer || typeof renderer.setPixelRatio !== "function" || typeof renderer.getPixelRatio !== "function") {
    throw new TypeError("renderer must expose getPixelRatio() and setPixelRatio().");
  }
  if (!scene || typeof scene.traverse !== "function") throw new TypeError("scene must expose traverse().");

  const originalPixelRatio = validatePositive(renderer.getPixelRatio(), "renderer pixel ratio");
  const shadowMap = renderer.shadowMap || null;
  const originalShadowsEnabled = shadowMap?.enabled;
  const passes = Array.isArray(composer?.passes) ? composer.passes : [];
  const passStates = passes.map(pass => ({
    pass,
    name: pass?.name || pass?.constructor?.name || "UnknownPass",
    enabled: pass?.enabled !== false
  }));
  const featureObjects = [];
  scene.traverse(object => {
    const feature = object?.userData?.igsQualityFeature;
    if (typeof feature === "string" && feature.trim()) {
      featureObjects.push({ object, feature, visible: object.visible !== false });
    }
  });
  let disposed = false;

  function apply(profile) {
    if (disposed) throw new Error("Quality applier has been restored and disposed.");
    if (!profile || typeof profile !== "object" || typeof profile.id !== "string" || !profile.id.trim()) {
      throw new TypeError("profile must be a quality profile with an id.");
    }
    if (profile.maxPixelRatio !== undefined) validatePositive(profile.maxPixelRatio, "profile.maxPixelRatio");
    if (profile.shadows !== undefined && typeof profile.shadows !== "boolean") throw new TypeError("profile.shadows must be boolean.");
    const pixelRatioCap = profile.maxPixelRatio ?? originalPixelRatio;
    const pixelRatio = Math.min(originalPixelRatio, pixelRatioCap);
    renderer.setPixelRatio(pixelRatio);

    if (shadowMap && profile.shadows !== undefined) {
      shadowMap.enabled = profile.shadows ? originalShadowsEnabled : false;
    }

    const disabledPasses = new Set(profile.disabledPasses || []);
    let disabledPassCount = 0;
    for (const state of passStates) {
      state.pass.enabled = state.enabled && !disabledPasses.has(state.name);
      if (!state.pass.enabled) disabledPassCount++;
    }

    const features = profile.features || {};
    let disabledFeatureCount = 0;
    for (const state of featureObjects) {
      if (Object.prototype.hasOwnProperty.call(features, state.feature)) {
        state.object.visible = state.visible && features[state.feature];
        if (!state.object.visible) disabledFeatureCount++;
      }
    }
    return {
      profileId: profile.id,
      pixelRatio,
      shadowsEnabled: shadowMap?.enabled ?? null,
      disabledPassCount,
      disabledFeatureCount
    };
  }

  function restore() {
    if (disposed) return { restored: false };
    renderer.setPixelRatio(originalPixelRatio);
    if (shadowMap && originalShadowsEnabled !== undefined) shadowMap.enabled = originalShadowsEnabled;
    for (const state of passStates) state.pass.enabled = state.enabled;
    for (const state of featureObjects) state.object.visible = state.visible;
    disposed = true;
    return { restored: true, pixelRatio: originalPixelRatio, shadowsEnabled: shadowMap?.enabled ?? null };
  }

  return {
    apply,
    restore,
    get originalPixelRatio() { return originalPixelRatio; },
    get isRestored() { return disposed; }
  };
}
