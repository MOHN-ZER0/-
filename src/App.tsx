/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { InventoryModal } from './components/InventoryModal';
import { MobileControls } from './components/MobileControls';
import { NotebookModal } from './components/NotebookModal';
import { NoteReaderModal } from './components/NoteReaderModal';
import { PaperMapModal } from './components/PaperMapModal';
import { PauseModal } from './components/PauseModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/gameEngine';
import {
  hasSavedGame,
  loadGameFromStorage,
  loadSettingsFromStorage,
  saveSettingsToStorage,
} from './game/saveSystem';
import { resolveControlMode } from './game/staminaBreathing';
import type { AllSettings, HudSnapshot, SaveData } from './game/types';
import { ArabicNotebookNarrator } from './game/voiceNarrator';

const INITIAL_HUD: HudSnapshot = {
  screen: 'title',
  phase: 'waking_cinematic',
  currentWorldId: 'plains_origin',
  worldTitle: 'السهول الأولى',
  objectiveSummary: '',
  objectiveCompleted: false,
  timeOfDay: 8.2,
  timePeriod: 'morning',
  dayCount: 1,
  weather: 'sunny',
  season: 'spring',
  biome: 'open_grasslands',
  stamina: 100,
  breathingState: 'rest',
  isExhausted: false,
  isSprinting: false,
  isCrouching: false,
  hasMap: false,
  hasFishingRod: false,
  holdingMap: false,
  holdingRod: false,
  mapZoomed: false,
  indoors: false,
  onBoat: false,
  boatSpeed: 0,
  fishing: {
    active: false,
    stage: 'idle',
    tension: 0,
    reelProgress: 0,
    nearVortex: false,
    statusText: null,
  },
  canSleepAtNight: false,
  rainbowActive: false,
  coldExposure: 0,
  heatExposure: 0,
  interactionPrompt: null,
  interactionVerb: null,
  interactionKey: 'E',
  notificationText: null,
  eyelidClose: 0,
  pointerLocked: false,
  fps: 60,
  loadedChunks: 0,
  storyStage: 0,
  discoveredCluesCount: 0,
  playerPos: { x: 0, y: 1.6, z: 0, yaw: -0.62 },
  cabinPos: { x: 196, z: -204, shiftCount: 0 },
};

type ActiveModalType =
  | null
  | 'settings'
  | 'inventory'
  | 'map'
  | 'note'
  | 'notebook';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const narratorRef = useRef<ArabicNotebookNarrator | null>(null);
  if (!narratorRef.current) {
    narratorRef.current = new ArabicNotebookNarrator();
  }

  const [settings, setSettings] = useState<AllSettings>(() => loadSettingsFromStorage());
  const [resolvedControl, setResolvedControl] = useState<'pc' | 'mobile'>(() =>
    resolveControlMode(loadSettingsFromStorage().gameplay.controlMode),
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [saveExists, setSaveExists] = useState<boolean>(() => hasSavedGame());
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [saveSnapshot, setSaveSnapshot] = useState<SaveData | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Sync language direction on html root
  useEffect(() => {
    const lang = settings.gameplay.language;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [settings.gameplay.language]);

  // Keep auto control mode responsive to viewport changes
  useEffect(() => {
    const updateMode = () => {
      setResolvedControl(resolveControlMode(settings.gameplay.controlMode));
    };
    updateMode();
    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, [settings.gameplay.controlMode]);

  const refreshSnapshot = useCallback(() => {
    const eng = engineRef.current;
    if (eng) {
      setSaveSnapshot({ ...eng.getSaveSnapshot() });
    }
  }, []);

  const openModal = useCallback((modal: Exclude<ActiveModalType, null>) => {
    const eng = engineRef.current;
    if (eng) {
      setSaveSnapshot({ ...eng.getSaveSnapshot() });
      eng.setModalOpen(true);
    }
    setActiveModal(modal);
  }, []);

  const closeModal = useCallback(() => {
    narratorRef.current?.stop();
    setActiveModal(null);
    setActiveNoteId(null);
    engineRef.current?.setModalOpen(false);
  }, []);

  const callbacksRef = useRef({
    openNote: (noteId: string) => {
      setActiveNoteId(noteId);
      openModal('note');
    },
    openNotebook: () => {
      openModal('notebook');
    },
    toggleMap: () => {
      setActiveModal((prev) => {
        const next = prev === 'map' ? null : 'map';
        if (next) {
          const eng = engineRef.current;
          if (eng) {
            setSaveSnapshot({ ...eng.getSaveSnapshot() });
            eng.setModalOpen(true);
          }
        } else {
          engineRef.current?.setModalOpen(false);
        }
        return next;
      });
    },
    toggleInventory: () => {
      setActiveModal((prev) => {
        const next = prev === 'inventory' ? null : 'inventory';
        if (next) {
          const eng = engineRef.current;
          if (eng) {
            setSaveSnapshot({ ...eng.getSaveSnapshot() });
            eng.setModalOpen(true);
          }
        } else {
          engineRef.current?.setModalOpen(false);
        }
        return next;
      });
    },
    pauseRequest: () => {
      narratorRef.current?.stop();
      setActiveModal(null);
      engineRef.current?.setModalOpen(false);
      engineRef.current?.setScreenState('paused');
    },
  });

  const pendingLaunchRef = useRef<'new' | 'continue' | 'autostart' | null>(null);

  // Mount Three.js WebGL Engine after first React paint so Preview never stalls
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      pendingLaunchRef.current = 'autostart';
    }

    let cancelled = false;
    let canvas: HTMLCanvasElement | null = null;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };

    let timerId = 0;
    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        if (cancelled || !canvasMountRef.current) return;
        const engine = new GameEngine(canvasMountRef.current, settings, {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onOpenNote: (noteId) => callbacksRef.current.openNote(noteId),
          onOpenNotebook: () => callbacksRef.current.openNotebook(),
          onToggleMap: () => callbacksRef.current.toggleMap(),
          onToggleInventory: () => callbacksRef.current.toggleInventory(),
          onPauseRequest: () => callbacksRef.current.pauseRequest(),
        });
        engineRef.current = engine;

        canvas = mountEl.querySelector('canvas');
        canvas?.addEventListener('webglcontextlost', onContextLost);
        canvas?.addEventListener('webglcontextrestored', onContextRestored);

        const pending = pendingLaunchRef.current;
        pendingLaunchRef.current = null;
        if (pending === 'autostart') {
          engine.startNewGame(true, false);
        } else if (pending === 'new') {
          engine.startNewGame(false, true);
        } else if (pending === 'continue') {
          const saved = loadGameFromStorage();
          if (saved) engine.continueGame(saved);
          else engine.startNewGame(false, true);
        }
      }, 40);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      narratorRef.current?.stop();
      canvas?.removeEventListener('webglcontextlost', onContextLost);
      canvas?.removeEventListener('webglcontextrestored', onContextRestored);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewGame = useCallback(() => {
    narratorRef.current?.stop();
    setActiveModal(null);
    if (!engineRef.current) {
      pendingLaunchRef.current = 'new';
      return;
    }
    engineRef.current.setModalOpen(false);
    engineRef.current.startNewGame(false);
  }, []);

  const handleContinue = useCallback(() => {
    const saved = loadGameFromStorage();
    if (!saved) {
      handleNewGame();
      return;
    }
    narratorRef.current?.stop();
    setActiveModal(null);
    if (!engineRef.current) {
      pendingLaunchRef.current = 'continue';
      return;
    }
    engineRef.current.setModalOpen(false);
    engineRef.current.continueGame(saved);
  }, [handleNewGame]);

  useEffect(() => {
    if (hud.screen !== 'title' || activeModal !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleNewGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.screen, activeModal, handleNewGame]);

  const handleSettingsChange = (next: AllSettings) => {
    setSettings(next);
    saveSettingsToStorage(next);
    engineRef.current?.updateSettings(next);
    if (next.gameplay.controlMode !== settings.gameplay.controlMode) {
      engineRef.current?.onControlModeChanged(next.gameplay.controlMode);
      setResolvedControl(resolveControlMode(next.gameplay.controlMode));
    }
  };

  const handleToggleLanguage = () => {
    const nextLang = settings.gameplay.language === 'ar' ? 'en' : 'ar';
    handleSettingsChange({
      ...settings,
      gameplay: { ...settings.gameplay, language: nextLang },
    });
  };

  const handleToggleMute = () => {
    handleSettingsChange({
      ...settings,
      audio: { ...settings.audio, muted: !settings.audio.muted },
    });
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e0c]">
      <div
        ref={canvasMountRef}
        data-testid="game-viewport"
        className="w-full h-full"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0e0c] text-[#ece8df] p-6 text-center">
          <div className="max-w-md">
            <h2 className="font-display text-2xl mb-2">WebGL Context Lost</h2>
            <p className="text-sm text-[#bdb39f]">
              Graphics context was suspended by the browser. Reload the page to resume exploration.
            </p>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {hud.screen === 'title' && activeModal === null && (
        <TitleScreen
          language={settings.gameplay.language}
          hasSave={saveExists}
          onNewGame={handleNewGame}
          onContinue={handleContinue}
          onOpenSettings={() => openModal('settings')}
          onToggleLanguage={handleToggleLanguage}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud.screen === 'playing' && (
        <GameHUD
          hud={hud}
          language={settings.gameplay.language}
          muted={settings.audio.muted}
          resolvedControlMode={resolvedControl}
          onToggleMap={() => engineRef.current?.toggleHandheldMap()}
          onToggleMapZoom={() => engineRef.current?.toggleMapZoom()}
          onToggleRod={() => engineRef.current?.toggleFishingRod()}
          onOpenNotebook={() => openModal('notebook')}
          onOpenInventory={() => openModal('inventory')}
          onOpenSettings={() => openModal('settings')}
          onPause={() => {
            closeModal();
            engineRef.current?.setScreenState('paused');
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Mobile Multi-Touch Overlay */}
      {hud.screen === 'playing' &&
        activeModal === null &&
        resolvedControl === 'mobile' && (
          <MobileControls
            language={settings.gameplay.language}
            opacity={settings.gameplay.mobileControlsOpacity}
            scale={settings.gameplay.mobileControlsScale}
            isCrouching={hud.isCrouching}
            isSprinting={hud.isSprinting}
            hasMap={hud.hasMap}
            hasFishingRod={hud.hasFishingRod}
            holdingMap={hud.holdingMap}
            holdingRod={hud.holdingRod}
            mapZoomed={hud.mapZoomed}
            onBoat={hud.onBoat}
            fridgePeek={hud.phase === 'fridge_peek'}
            fishing={hud.fishing}
            interactionPrompt={hud.interactionPrompt}
            onMove={(dx, dy) => engineRef.current?.setVirtualMove(dx, dy)}
            onLook={(dyaw, dpitch) => engineRef.current?.addVirtualLook(dyaw, dpitch)}
            onJump={() => engineRef.current?.triggerVirtualJump()}
            onSprintChange={(active) => engineRef.current?.setVirtualSprint(active)}
            onCrouchToggle={() => engineRef.current?.toggleCrouch()}
            onInteract={() => engineRef.current?.triggerVirtualInteract()}
            onExitFridgePeek={() => engineRef.current?.exitFridgePeek()}
            onToggleMap={() => engineRef.current?.toggleHandheldMap()}
            onToggleMapZoom={() => engineRef.current?.toggleMapZoom()}
            onCastOrReel={() => engineRef.current?.castOrReelFishing()}
            onFishingReelChange={(active) => engineRef.current?.setVirtualFishingReel(active)}
          />
        )}

      {/* Pause Menu */}
      {hud.screen === 'paused' && activeModal === null && (
        <PauseModal
          language={settings.gameplay.language}
          dayCount={hud.dayCount}
          shiftCount={hud.cabinPos.shiftCount}
          cluesCount={hud.discoveredCluesCount}
          onResume={() => engineRef.current?.setScreenState('playing')}
          onSave={() => {
            engineRef.current?.saveNow();
            setSaveExists(true);
          }}
          onOpenSettings={() => openModal('settings')}
          onReturnToTitle={() => {
            engineRef.current?.saveNow();
            setSaveExists(true);
            engineRef.current?.setScreenState('title');
          }}
        />
      )}

      {/* Hand-Drawn Paper Map (Accessible via Inventory Use) */}
      {activeModal === 'map' && saveSnapshot && (
        <PaperMapModal
          language={settings.gameplay.language}
          worldId={hud.currentWorldId}
          playerPos={hud.playerPos}
          cabinPos={hud.cabinPos}
          trail={saveSnapshot.trail}
          onClose={closeModal}
        />
      )}

      {/* Leather Field Notebook & Arabic Voice Narrator */}
      {activeModal === 'notebook' && saveSnapshot && narratorRef.current && (
        <NotebookModal
          language={settings.gameplay.language}
          currentWorldId={saveSnapshot.currentWorldId}
          unlockedWorlds={saveSnapshot.unlockedWorlds}
          completedWorlds={saveSnapshot.completedWorlds}
          readNotebookPages={saveSnapshot.readNotebookPages}
          questProgress={saveSnapshot.questProgress}
          fridge={saveSnapshot.fridge}
          audioSettings={settings.audio}
          narrator={narratorRef.current}
          onMarkPageRead={(pageId) => {
            engineRef.current?.markNotebookPageRead(pageId);
            refreshSnapshot();
          }}
          onRevealTruth={() => {
            engineRef.current?.revealMeadowTruth();
            refreshSnapshot();
          }}
          onClose={closeModal}
        />
      )}

      {/* Inventory Modal */}
      {activeModal === 'inventory' && saveSnapshot && (
        <InventoryModal
          language={settings.gameplay.language}
          items={saveSnapshot.inventory}
          onUseItem={(id) => {
            closeModal();
            engineRef.current?.useInventoryItem(id);
          }}
          onDropItem={(id) => {
            engineRef.current?.dropInventoryItem(id);
            refreshSnapshot();
          }}
          onClose={closeModal}
        />
      )}

      {/* Mystery Note Reader */}
      {activeModal === 'note' && activeNoteId && (
        <NoteReaderModal
          language={settings.gameplay.language}
          noteId={activeNoteId}
          onClose={closeModal}
        />
      )}

      {/* Settings Modal */}
      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={closeModal}
        />
      )}
    </main>
  );
}
