import { useEffect } from 'react';
import type { VisualizerMode } from '../types/audio';

interface ShortcutHandlers {
  onTogglePlay: () => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onVolumeRelative: (delta: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleStudioTab: () => void;
  onToggleBypass: () => void;
  onSelectVisualizer: (mode: VisualizerMode) => void;
  onToggleFullscreen: () => void;
  onEscape: () => void;
  onToggleMiniMode: () => void;
  onOpenFiles: () => void;
  onToggleHelp: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        const inputType = (target as HTMLInputElement).type;
        if (inputType !== 'range' && inputType !== 'checkbox') {
          return;
        }
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handlers.onToggleMiniMode();
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handlers.onOpenFiles();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          handlers.onTogglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlers.onSeekRelative(-5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlers.onSeekRelative(5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          handlers.onVolumeRelative(0.05);
          break;
        case 'ArrowDown':
          e.preventDefault();
          handlers.onVolumeRelative(-0.05);
          break;
        case 'KeyM':
          handlers.onToggleMute();
          break;
        case 'KeyS':
          handlers.onToggleShuffle();
          break;
        case 'KeyR':
          handlers.onCycleRepeat();
          break;
        case 'KeyE':
          handlers.onToggleStudioTab();
          break;
        case 'KeyB':
          handlers.onToggleBypass();
          break;
        case 'Digit1':
          handlers.onSelectVisualizer('outrun');
          break;
        case 'Digit2':
          handlers.onSelectVisualizer('spectrum');
          break;
        case 'Digit3':
          handlers.onSelectVisualizer('oscilloscope');
          break;
        case 'Digit4':
          handlers.onSelectVisualizer('orbital');
          break;
        case 'Digit5':
          handlers.onSelectVisualizer('mandala');
          break;
        case 'KeyF':
          handlers.onToggleFullscreen();
          break;
        case 'Escape':
          handlers.onEscape();
          break;
        case 'Slash':
          if (e.shiftKey) {
            handlers.onToggleHelp();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
