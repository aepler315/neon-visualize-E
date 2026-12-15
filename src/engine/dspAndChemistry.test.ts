import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStereoFeatureState,
  extractStereoFeatures,
  synthesizeDeterministicStereoBuffers,
} from './stereoFeatures';
import {
  computePairwiseChemistryMatrix,
  evaluateSuiteChemistry,
  trackToAudioContext,
} from './chemistryEngine';
import { applySuitePreset, SUITE_PRESETS } from './methods';
import {
  createSeedExperiments,
  experimentsToCsv,
  generateSweepCandidates,
  runDeterministicTrial,
} from './experimentRunner';

test('extractStereoFeatures distinguishes mono correlation from out-of-phase stereo', () => {
  const n = 256;
  const bins = 256;
  const monoL = new Float32Array(n);
  const monoR = new Float32Array(n);
  const antiR = new Float32Array(n);
  const spec = new Float32Array(bins);
  spec[12] = 1.0;

  for (let i = 0; i < n; i++) {
    const s = Math.sin((2 * Math.PI * 440 * i) / 44100) * 0.5;
    monoL[i] = s;
    monoR[i] = s;
    antiR[i] = -s;
  }

  const monoFeat = extractStereoFeatures(
    { leftTime: monoL, rightTime: monoR, leftMag: spec, rightMag: spec, sampleRate: 44100, fftSize: 512 },
    createStereoFeatureState(),
  );
  assert.ok(monoFeat.phaseCoherence > 0.99, `expected mono coherence ~1, got ${monoFeat.phaseCoherence}`);
  assert.ok(monoFeat.stereoWidth < 0.01, `expected mono width ~0, got ${monoFeat.stereoWidth}`);

  const antiFeat = extractStereoFeatures(
    { leftTime: monoL, rightTime: antiR, leftMag: spec, rightMag: spec, sampleRate: 44100, fftSize: 512 },
    createStereoFeatureState(),
  );
  assert.ok(antiFeat.phaseCoherence < -0.99, `expected anti-phase coherence ~-1, got ${antiFeat.phaseCoherence}`);
  assert.ok(antiFeat.stereoWidth > 0.95, `expected anti-phase width ~1, got ${antiFeat.stereoWidth}`);
});

test('extractStereoFeatures distinguishes tonal sine from broadband flat noise', () => {
  const n = 256;
  const bins = 256;
  const silence = new Float32Array(n);
  const tonalSpec = new Float32Array(bins);
  tonalSpec[10] = 1.0; // ~861 Hz single tone

  const noiseSpec = new Float32Array(bins);
  for (let b = 1; b < bins; b++) noiseSpec[b] = 0.4;

  const tonal = extractStereoFeatures(
    { leftTime: silence, rightTime: silence, leftMag: tonalSpec, rightMag: tonalSpec, sampleRate: 44100, fftSize: 512 },
    createStereoFeatureState(),
  );
  const noise = extractStereoFeatures(
    { leftTime: silence, rightTime: silence, leftMag: noiseSpec, rightMag: noiseSpec, sampleRate: 44100, fftSize: 512 },
    createStereoFeatureState(),
  );

  assert.ok(tonal.spectralFlatness < 0.15, `expected low flatness for pure tone, got ${tonal.spectralFlatness}`);
  assert.ok(noise.spectralFlatness > 0.9, `expected high flatness for flat spectrum, got ${noise.spectralFlatness}`);
  assert.ok(Math.abs(tonal.centroidHz - (10 * 44100) / 512) < 5);
});

test('evaluateSuiteChemistry clearly separates high-chemistry pair from visual mud stack', () => {
  const cleanPair = applySuitePreset(SUITE_PRESETS[0]);
  const mudStack = applySuitePreset(SUITE_PRESETS[2]);
  const audio = trackToAudioContext('kinetic-break');

  const cleanEval = evaluateSuiteChemistry(cleanPair, audio);
  const mudEval = evaluateSuiteChemistry(mudStack, audio);

  assert.equal(cleanEval.verdict, 'high-chemistry');
  assert.ok(cleanEval.qualityScore >= 76, `expected clean quality >= 76, got ${cleanEval.qualityScore}`);
  assert.ok(cleanEval.visualMudIndex <= 32, `expected clean mud <= 32, got ${cleanEval.visualMudIndex}`);

  assert.equal(mudEval.verdict, 'visual-mud');
  assert.ok(mudEval.visualMudIndex > 64, `expected mud index > 64, got ${mudEval.visualMudIndex}`);
  assert.ok(cleanEval.qualityScore - mudEval.qualityScore > 30);
  assert.ok(cleanEval.findings.length > 0 && mudEval.findings.length > 0);
});

test('computePairwiseChemistryMatrix is symmetric and 6x6', () => {
  const matrix = computePairwiseChemistryMatrix('aether-pulse');
  assert.equal(matrix.length, 6);
  for (let i = 0; i < 6; i++) {
    assert.equal(matrix[i].length, 6);
    assert.equal(matrix[i][i].isDiagonal, true);
    for (let j = i + 1; j < 6; j++) {
      assert.equal(
        matrix[i][j].evaluation.qualityScore,
        matrix[j][i].evaluation.qualityScore,
        `matrix should be symmetric at (${i},${j})`,
      );
    }
  }
});

test('open-ended experiment sweep generator and deterministic trial runner are reproducible', () => {
  const seeds = createSeedExperiments();
  assert.equal(seeds.length, 4);

  const cfg = {
    strategy: 'evolutionary' as const,
    trialCount: 6,
    trackId: 'polyrhythmic-glass' as const,
    mutationRate: 0.45,
    exploreBlends: true,
    hypothesis: 'Test deterministic evolutionary sweep',
  };

  const c1 = generateSweepCandidates(cfg, seeds, 4242);
  const c2 = generateSweepCandidates(cfg, seeds, 4242);
  assert.equal(c1.length, 6);
  assert.deepEqual(c1, c2);

  for (const cand of c1) {
    const activeCount = cand.layers.filter((l) => l.enabled).length;
    assert.ok(activeCount >= 1 && activeCount <= 4);
  }

  const trialA = runDeterministicTrial(c1[0], 'polyrhythmic-glass', { id: 't1', source: 'sweep' });
  const trialB = runDeterministicTrial(c2[0], 'polyrhythmic-glass', { id: 't1', source: 'sweep' });
  assert.equal(trialA.evaluation.qualityScore, trialB.evaluation.qualityScore);
  assert.equal(trialA.evaluation.visualMudIndex, trialB.evaluation.visualMudIndex);

  const csv = experimentsToCsv([trialA, ...seeds]);
  assert.ok(csv.includes('QualityScore') && csv.includes(trialA.id));
});

test('synthesizeDeterministicStereoBuffers outputs bounded finite stereo samples', () => {
  const buf = synthesizeDeterministicStereoBuffers('subterranean-drift', 1.75);
  assert.equal(buf.leftTime.length, 256);
  for (let i = 0; i < buf.leftTime.length; i++) {
    assert.ok(Number.isFinite(buf.leftTime[i]) && Math.abs(buf.leftTime[i]) <= 1);
    assert.ok(Number.isFinite(buf.rightTime[i]) && Math.abs(buf.rightTime[i]) <= 1);
  }
});
