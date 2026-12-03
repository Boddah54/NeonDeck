import React from 'react';
import {
  AudioWaveform,
  Globe,
  SlidersHorizontal,
  Tv,
  Keyboard,
  PictureInPicture2,
  ArrowDownToLine,
  Minus,
  Square,
  Copy,
  X,
} from 'lucide-react';

interface TitlebarProps {
  activeTab: 'stage' | 'stream' | 'studio';
  onTabChange: (tab: 'stage' | 'stream' | 'studio') => void;
  crtScanlines: boolean;
  onToggleCrt: () => void;
  onOpenShortcuts: () => void;
  onEnterMiniMode: () => void;
  onHideToTray: () => void;
  isMaximized: boolean;
  minimizeToTrayOnClose: boolean;
  onToggleMinimizeToTray: () => void;
}

export const Titlebar: React.FC<TitlebarProps> = React.memo(({
  activeTab,
  onTabChange,
  crtScanlines,
  onToggleCrt,
  onOpenShortcuts,
  onEnterMiniMode,
  onHideToTray,
  isMaximized,
  minimizeToTrayOnClose,
  onToggleMinimizeToTray,
}) => {
  return (
    <header className="titlebar">
      <div className="brand-mark">
        <div className="brand-orb" />
        <div>
          <div className="brand-title">NeonDeck</div>
          <div className="brand-sub">Synthwave Audio Studio</div>
        </div>
      </div>

      <nav className="titlebar-tabs no-drag" aria-label="Navegação principal">
        <button
          type="button"
          className={`tab-pill ${activeTab === 'stage' ? 'active' : ''}`}
          onClick={() => onTabChange('stage')}
        >
          <AudioWaveform size={14} />
          Palco &amp; Biblioteca
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'stream' ? 'active' : ''}`}
          onClick={() => onTabChange('stream')}
        >
          <Globe size={14} />
          YouTube &amp; SoundCloud
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'studio' ? 'active' : ''}`}
          onClick={() => onTabChange('studio')}
        >
          <SlidersHorizontal size={14} />
          Equalizador &amp; DSP
        </button>
      </nav>

      <div className="titlebar-actions no-drag">
        <button
          type="button"
          className={`win-btn ${crtScanlines ? 'active' : ''}`}
          onClick={onToggleCrt}
          title="Alternar Scanlines CRT"
        >
          <Tv size={14} />
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={onOpenShortcuts}
          title="Atalhos de Teclado (?)"
        >
          <Keyboard size={14} />
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={onEnterMiniMode}
          title="Modo Mini-Player Flutuante (Ctrl+M)"
        >
          <PictureInPicture2 size={14} />
        </button>
        <button
          type="button"
          className={`win-btn ${minimizeToTrayOnClose ? 'active' : ''}`}
          onClick={onToggleMinimizeToTray}
          onContextMenu={(e) => {
            e.preventDefault();
            onHideToTray();
          }}
          title={
            minimizeToTrayOnClose
              ? 'Ao fechar: Minimizar para Bandeja (clique para mudar)'
              : 'Ao fechar: Encerrar aplicativo (clique para minimizar p/ bandeja)'
          }
        >
          <ArrowDownToLine size={14} />
        </button>

        <div className="titlebar-sep" />

        <button
          type="button"
          className="win-btn"
          onClick={() => window.neondeck?.minimizeWindow()}
          title="Minimizar"
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={() => window.neondeck?.maximizeToggleWindow()}
          title={isMaximized ? 'Restaurar' : 'Maximizar'}
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          type="button"
          className="win-btn danger"
          onClick={() => window.neondeck?.closeWindow(minimizeToTrayOnClose)}
          title={minimizeToTrayOnClose ? 'Ocultar na Bandeja' : 'Fechar'}
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
});
