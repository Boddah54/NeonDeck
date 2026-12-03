import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Disc3,
  FolderPlus,
  Heart,
  ListPlus,
  Play,
  Search,
  Trash2,
  GripVertical,
} from 'lucide-react';
import type { Playlist, Track } from '../../types/audio';
import type { LibraryFilter } from '../Sidebar';

export type SortKey = 'added' | 'title' | 'artist' | 'duration' | 'format';

interface TrackListProps {
  tracks: Track[];
  allTracksCount: number;
  playlists: Playlist[];
  favoriteIds: string[];
  savedTrackIds: string[];
  activeFilter: LibraryFilter;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, listContext: Track[]) => void;
  onToggleFavorite: (trackId: string) => void;
  onSaveTrack: (track: Track) => void;
  onClearHistory: () => void;
  onClearSource: (source: 'youtube' | 'soundcloud') => void;
  onAddToQueue: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onReorderTracks: (fromIndex: number, toIndex: number) => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const TrackList: React.FC<TrackListProps> = React.memo(({
  tracks,
  allTracksCount,
  playlists,
  favoriteIds,
  savedTrackIds,
  activeFilter,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onToggleFavorite,
  onSaveTrack,
  onClearHistory,
  onClearSource,
  onAddToQueue,
  onAddToPlaylist,
  onRemoveTrack,
  onReorderTracks,
  onImportFiles,
  onImportFolder,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('added');
  const [playlistMenuTrackId, setPlaylistMenuTrackId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [confirmClearSource, setConfirmClearSource] = useState<'youtube' | 'soundcloud' | null>(
    null
  );

  useEffect(() => {
    setConfirmClearSource(null);
  }, [activeFilter]);

  useEffect(() => {
    if (!confirmClearSource) return;
    const timer = window.setTimeout(() => setConfirmClearSource(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmClearSource]);

  const canReorder =
    (activeFilter.kind === 'playlist' || activeFilter.kind === 'queue') &&
    query.trim() === '' &&
    sortBy === 'added';

  const visibleTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q) ||
            t.format.toLowerCase().includes(q)
        )
      : [...tracks];

    if (sortBy === 'added') return filtered;

    return filtered.sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return a.title.localeCompare(b.title);
        case 'artist':
          return a.artist.localeCompare(b.artist);
        case 'duration':
          return a.duration - b.duration;
        case 'format':
          return a.format.localeCompare(b.format);
        default:
          return 0;
      }
    });
  }, [tracks, query, sortBy]);

  const filterTitle = useMemo(() => {
    if (activeFilter.kind === 'all') return 'Todas as Faixas';
    if (activeFilter.kind === 'local') return 'Músicas Baixadas (MP3 / FLAC / WAV)';
    if (activeFilter.kind === 'youtube') return 'Faixas do YouTube';
    if (activeFilter.kind === 'soundcloud') return 'Faixas do SoundCloud';
    if (activeFilter.kind === 'history') return 'Histórico de Reprodução';
    if (activeFilter.kind === 'favorites') return 'Favoritas';
    if (activeFilter.kind === 'queue') return 'Fila de Reprodução';
    const pl = playlists.find((p) => p.id === activeFilter.playlistId);
    return pl ? `Playlist: ${pl.name}` : 'Playlist';
  }, [activeFilter, playlists]);

  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const savedSet = useMemo(() => new Set(savedTrackIds), [savedTrackIds]);

  return (
    <section className="glass-panel library-panel">
      <div className="library-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontSize: 13.5, fontWeight: 700, color: '#fff' }}>{filterTitle}</h2>
          <span className="nav-badge tabular-nums">{visibleTracks.length} faixas</span>
          {canReorder && visibleTracks.length > 1 && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              (Arraste para reordenar)
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {activeFilter.kind === 'history' && tracks.length > 0 && (
            <button
              type="button"
              className="neon-btn ghost"
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              onClick={onClearHistory}
              title="Limpar todo o histórico de reprodução"
            >
              <Trash2 size={12} />
              Limpar Histórico
            </button>
          )}
          {(activeFilter.kind === 'youtube' || activeFilter.kind === 'soundcloud') &&
            tracks.length > 0 && (
              <button
                type="button"
                className={
                  confirmClearSource === activeFilter.kind ? 'neon-btn magenta' : 'neon-btn ghost'
                }
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => {
                  if (confirmClearSource === activeFilter.kind) {
                    onClearSource(activeFilter.kind);
                    setConfirmClearSource(null);
                  } else {
                    setConfirmClearSource(activeFilter.kind);
                  }
                }}
                title={
                  confirmClearSource === activeFilter.kind
                    ? 'Clique novamente para confirmar a remoção de todas as faixas desta pasta'
                    : `Remover todas as faixas salvas de ${
                        activeFilter.kind === 'youtube' ? 'YouTube' : 'SoundCloud'
                      }`
                }
              >
                <Trash2 size={12} />
                {confirmClearSource === activeFilter.kind
                  ? `Confirmar limpeza? (${tracks.length})`
                  : activeFilter.kind === 'youtube'
                    ? 'Limpar YouTube'
                    : 'Limpar SoundCloud'}
              </button>
            )}
          <div className="search-box">
            <Search size={13} style={{ color: 'var(--text-muted)' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar título, artista, álbum..."
            />
          </div>

          <select
            className="synth-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Ordenar faixas"
          >
            <option value="added">Ordem original</option>
            <option value="title">Título (A–Z)</option>
            <option value="artist">Artista (A–Z)</option>
            <option value="duration">Duração</option>
            <option value="format">Formato</option>
          </select>
        </div>
      </div>

      {allTracksCount === 0 && activeFilter.kind !== 'history' && activeFilter.kind !== 'queue' ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: 28,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, rgba(0,240,255,0.18), rgba(255,42,133,0.22))',
              border: '1px solid rgba(0,240,255,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--neon-cyan)',
              boxShadow: '0 0 24px rgba(0,240,255,0.2)',
            }}
          >
            <Disc3 size={30} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              Sua biblioteca NeonDeck está vazia
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 420 }}>
              Arraste e solte arquivos ou pastas <strong>MP3, FLAC ou WAV</strong> aqui na janela,
              ou use os botões abaixo para importar suas músicas.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="neon-btn" onClick={onImportFiles}>
              Selecionar Arquivos
            </button>
            <button type="button" className="neon-btn magenta" onClick={onImportFolder}>
              <FolderPlus size={14} />
              Importar Pasta
            </button>
          </div>
        </div>
      ) : visibleTracks.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            fontSize: 13,
          }}
        >
          Nenhuma faixa encontrada neste filtro.
        </div>
      ) : (
        <div className="track-table-scroll">
          <div className="track-row header">
            <span>#</span>
            <span />
            <span>Título / Artista</span>
            <span>Álbum</span>
            <span>Formato</span>
            <span style={{ textAlign: 'right' }}>Duração</span>
            <span style={{ textAlign: 'right' }}>Ações</span>
          </div>

          {visibleTracks.map((track, idx) => {
            const isCurrent = track.id === currentTrackId;
            const isFav = favSet.has(track.id);

            return (
              <div
                key={track.id}
                className={`track-row ${isCurrent ? 'playing' : ''}`}
                draggable={canReorder}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  if (canReorder) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!canReorder || dragIndex === null || dragIndex === idx) return;
                  e.stopPropagation();
                  onReorderTracks(dragIndex, idx);
                  setDragIndex(null);
                }}
                onDoubleClick={() => onPlayTrack(track, visibleTracks)}
                onClick={() => {
                  if (playlistMenuTrackId && playlistMenuTrackId !== track.id) {
                    setPlaylistMenuTrackId(null);
                  }
                }}
              >
                <span
                  className="tabular-nums"
                  style={{
                    color: isCurrent ? 'var(--neon-cyan)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  {canReorder && (
                    <GripVertical size={12} style={{ opacity: 0.45, cursor: 'grab' }} />
                  )}
                  {isCurrent && isPlaying ? (
                    <Play size={12} fill="currentColor" />
                  ) : (
                    idx + 1
                  )}
                </span>

                <div
                  className="track-thumb"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayTrack(track, visibleTracks);
                  }}
                  title="Tocar faixa"
                >
                  {track.coverDataUrl ? (
                    <img src={track.coverDataUrl} alt="" />
                  ) : (
                    <Disc3 size={16} />
                  )}
                </div>

                <div style={{ minWidth: 0 }}>
                  <div
                    className="truncate"
                    style={{
                      fontWeight: isCurrent ? 700 : 600,
                      color: isCurrent ? 'var(--neon-cyan)' : 'var(--text-primary)',
                    }}
                  >
                    {track.title}
                  </div>
                  <div className="truncate" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {track.artist}
                  </div>
                </div>

                <div className="truncate" style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                  {track.album}
                </div>

                <div>
                  <span className={`format-pill ${track.format}`}>{track.format}</span>
                </div>

                <div
                  className="tabular-nums"
                  style={{ textAlign: 'right', color: 'var(--text-secondary)', fontSize: 12 }}
                >
                  {formatDuration(track.duration)}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 2,
                    position: 'relative',
                  }}
                >
                  {!savedSet.has(track.id) && (
                    <button
                      type="button"
                      className="icon-action"
                      style={{ color: 'var(--neon-green)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSaveTrack(track);
                      }}
                      title="Salvar na biblioteca"
                    >
                      <BookmarkPlus size={14} />
                    </button>
                  )}

                  <button
                    type="button"
                    className={`icon-action ${isFav ? 'fav' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(track.id);
                    }}
                    title={isFav ? 'Remover dos favoritos' : 'Favoritar'}
                  >
                    <Heart size={14} fill={isFav ? 'currentColor' : 'none'} />
                  </button>

                  <button
                    type="button"
                    className="icon-action"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToQueue(track.id);
                    }}
                    title="Adicionar à fila"
                  >
                    <ListPlus size={14} />
                  </button>

                  {playlists.length > 0 && (
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className="icon-action"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPlaylistMenuTrackId(
                            playlistMenuTrackId === track.id ? null : track.id
                          );
                        }}
                        title="Adicionar à playlist"
                      >
                        <span style={{ fontSize: 12, fontWeight: 700 }}>+PL</span>
                      </button>

                      {playlistMenuTrackId === track.id && (
                        <div
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: '100%',
                            zIndex: 40,
                            minWidth: 165,
                            background: '#160d2d',
                            border: '1px solid rgba(0,240,255,0.4)',
                            borderRadius: 8,
                            padding: 4,
                            boxShadow: '0 8px 24px rgba(0,0,0,0.65)',
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {playlists.map((pl) => (
                            <button
                              key={pl.id}
                              type="button"
                              className="nav-item"
                              style={{ padding: '6px 8px', fontSize: 12 }}
                              onClick={() => {
                                onAddToPlaylist(pl.id, track.id);
                                setPlaylistMenuTrackId(null);
                              }}
                            >
                              <span className="truncate">{pl.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className="icon-action"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveTrack(track.id);
                    }}
                    title={
                      activeFilter.kind === 'playlist'
                        ? 'Remover da playlist'
                        : activeFilter.kind === 'queue'
                          ? 'Remover da fila'
                          : activeFilter.kind === 'history'
                            ? 'Remover do histórico'
                            : 'Remover da biblioteca'
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
