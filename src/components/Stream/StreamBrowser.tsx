import React, { useEffect, useState } from 'react';
import {
  Disc3,
  Globe,
  Link2,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  StreamEngineStatus,
  StreamProvider,
  StreamSearchResult,
  Track,
} from '../../types/audio';
import { formatDuration } from '../Library/TrackList';

interface StreamBrowserProps {
  onPlayTrack: (track: Track) => void;
  onAddTracks: (tracks: Track[], playlistName?: string) => void;
  onNotify: (message: string) => void;
}

function searchResultToTrack(res: StreamSearchResult): Track {
  return {
    id: res.id,
    filePath: res.sourceUrl,
    fileName: `${res.title}.${res.source}`,
    format: res.source === 'youtube' ? 'YOUTUBE' : 'SOUNDCLOUD',
    title: res.title,
    artist: res.artist,
    album: res.source === 'youtube' ? 'YouTube Stream' : 'SoundCloud Stream',
    duration: res.duration,
    sampleRate: 48000,
    bitrate: 160,
    channels: 2,
    coverDataUrl: res.thumbnailUrl,
    mtimeMs: 0,
    addedAt: Date.now(),
    source: res.source,
    sourceUrl: res.sourceUrl,
  };
}

export const StreamBrowser: React.FC<StreamBrowserProps> = React.memo(({
  onPlayTrack,
  onAddTracks,
  onNotify,
}) => {
  const [provider, setProvider] = useState<StreamProvider>('youtube');
  const [query, setQuery] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [importingUrl, setImportingUrl] = useState(false);
  const [results, setResults] = useState<StreamSearchResult[]>([]);
  const [status, setStatus] = useState<StreamEngineStatus | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    window.neondeck
      ?.getStreamEngineStatus()
      .then((s) => setStatus(s))
      .catch(() => setStatus({ ready: false, error: 'Status indisponível' }));
  }, []);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = query.trim();
    if (!cleaned || searching) return;
    setSearching(true);
    setErrorMsg(null);
    try {
      const found = await window.neondeck.searchStream(provider, cleaned);
      setResults(found);
      if (found.length === 0) {
        setErrorMsg('Nenhum resultado encontrado para essa busca.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na busca online.');
    } finally {
      setSearching(false);
    }
  };

  const handleImportUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned || importingUrl) return;
    setImportingUrl(true);
    setErrorMsg(null);
    try {
      const imported = await window.neondeck.importStreamUrl(cleaned);
      if (imported.length === 0) {
        setErrorMsg('Não foi possível extrair faixas deste link.');
        return;
      }
      const playlistName =
        imported.length > 1 ? imported[0].album : undefined;
      onAddTracks(imported, playlistName);
      onPlayTrack(imported[0]);
      setUrlInput('');
      onNotify(
        imported.length === 1
          ? `Tocando "${imported[0].title}"`
          : `Playlist "${playlistName}" criada com ${imported.length} faixas.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Link inválido ou indisponível.'
      );
    } finally {
      setImportingUrl(false);
    }
  };

  return (
    <div className="stream-browser">
      <section className="glass-panel stream-controls-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={18} style={{ color: 'var(--neon-cyan)' }} />
            <div>
              <h2 style={{ fontSize: 14, fontWeight: 700, letterSpacing: '0.06em' }}>
                STREAMING DIRETO — YOUTUBE &amp; SOUNDCLOUD
              </h2>
              <p style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                O áudio passa direto pelo Equalizador, Rack DSP e Visualizadores do NeonDeck.
              </p>
            </div>
          </div>

          <span
            className="nav-badge"
            style={{
              background: status?.ready
                ? 'rgba(0, 245, 160, 0.14)'
                : 'rgba(255, 183, 3, 0.16)',
              color: status?.ready ? 'var(--neon-green)' : 'var(--neon-amber)',
              border: `1px solid ${status?.ready ? 'rgba(0, 245, 160, 0.4)' : 'rgba(255, 183, 3, 0.4)'}`,
              padding: '4px 10px',
            }}
          >
            {status?.ready ? 'Motor de Streaming Pronto' : 'Inicializando Motor...'}
          </span>
        </div>

        {/* Direct URL import */}
        <form onSubmit={handleImportUrl} className="stream-form-row">
          <div className="search-box" style={{ flex: 1, width: 'auto' }}>
            <Link2 size={14} style={{ color: 'var(--neon-magenta)' }} />
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Cole um link do YouTube, YouTube Music ou SoundCloud (faixa ou playlist)..."
            />
          </div>
          <button
            type="submit"
            className="neon-btn magenta"
            disabled={importingUrl || !urlInput.trim()}
          >
            {importingUrl ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Play size={14} fill="currentColor" />
            )}
            Importar &amp; Tocar
          </button>
        </form>

        {/* Integrated Search */}
        <form onSubmit={handleSearch} className="stream-form-row">
          <div className="viz-mode-group" style={{ flexShrink: 0 }}>
            <button
              type="button"
              className={`viz-pill ${provider === 'youtube' ? 'active' : ''}`}
              onClick={() => setProvider('youtube')}
            >
              YouTube
            </button>
            <button
              type="button"
              className={`viz-pill ${provider === 'soundcloud' ? 'active' : ''}`}
              onClick={() => setProvider('soundcloud')}
            >
              SoundCloud
            </button>
          </div>

          <div className="search-box" style={{ flex: 1, width: 'auto' }}>
            <Search size={14} style={{ color: 'var(--neon-cyan)' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar músicas no ${provider === 'youtube' ? 'YouTube' : 'SoundCloud'}...`}
            />
          </div>

          <button
            type="submit"
            className="neon-btn"
            disabled={searching || !query.trim()}
          >
            {searching ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            Buscar
          </button>
        </form>

        {errorMsg && (
          <div
            style={{
              fontSize: 12,
              color: '#ff7ab5',
              background: 'rgba(255, 42, 133, 0.1)',
              border: '1px solid rgba(255, 42, 133, 0.35)',
              borderRadius: 6,
              padding: '7px 10px',
            }}
          >
            {errorMsg}
          </div>
        )}
      </section>

      <section className="glass-panel stream-results-panel">
        {searching ? (
          <div className="stream-empty">
            <Loader2 size={28} className="spin" style={{ color: 'var(--neon-cyan)' }} />
            <div>Buscando no {provider === 'youtube' ? 'YouTube' : 'SoundCloud'}...</div>
          </div>
        ) : results.length === 0 ? (
          <div className="stream-empty">
            <Sparkles size={28} style={{ color: 'var(--neon-violet)' }} />
            <div style={{ fontWeight: 600 }}>Pronto para tocar músicas online</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 420 }}>
              Busque artistas e faixas Synthwave, Lo-Fi ou qualquer gênero acima, ou cole uma URL
              direta para reproduzir imediatamente com EQ e visualizador.
            </div>
          </div>
        ) : (
          <div className="stream-results-grid">
            {results.map((item) => (
              <article key={item.id} className="stream-card">
                <div className="stream-thumb">
                  {item.thumbnailUrl ? (
                    <img src={item.thumbnailUrl} alt="" loading="lazy" />
                  ) : (
                    <Disc3 size={28} style={{ color: 'var(--neon-cyan)' }} />
                  )}
                  <span
                    className={`format-pill ${item.source === 'youtube' ? 'YOUTUBE' : 'SOUNDCLOUD'}`}
                    style={{ position: 'absolute', top: 8, left: 8 }}
                  >
                    {item.source === 'youtube' ? 'YOUTUBE' : 'SOUNDCLOUD'}
                  </span>
                  {item.duration > 0 && (
                    <span className="stream-duration tabular-nums">
                      {formatDuration(item.duration)}
                    </span>
                  )}
                </div>

                <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                  <div
                    className="truncate"
                    style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}
                    title={item.title}
                  >
                    {item.title}
                  </div>
                  <div
                    className="truncate"
                    style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}
                    title={item.artist}
                  >
                    {item.artist}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                    <button
                      type="button"
                      className="neon-btn"
                      style={{ flex: 1, padding: '5px 8px', fontSize: 11.5 }}
                      onClick={() => {
                        const track = searchResultToTrack(item);
                        onAddTracks([track]);
                        onPlayTrack(track);
                      }}
                    >
                      <Play size={12} fill="currentColor" />
                      Tocar
                    </button>
                    <button
                      type="button"
                      className="neon-btn ghost"
                      style={{ padding: '5px 8px', fontSize: 11.5 }}
                      title="Adicionar à biblioteca sem tocar agora"
                      onClick={() => {
                        onAddTracks([searchResultToTrack(item)]);
                      }}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
});
