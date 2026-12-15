import { useEffect, useRef, useState } from 'react';
import { ExperimentsView } from './components/ExperimentsView';
import { LedgerView } from './components/LedgerView';
import { MatrixView } from './components/MatrixView';
import { StudioView } from './components/StudioView';
import { TopBar } from './components/TopBar';
import { createSeedExperiments } from './engine/experimentRunner';
import { createDefaultLayerStack, TRACK_BY_ID } from './engine/methods';
import {
  type AudioSourceKind,
  StereoAudioEngine,
} from './engine/stereoAudioEngine';
import {
  createStereoFeatureState,
  extractStereoFeatures,
  synthesizeDeterministicStereoBuffers,
} from './engine/stereoFeatures';
import { renderSuiteThumbnail } from './engine/visualizers';
import type {
  BuiltInTrackId,
  ChemistryEvaluation,
  ExperimentRecord,
  LayerConfig,
  StereoFeatureFrame,
  WorkspaceTab,
} from './types/lab';

const STORAGE_KEY = 'chromamix_lab_experiments_v1';

function buildSeedRecordsWithThumbnails(): ExperimentRecord[] {
  const seeds = createSeedExperiments();
  return seeds.map((rec, idx) => {
    const tId = (
      ['aether-pulse', 'polyrhythmic-glass', 'subterranean-drift', 'kinetic-break'].includes(
        rec.trackId,
      )
        ? rec.trackId
        : 'aether-pulse'
    ) as BuiltInTrackId;
    const buffers = synthesizeDeterministicStereoBuffers(tId, 1.1 + idx * 0.55);
    const feat = extractStereoFeatures(buffers, createStereoFeatureState(), 1.1);
    return {
      ...rec,
      thumbnailDataUrl: renderSuiteThumbnail(rec.layers, feat, 1.1 + idx * 0.3),
    };
  });
}

function loadInitialExperiments(): ExperimentRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExperimentRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors and initialize baselines
  }
  return buildSeedRecordsWithThumbnails();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [layers, setLayers] = useState<LayerConfig[]>(createDefaultLayerStack);
  const [trackId, setTrackId] = useState<BuiltInTrackId>('aether-pulse');
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioSourceKind, setAudioSourceKind] = useState<AudioSourceKind>('synth');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [experiments, setExperiments] = useState<ExperimentRecord[]>(loadInitialExperiments);
  const [lastRecordedMessage, setLastRecordedMessage] = useState<string | null>(null);
  const [seedParentRecord, setSeedParentRecord] = useState<ExperimentRecord | null>(null);

  const audioEngineRef = useRef<StereoAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new StereoAudioEngine();
  }
  const recordTriggerRef = useRef<(() => void) | null>(null);

  // Persist experiment ledger to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(experiments));
    } catch {
      // If thumbnails exceed storage quota, persist stripped records without thumbnails
      try {
        const compact = experiments.map(({ thumbnailDataUrl: _t, ...rest }) => rest);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
      } catch {
        // Ignore quota errors
      }
    }
  }, [experiments]);

  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  const handleTrackChange = (nextTrack: BuiltInTrackId) => {
    setTrackId(nextTrack);
    setAudioSourceKind('synth');
    setAudioError(null);
    audioEngineRef.current?.setTrack(nextTrack);
  };

  const handleTogglePlay = async () => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    setAudioError(null);
    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      try {
        await engine.play();
        setIsPlaying(true);
      } catch {
        setAudioError('Unable to start Web Audio output in this browser session.');
      }
    }
  };

  const handleUploadFile = async (file: File) => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    setAudioError(null);
    try {
      const name = await engine.loadAudioFile(file);
      setUploadedFileName(name);
      setAudioSourceKind('file');
      setIsPlaying(true);
    } catch {
      setAudioError('Could not decode that audio file. Please upload WAV, MP3, OGG, or FLAC.');
    }
  };

  const handleEnableMic = async () => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    setAudioError(null);
    try {
      await engine.enableMicrophone();
      setAudioSourceKind('mic');
      setIsPlaying(true);
    } catch {
      setAudioError('Microphone access was denied or unavailable.');
    }
  };

  const handleRecordStudioTrial = (payload: {
    title: string;
    hypothesis: string;
    evaluation: ChemistryEvaluation;
    featureFrame: StereoFeatureFrame;
    thumbnailDataUrl?: string;
  }) => {
    const record: ExperimentRecord = {
      id: `trial-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: payload.title,
      createdAt: new Date().toISOString(),
      source: 'manual',
      hypothesis: payload.hypothesis,
      trackId: audioSourceKind === 'file' ? 'uploaded-file' : trackId,
      trackTitle:
        audioSourceKind === 'file' && uploadedFileName
          ? uploadedFileName
          : audioSourceKind === 'mic'
            ? 'Live Stereo Input'
            : TRACK_BY_ID[trackId].title,
      layers: layers.map((l) => ({ ...l })),
      evaluation: payload.evaluation,
      audioSnapshot: {
        stereoWidth: Math.round(payload.featureFrame.stereoWidth * 100) / 100,
        phaseCoherence: Math.round(payload.featureFrame.phaseCoherence * 100) / 100,
        spectralFlux: Math.round(payload.featureFrame.spectralFlux * 100) / 100,
        spectralFlatness: Math.round(payload.featureFrame.spectralFlatness * 100) / 100,
        centroidHz: Math.round(payload.featureFrame.centroidHz),
        chromaTension: Math.round(payload.featureFrame.chromaTension * 100) / 100,
      },
      thumbnailDataUrl: payload.thumbnailDataUrl,
    };

    setExperiments((prev) => [record, ...prev]);
    setLastRecordedMessage(
      `Recorded "${record.title}" · Quality ${record.evaluation.qualityScore.toFixed(1)} · Mud ${record.evaluation.visualMudIndex.toFixed(1)}% (${record.evaluation.verdictLabel})`,
    );
  };

  const handleAppendTrial = (record: ExperimentRecord) => {
    setExperiments((prev) => [record, ...prev]);
  };

  const handleDeleteRecord = (id: string) => {
    setExperiments((prev) => prev.filter((r) => r.id !== id));
  };

  const handleResetBaselines = () => {
    setExperiments(buildSeedRecordsWithThumbnails());
  };

  const handleLoadLayersToStage = (
    nextLayers: LayerConfig[],
    nextTrackId: BuiltInTrackId,
  ) => {
    setLayers(nextLayers.map((l) => ({ ...l })));
    handleTrackChange(nextTrackId);
    setActiveTab('studio');
  };

  const handleMutateRecord = (record: ExperimentRecord) => {
    setSeedParentRecord(record);
    setActiveTab('experiments');
  };

  const handleTopBarPrimaryAction = () => {
    if (activeTab === 'studio' && recordTriggerRef.current) {
      recordTriggerRef.current();
    } else {
      setActiveTab('experiments');
    }
  };

  return (
    <div className="min-h-screen bg-[#090C11] text-[#E6EDF5]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        ledgerCount={experiments.length}
        onPrimaryAction={handleTopBarPrimaryAction}
        primaryActionLabel={activeTab === 'studio' ? 'Record Trial' : 'Run Sweep'}
      />

      {activeTab === 'studio' ? (
        <StudioView
          audioEngine={audioEngineRef.current}
          layers={layers}
          onLayersChange={setLayers}
          trackId={trackId}
          onTrackChange={handleTrackChange}
          isPlaying={isPlaying}
          onTogglePlay={() => void handleTogglePlay()}
          audioSourceKind={audioSourceKind}
          uploadedFileName={uploadedFileName}
          onUploadFile={handleUploadFile}
          onEnableMic={handleEnableMic}
          audioError={audioError}
          onRecordTrial={handleRecordStudioTrial}
          lastRecordedMessage={lastRecordedMessage}
          recordTriggerRef={recordTriggerRef}
        />
      ) : null}

      {activeTab === 'matrix' ? (
        <MatrixView
          trackId={trackId}
          onTrackChange={handleTrackChange}
          onLoadLayersToStage={handleLoadLayersToStage}
        />
      ) : null}

      {activeTab === 'experiments' ? (
        <ExperimentsView
          records={experiments}
          defaultTrackId={trackId}
          seedParentRecord={seedParentRecord}
          onClearSeedParent={() => setSeedParentRecord(null)}
          onAppendTrial={handleAppendTrial}
          onLoadLayersToStage={handleLoadLayersToStage}
        />
      ) : null}

      {activeTab === 'ledger' ? (
        <LedgerView
          records={experiments}
          onDeleteRecord={handleDeleteRecord}
          onResetBaselines={handleResetBaselines}
          onLoadLayersToStage={handleLoadLayersToStage}
          onMutateRecord={handleMutateRecord}
        />
      ) : null}
    </div>
  );
}
