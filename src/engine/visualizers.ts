import type {
  CanvasTelemetry,
  LayerConfig,
  SpatialZone,
  StereoFeatureFrame,
  VisualizationMethodId,
} from '../types/lab';

interface IsobarWave {
  radius: number;
  strength: number;
  panSkew: number;
  subRatio: number;
}

interface FlowParticle {
  x: number;
  y: number;
  px: number;
  py: number;
  age: number;
  maxAge: number;
}

export interface VisualizerRuntimeState {
  isobars: IsobarWave[];
  particles: FlowParticle[];
  lastOnsetTime: number;
  prevFrameLuma: Float32Array | null;
}

export function createVisualizerRuntimeState(): VisualizerRuntimeState {
  const particles: FlowParticle[] = [];
  for (let i = 0; i < 84; i++) {
    const x = ((i * 73) % 100) / 100;
    const y = ((i * 41 + 17) % 100) / 100;
    particles.push({
      x,
      y,
      px: x,
      py: y,
      age: (i * 7) % 60,
      maxAge: 45 + (i % 35),
    });
  }

  return {
    isobars: [
      { radius: 0.28, strength: 0.5, panSkew: 0, subRatio: 0.4 },
      { radius: 0.56, strength: 0.35, panSkew: 0.1, subRatio: 0.6 },
    ],
    particles,
    lastOnsetTime: -1,
    prevFrameLuma: null,
  };
}

interface ZoneRect {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function resolveZoneRect(zone: SpatialZone, w: number, h: number): ZoneRect {
  if (zone === 'center') {
    const rx = w * 0.28;
    const ry = h * 0.32;
    return {
      cx: w * 0.5,
      cy: h * 0.46,
      rx,
      ry,
      top: h * 0.14,
      bottom: h * 0.78,
      left: w * 0.22,
      right: w * 0.78,
    };
  }
  if (zone === 'horizon') {
    return {
      cx: w * 0.5,
      cy: h * 0.8,
      rx: w * 0.49,
      ry: h * 0.19,
      top: h * 0.6,
      bottom: h * 0.98,
      left: w * 0.02,
      right: w * 0.98,
    };
  }
  if (zone === 'perimeter') {
    return {
      cx: w * 0.5,
      cy: h * 0.49,
      rx: w * 0.46,
      ry: h * 0.44,
      top: h * 0.04,
      bottom: h * 0.94,
      left: w * 0.04,
      right: w * 0.96,
    };
  }
  return {
    cx: w * 0.5,
    cy: h * 0.5,
    rx: w * 0.47,
    ry: h * 0.45,
    top: h * 0.04,
    bottom: h * 0.96,
    left: w * 0.04,
    right: w * 0.96,
  };
}

/**
 * 1. Phase-Coherence Lissajous Caustics
 * Strictly driven by L/R phase-space rotation (Mid-Side), stereo width, and pan drift.
 */
function renderCaustics(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;
  const n = feat.leftSamples.length;
  if (n < 4) return;

  const widthBoost = 0.32 + feat.stereoWidth * 1.05 * sens;
  const monoPinch = Math.max(0.18, 1 - Math.max(0, feat.phaseCoherence) * 0.55);
  const panShiftX = feat.panBalance * z.rx * 0.22;

  ctx.save();
  ctx.translate(z.cx + panShiftX, z.cy);

  // Subtle stereo phase reference ellipse
  ctx.beginPath();
  ctx.ellipse(
    0,
    0,
    z.rx * (0.28 + feat.stereoWidth * 0.52),
    z.ry * (0.35 + feat.midRms * 0.35),
    feat.panBalance * 0.35,
    0,
    Math.PI * 2,
  );
  ctx.strokeStyle = `rgba(34, 211, 238, ${0.14 * layer.opacity})`;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Three refractive Mid-Side caustic ribbons
  const ribbonCount = 3;
  for (let r = 0; r < ribbonCount; r++) {
    const phaseShift = r * 4;
    const scale = 0.72 + r * 0.16;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const l = feat.leftSamples[(i + phaseShift) % n];
      const rSample = feat.rightSamples[(i + phaseShift * 2) % n];
      const mid = (l + rSample) * 0.7071;
      const side = (l - rSample) * 0.7071;

      const angle = (i / n) * Math.PI * 2 + timeSec * (0.35 + r * 0.12);
      const x =
        (side * widthBoost * 1.45 + Math.cos(angle) * 0.28 * monoPinch) *
        z.rx *
        scale;
      const y =
        (-mid * (0.78 + feat.rms * 0.65) * sens + Math.sin(angle * 2) * 0.14) *
        z.ry *
        scale;

      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const hue = 186 + r * 11 + feat.spectralCentroid * 16;
    const alpha = Math.min(0.95, (0.68 - r * 0.14) * layer.opacity);
    ctx.strokeStyle = `hsla(${hue}, 90%, ${70 - r * 6}%, ${alpha})`;
    ctx.lineWidth = 2.1 - r * 0.35;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 2. Chroma-Tension Geodesic Web
 * Strictly driven by 12-bin octave-folded pitch chroma and dissonance roughness.
 */
function renderGeodesic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;
  const radius = Math.min(z.rx, z.ry) * 0.86;
  const rot = timeSec * 0.14 + feat.panBalance * 0.3;

  const nodes: { x: number; y: number; e: number }[] = [];
  for (let p = 0; p < 12; p++) {
    const e = Math.min(1, feat.chroma[p] * sens);
    const angle = (p / 12) * Math.PI * 2 - Math.PI / 2 + rot;
    const r = radius * (0.58 + e * 0.42);
    nodes.push({
      x: z.cx + Math.cos(angle) * r,
      y: z.cy + Math.sin(angle) * r,
      e,
    });
  }

  ctx.save();
  // Outer geodesic polygon
  ctx.beginPath();
  nodes.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.strokeStyle = `rgba(245, 158, 11, ${0.26 * layer.opacity})`;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Interval chords: consonant 5ths curve inward smoothly; dissonant tension fractures
  for (let i = 0; i < 12; i++) {
    if (nodes[i].e < 0.22) continue;
    for (let j = i + 1; j < 12; j++) {
      if (nodes[j].e < 0.22) continue;
      const interval = Math.min((j - i + 12) % 12, (i - j + 12) % 12);
      const isConsonant = interval === 5 || interval === 4 || interval === 3;
      const isDissonant = interval === 1 || interval === 6;
      if (!isConsonant && !isDissonant) continue;

      const pairEnergy = nodes[i].e * nodes[j].e;
      ctx.beginPath();
      ctx.moveTo(nodes[i].x, nodes[i].y);
      if (isConsonant) {
        const pull = 0.28 + (1 - feat.chromaTension) * 0.4;
        const cpx = z.cx + ((nodes[i].x + nodes[j].x) * 0.5 - z.cx) * pull;
        const cpy = z.cy + ((nodes[i].y + nodes[j].y) * 0.5 - z.cy) * pull;
        ctx.quadraticCurveTo(cpx, cpy, nodes[j].x, nodes[j].y);
        ctx.strokeStyle = `hsla(38, 92%, 62%, ${Math.min(0.85, pairEnergy * 0.85 * layer.opacity)})`;
        ctx.lineWidth = 1.2 + pairEnergy * 1.1;
      } else {
        const jitter = feat.chromaTension * 14 * sens;
        const mx = (nodes[i].x + nodes[j].x) * 0.5 + Math.sin(timeSec * 9 + i) * jitter;
        const my = (nodes[i].y + nodes[j].y) * 0.5 + Math.cos(timeSec * 9 + j) * jitter;
        ctx.lineTo(mx, my);
        ctx.lineTo(nodes[j].x, nodes[j].y);
        ctx.strokeStyle = `hsla(14, 88%, 62%, ${Math.min(0.75, pairEnergy * (0.4 + feat.chromaTension * 0.6) * layer.opacity)})`;
        ctx.lineWidth = 1.0 + feat.chromaTension * 0.9;
      }
      ctx.stroke();
    }
  }

  // 12 pitch-class nodes
  for (let p = 0; p < 12; p++) {
    const pt = nodes[p];
    const r = 2.0 + pt.e * 4.5;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${42 - feat.chromaTension * 18}, 95%, 68%, ${(0.35 + pt.e * 0.6) * layer.opacity})`;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 3. Transient Pressure Isobars
 * Strictly driven by positive spectral flux, onset pulse, and sub-bass pressure.
 */
function renderIsobars(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  runtime: VisualizerRuntimeState,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;

  // Spawn new pressure front on onset impulse
  if (
    (feat.onsetPulse > 0.35 || feat.spectralFlux > 0.42) &&
    timeSec - runtime.lastOnsetTime > 0.22
  ) {
    runtime.lastOnsetTime = timeSec;
    runtime.isobars.push({
      radius: layer.zone === 'perimeter' ? 0.52 : 0.14,
      strength: Math.min(1, (0.45 + feat.spectralFlux * 0.65) * sens),
      panSkew: feat.panBalance,
      subRatio: feat.subBass,
    });
    if (runtime.isobars.length > 9) {
      runtime.isobars.shift();
    }
  }

  // Advance wavefronts
  for (let i = runtime.isobars.length - 1; i >= 0; i--) {
    const wave = runtime.isobars[i];
    wave.radius += 0.0085 + feat.spectralFlux * 0.012;
    wave.strength *= 0.975;
    if (wave.radius > 1.08 || wave.strength < 0.05) {
      runtime.isobars.splice(i, 1);
    }
  }

  // Keep steady baseline contour set even in low-flux passages
  const staticCount = 3;
  ctx.save();
  for (let s = 0; s < staticCount; s++) {
    const baseR =
      layer.zone === 'perimeter'
        ? 0.64 + s * 0.14 + feat.subBass * 0.05 * sens
        : 0.34 + s * 0.22 + feat.subBass * 0.08 * sens;
    drawDeformedIsobar(
      ctx,
      z,
      baseR,
      (0.22 + feat.subBass * 0.25) * layer.opacity,
      feat,
      timeSec + s * 1.1,
      1.0 + feat.subBass * 0.9,
      210 + s * 8,
    );
  }

  for (const wave of runtime.isobars) {
    drawDeformedIsobar(
      ctx,
      z,
      wave.radius,
      wave.strength * 0.72 * layer.opacity,
      feat,
      timeSec * 1.4,
      1.2 + wave.subRatio * 1.6,
      198 + wave.subRatio * 24,
    );
  }
  ctx.restore();
}

function drawDeformedIsobar(
  ctx: CanvasRenderingContext2D,
  z: ZoneRect,
  normR: number,
  alpha: number,
  feat: StereoFeatureFrame,
  phase: number,
  lineWidth: number,
  hue: number,
): void {
  const steps = 72;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const barkIdx = i % feat.barkBands.length;
    const barkMod = (feat.barkBands[barkIdx] - 0.3) * 0.075;
    const harmonic =
      Math.sin(theta * 3 + phase) * 0.025 * (0.4 + feat.subBass) +
      Math.cos(theta * 5 - phase * 0.7) * 0.015 * feat.spectralFlux;
    const rMod = Math.max(0.08, normR + barkMod + harmonic);
    const x = z.cx + feat.panBalance * z.rx * 0.1 + Math.cos(theta) * z.rx * rMod;
    const y = z.cy + Math.sin(theta) * z.ry * rMod;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = `hsla(${hue}, 80%, 64%, ${Math.max(0, Math.min(0.9, alpha))})`;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

/**
 * 4. Spectral-Flatness Moiré Interference
 * Strictly driven by Wiener entropy (spectral flatness), rolloff, and air shimmer.
 */
function renderMoire(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;
  const lineCount = Math.round(18 + feat.spectralRolloff * 18 * sens);
  const shear = 0.08 + feat.spectralCentroid * 0.42 + Math.sin(timeSec * 0.55) * 0.06;
  const jitter = feat.spectralFlatness * 10 * sens;

  ctx.save();
  ctx.beginPath();
  ctx.rect(z.left, z.top, z.right - z.left, z.bottom - z.top);
  ctx.clip();

  const span = Math.hypot(z.rx, z.ry) * 1.45;
  const spacing = (span * 2) / Math.max(10, lineCount);

  for (let lattice = 0; lattice < 2; lattice++) {
    ctx.save();
    ctx.translate(z.cx, z.cy);
    const angle = lattice === 0 ? -shear * 0.5 : shear * 0.5 + feat.stereoWidth * 0.18;
    ctx.rotate(angle);

    const hue = lattice === 0 ? 158 : 178 + feat.airShimmer * 24;
    const alpha = (0.16 + feat.airShimmer * 0.24 + feat.spectralFlatness * 0.2) * layer.opacity;
    ctx.strokeStyle = `hsla(${hue}, 68%, 58%, ${Math.min(0.7, alpha)})`;
    ctx.lineWidth = 0.85 + feat.spectralFlatness * 0.65;

    ctx.beginPath();
    for (let i = -lineCount / 2; i <= lineCount / 2; i++) {
      const offset = i * spacing + ((timeSec * (lattice === 0 ? 14 : -11)) % spacing);
      const waveAmp = 3 + jitter * Math.sin(i * 0.8 + timeSec * 3.2);
      ctx.moveTo(-span, offset);
      ctx.quadraticCurveTo(0, offset + waveAmp, span, offset);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 5. Bark-Band Horizon Strata
 * Strictly driven by 8 perceptual Bark-scale bands and per-band L/R pan balance.
 */
function renderStrata(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;
  const bands = feat.barkBands;
  const pans = feat.barkPans;
  const count = bands.length;
  const width = z.right - z.left;
  const height = z.bottom - z.top;
  const cols = 44;

  ctx.save();
  for (let b = 0; b < count; b++) {
    const depth = b / Math.max(1, count - 1); // 0 = deep sub back, 1 = high front
    const baselineY = z.top + height * (0.38 + depth * 0.58);
    const energy = bands[b] * sens;
    const panPeakX = 0.5 + pans[b] * 0.34;
    const peakHeight = height * (0.16 + energy * 0.32) * (1 - depth * 0.22);

    ctx.beginPath();
    ctx.moveTo(z.left, z.bottom);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = z.left + u * width;
      const dist = (u - panPeakX) / (0.22 + (1 - depth) * 0.16);
      const ridge = Math.exp(-dist * dist);
      const ripple =
        Math.sin(u * (8 + b * 2.2) + timeSec * (0.9 + b * 0.25)) *
        (2.5 + energy * 8);
      const y = baselineY - ridge * peakHeight - Math.abs(ripple) * 0.45;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(z.right, z.bottom);
    ctx.closePath();

    const hue = 228 - depth * 36;
    const light = 22 + depth * 28 + energy * 12;
    ctx.fillStyle = `hsla(${hue}, 58%, ${light}%, ${(0.18 + depth * 0.14) * layer.opacity})`;
    ctx.fill();

    ctx.strokeStyle = `hsla(${hue}, 78%, ${54 + depth * 18}%, ${(0.42 + energy * 0.42) * layer.opacity})`;
    ctx.lineWidth = 1.0 + (1 - depth) * 0.6;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 6. Harmonic Vector Flow-Field
 * Strictly driven by curl frequency (spectral centroid), pan drift, and transient flux.
 */
function renderFlowField(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  runtime: VisualizerRuntimeState,
  timeSec: number,
): void {
  const z = resolveZoneRect(layer.zone, w, h);
  const sens = layer.sensitivity;
  const width = z.right - z.left;
  const height = z.bottom - z.top;

  const curlScale = 2.4 + feat.spectralCentroid * 4.2;
  const speed = (0.0045 + feat.spectralFlux * 0.012 + feat.rms * 0.004) * sens;
  const panDriftX = feat.panBalance * 0.0065 * sens;

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < runtime.particles.length; i++) {
    const p = runtime.particles[i];
    p.px = p.x;
    p.py = p.y;

    const angle =
      Math.sin(p.x * curlScale + timeSec * 0.85) * Math.PI +
      Math.cos(p.y * curlScale - timeSec * 0.65) * Math.PI * 0.7;

    p.x += Math.cos(angle) * speed + panDriftX;
    p.y += Math.sin(angle) * speed;
    p.age++;

    const wrapped = p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.age > p.maxAge;
    if (wrapped) {
      p.x = ((i * 37 + timeSec * 19) % 100) / 100;
      p.y = ((i * 53 + timeSec * 13) % 100) / 100;
      p.px = p.x;
      p.py = p.y;
      p.age = 0;
      continue;
    }

    const lifeFade = Math.sin((p.age / p.maxAge) * Math.PI);
    const sx = z.left + p.px * width;
    const sy = z.top + p.py * height;
    const ex = z.left + p.x * width;
    const ey = z.top + p.y * height;

    const hue = 342 + (i % 18) * 2.2 + feat.stereoWidth * 18;
    const alpha = lifeFade * (0.42 + feat.spectralFlux * 0.45) * layer.opacity;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = `hsla(${hue % 360}, 82%, 64%, ${Math.min(0.85, alpha)})`;
    ctx.lineWidth = 1.1 + feat.onsetPulse * 1.1;
    ctx.stroke();
  }
  ctx.restore();
}

export function renderMethodLayer(
  methodId: VisualizationMethodId,
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  feat: StereoFeatureFrame,
  layer: LayerConfig,
  runtime: VisualizerRuntimeState,
  timeSec: number,
): void {
  switch (methodId) {
    case 'caustics':
      renderCaustics(ctx, w, h, feat, layer, timeSec);
      break;
    case 'geodesic':
      renderGeodesic(ctx, w, h, feat, layer, timeSec);
      break;
    case 'isobars':
      renderIsobars(ctx, w, h, feat, layer, runtime, timeSec);
      break;
    case 'moire':
      renderMoire(ctx, w, h, feat, layer, timeSec);
      break;
    case 'strata':
      renderStrata(ctx, w, h, feat, layer, timeSec);
      break;
    case 'flowfield':
      renderFlowField(ctx, w, h, feat, layer, runtime, timeSec);
      break;
  }
}

export interface RenderSuiteOptions {
  showReticle?: boolean;
  splitInspect?: boolean;
}

/**
 * Renders the full multi-layer visualization suite onto the main canvas.
 */
export function renderSuiteFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  layers: LayerConfig[],
  feat: StereoFeatureFrame,
  runtime: VisualizerRuntimeState,
  timeSec: number,
  options: RenderSuiteOptions = {},
): void {
  // Subtle optical persistence trail (dark obsidian backdrop)
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = options.splitInspect ? '#090C11' : 'rgba(9, 12, 17, 0.32)';
  ctx.fillRect(0, 0, w, h);

  // Subtle calibrated optical reticle if enabled
  if (options.showReticle) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 16);
    ctx.lineTo(w * 0.5, h - 16);
    ctx.moveTo(16, h * 0.5);
    ctx.lineTo(w - 16, h * 0.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  }

  const active = layers.filter((l) => l.enabled);

  if (options.splitInspect && active.length >= 2) {
    // Render each active layer side-by-side in equal vertical columns for optical inspection
    const colW = w / active.length;
    active.forEach((layer, idx) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(idx * colW, 0, colW, h);
      ctx.clip();
      ctx.translate(idx * colW, 0);
      ctx.globalCompositeOperation = 'source-over';
      renderMethodLayer(layer.methodId, ctx, colW, h, feat, layer, runtime, timeSec);
      ctx.restore();

      if (idx > 0) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(idx * colW, 0);
        ctx.lineTo(idx * colW, h);
        ctx.stroke();
      }
    });
  } else {
    for (const layer of active) {
      ctx.save();
      ctx.globalCompositeOperation = layer.blendMode;
      renderMethodLayer(layer.methodId, ctx, w, h, feat, layer, runtime, timeSec);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Downsamples the rendered canvas onto a 64x36 probe buffer to directly measure
 * pixel occupancy, whiteout clipping, chromatic mud, contrast entropy, and motion delta.
 */
export function sampleCanvasTelemetry(
  sourceCanvas: HTMLCanvasElement,
  probeCanvas: HTMLCanvasElement,
  runtime: VisualizerRuntimeState,
  activeLayerCount: number,
): CanvasTelemetry {
  const pw = probeCanvas.width;
  const ph = probeCanvas.height;
  const pctx = probeCanvas.getContext('2d', { willReadFrequently: true });
  if (!pctx) {
    return {
      occupancy: 0.25,
      clippingRatio: 0,
      chromaticMudRatio: 0.1,
      contrastEntropy: 0.5,
      layerCollisionRatio: 0.15,
      visualMotionDelta: 0.3,
      isLiveSampled: false,
    };
  }

  pctx.drawImage(sourceCanvas, 0, 0, pw, ph);
  const { data } = pctx.getImageData(0, 0, pw, ph);
  const totalPixels = pw * ph;
  const lumaArr = new Float32Array(totalPixels);

  let litCount = 0;
  let clippedCount = 0;
  let muddyCount = 0;
  let edgeSum = 0;
  let motionSum = 0;

  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const r = data[o] / 255;
    const g = data[o + 1] / 255;
    const b = data[o + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumaArr[i] = luma;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0.01 ? (maxC - minC) / maxC : 0;

    if (luma > 0.1) {
      litCount++;
      if (luma > 0.85) clippedCount++;
      // Mid-to-high luminance with collapsed saturation signals chromatic wash / visual mud
      if (luma > 0.26 && sat < 0.22) muddyCount++;
    }

    if (i % pw > 0) {
      edgeSum += Math.abs(luma - lumaArr[i - 1]);
    }
    if (runtime.prevFrameLuma && i < runtime.prevFrameLuma.length) {
      motionSum += Math.abs(luma - runtime.prevFrameLuma[i]);
    }
  }

  runtime.prevFrameLuma = lumaArr;

  const occupancy = litCount / totalPixels;
  const clippingRatio = clippedCount / Math.max(1, totalPixels);
  const chromaticMudRatio = litCount > 10 ? muddyCount / litCount : 0;
  const contrastEntropy = Math.min(1, (edgeSum / totalPixels) * 14);
  const visualMotionDelta = Math.min(1, (motionSum / totalPixels) * 16);
  // Estimate collision ratio from combined occupancy and high-saturation overlap
  const layerCollisionRatio =
    activeLayerCount >= 2
      ? Math.min(1, Math.max(0, occupancy * 0.85 + clippingRatio * 2.5 - 0.14))
      : 0;

  return {
    occupancy,
    clippingRatio,
    chromaticMudRatio,
    contrastEntropy,
    layerCollisionRatio,
    visualMotionDelta,
    isLiveSampled: true,
  };
}

/**
 * Generates a crisp static thumbnail data URL for any layer stack on an offscreen canvas.
 */
export function renderSuiteThumbnail(
  layers: LayerConfig[],
  feat: StereoFeatureFrame,
  timeSec = 1.4,
): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 135;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const runtime = createVisualizerRuntimeState();
  ctx.fillStyle = '#090C11';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Run 4 quick warm-up frames so trails and flow-field lines are visible in the thumbnail
  for (let step = 0; step < 4; step++) {
    renderSuiteFrame(ctx, canvas.width, canvas.height, layers, feat, runtime, timeSec + step * 0.08, {
      showReticle: false,
      splitInspect: false,
    });
  }
  return canvas.toDataURL('image/png');
}
