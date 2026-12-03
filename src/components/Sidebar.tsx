import React, { useMemo, useState } from 'react';
import {
  FileAudio,
  FolderPlus,
  Disc3,
  HardDrive,
  PlayCircle,
  Cloud,
  History,
  Heart,
  ListMusic,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import type { Playlist, Track } from '../types/audio';

export type LibraryFilter =
  | { kind: 'all' }
  | { kind: 'local' }
  | { kind: 'youtube' }
  | { kind: 'soundcloud' }
  | { kind: 'history' }
  | { kind: 'favorites' }
  | { kind: 'queue' }
  | { kind: 'playlist'; playlistId: string };

interface SidebarProps {
  tracks: Track[];
  historyCount: number;
  favoriteIds: string[];
  queueIds: string[];
  playlists: Playlist[];
  activeFilter: LibraryFilter;
  currentTrack: Track | null;
  onSelectFilter: (filter: LibraryFilter) => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  onCreatePlaylist: (name: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onDeletePlaylist: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  tracks,
  historyCount,
  favoriteIds,
  queueIds,
  playlists,
  activeFilter,
  currentTrack,
  onSelectFilter,
  onImportFiles,
  onImportFolder,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const { localCount, youtubeCount, soundcloudCount } = useMemo(() => {
    let local = 0;
    let yt = 0;
    let sc = 0;
    for (const t of tracks) {
      if (t.source === 'youtube' || t.format === 'YOUTUBE') yt++;
      else if (t.source === 'soundcloud' || t.format === 'SOUNDCLOUD') sc++;
      else local++;
    }
    return { localCount: local, youtubeCount: yt, soundcloudCount: sc };
  }, [tracks]);

  const submitCreate = () => {
    const trimmed = newName.trim();
    if (trimmed) {
      onCreatePlaylist(trimmed);
    }
    setNewName('');
    setCreating(false);
  };

  const submitRename = (id: string) => {
    const trimmed = editName.trim();
    if (trimmed) {
      onRenamePlaylist(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <aside className="sidebar">
      <div className="import-row">
        <button type="button" className="neon-btn" onClick={onImportFiles} title="Importar MP3, FLAC ou WAV (Ctrl+O)">
          <FileAudio size={14} />
          Arquivos
        </button>
        <button type="button" className="neon-btn magenta" onClick={onImportFolder} title="Importar pasta inteira">
          <FolderPlus size={14} />
          Pasta
        </button>
      </div>

      <div>
        <div className="sidebar-section-label" style={{ marginBottom: 6 }}>
          <span>Biblioteca</span>
        </div>
        <div className="nav-list">
          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'all' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'all' })}
          >
            <span className="nav-item-left">
              <Disc3 size={14} style={{ color: 'var(--neon-cyan)', flexShrink: 0 }} />
              <span className="nav-item-name">Todas as Faixas</span>
            </span>
            <span className="nav-badge tabular-nums">{tracks.length}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'local' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'local' })}
          >
            <span className="nav-item-left">
              <HardDrive size={14} style={{ color: 'var(--neon-green)', flexShrink: 0 }} />
              <span className="nav-item-name">Músicas Baixadas</span>
            </span>
            <span className="nav-badge tabular-nums">{localCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'youtube' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'youtube' })}
          >
            <span className="nav-item-left">
              <PlayCircle size={14} style={{ color: '#ff5c8a', flexShrink: 0 }} />
              <span className="nav-item-name">YouTube</span>
            </span>
            <span className="nav-badge tabular-nums">{youtubeCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'soundcloud' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'soundcloud' })}
          >
            <span className="nav-item-left">
              <Cloud size={14} style={{ color: '#ffaa44', flexShrink: 0 }} />
              <span className="nav-item-name">SoundCloud</span>
            </span>
            <span className="nav-badge tabular-nums">{soundcloudCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'history' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'history' })}
          >
            <span className="nav-item-left">
              <History size={14} style={{ color: 'var(--neon-violet)', flexShrink: 0 }} />
              <span className="nav-item-name">Histórico</span>
            </span>
            <span className="nav-badge tabular-nums">{historyCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'favorites' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'favorites' })}
          >
            <span className="nav-item-left">
              <Heart size={14} style={{ color: 'var(--neon-magenta)', flexShrink: 0 }} />
              <span className="nav-item-name">Favoritas</span>
            </span>
            <span className="nav-badge tabular-nums">{favoriteIds.length}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeFilter.kind === 'queue' ? 'active' : ''}`}
            onClick={() => onSelectFilter({ kind: 'queue' })}
          >
            <span className="nav-item-left">
              <ListMusic size={14} style={{ color: 'var(--neon-amber)', flexShrink: 0 }} />
              <span className="nav-item-name">Fila Atual</span>
            </span>
            <span className="nav-badge tabular-nums">{queueIds.length}</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 6 }}>
        <div className="sidebar-section-label">
          <span>Playlists</span>
          <button
            type="button"
            className="icon-action"
            onClick={() => setCreating(true)}
            title="Criar nova playlist"
          >
            <Plus size={14} />
          </button>
        </div>

        {creating && (
          <div style={{ display: 'flex', gap: 4, padding: '2px 0' }}>
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitCreate();
                if (e.key === 'Escape') {
                  setCreating(false);
                  setNewName('');
                }
              }}
              placeholder="Nome da playlist..."
              style={{
                flex: 1,
                minWidth: 0,
                background: 'rgba(8,5,16,0.85)',
                border: '1px solid var(--neon-cyan)',
                borderRadius: 5,
                padding: '4px 7px',
                color: '#fff',
                fontSize: 12,
                outline: 'none',
              }}
            />
            <button type="button" className="icon-action" onClick={submitCreate}>
              <Check size={14} />
            </button>
            <button type="button" className="icon-action" onClick={() => setCreating(false)}>
              <X size={14} />
            </button>
          </div>
        )}

        <div className="playlists-scroll">
          {playlists.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '8px 6px' }}>
              Nenhuma playlist criada ainda.
            </div>
          ) : (
            playlists.map((pl) => {
              const isActive =
                activeFilter.kind === 'playlist' && activeFilter.playlistId === pl.id;

              if (editingId === pl.id) {
                return (
                  <div key={pl.id} style={{ display: 'flex', gap: 4, padding: '2px 0' }}>
                    <input
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitRename(pl.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: 'rgba(8,5,16,0.85)',
                        border: '1px solid var(--neon-cyan)',
                        borderRadius: 5,
                        padding: '4px 7px',
                        color: '#fff',
                        fontSize: 12,
                        outline: 'none',
                      }}
                    />
                    <button type="button" className="icon-action" onClick={() => submitRename(pl.id)}>
                      <Check size={13} />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={pl.id}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectFilter({ kind: 'playlist', playlistId: pl.id })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelectFilter({ kind: 'playlist', playlistId: pl.id });
                  }}
                >
                  <span className="nav-item-left">
                    <ListMusic size={13} style={{ color: 'var(--neon-violet)', flexShrink: 0 }} />
                    <span className="nav-item-name">{pl.name}</span>
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button
                      type="button"
                      className="icon-action"
                      title="Renomear"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(pl.id);
                        setEditName(pl.name);
                      }}
                    >
                      <Edit3 size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-action"
                      title="Excluir playlist"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePlaylist(pl.id);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                    <span className="nav-badge tabular-nums">{pl.trackIds.length}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {currentTrack && (
        <div className="tech-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-muted)' }}>
              SINAL ATIVO
            </span>
            <span className={`format-pill ${currentTrack.format}`}>{currentTrack.format}</span>
          </div>
          <div className="tech-card-row tabular-nums">
            <span>Taxa</span>
            <span style={{ color: 'var(--neon-cyan)' }}>
              {(currentTrack.sampleRate / 1000).toFixed(1)} kHz
            </span>
          </div>
          <div className="tech-card-row tabular-nums">
            <span>Bitrate</span>
            <span>{currentTrack.bitrate ? `${currentTrack.bitrate} kbps` : 'Lossless'}</span>
          </div>
          <div className="tech-card-row tabular-nums">
            <span>Canais</span>
            <span>
              {currentTrack.channels === 1 ? 'Mono' : 'Estéreo'}
              {currentTrack.bitsPerSample ? ` · ${currentTrack.bitsPerSample}-bit` : ''}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
});
