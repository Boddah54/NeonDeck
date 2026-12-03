import { app, protocol } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  createHlsFallbackStream,
  detectStreamProvider,
  resolveAudioStream,
} from './streaming';

export const MEDIA_SCHEME = 'neondeck-media';

const MIME_MAP: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
};

export function registerMediaSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true,
        bypassCSP: true,
      },
    },
  ]);
}

function createSafeWebStream(
  filePath: string,
  options?: { start?: number; end?: number }
): ReadableStream<Uint8Array> {
  const nodeStream = fs.createReadStream(filePath, options);
  nodeStream.on('error', () => {
    // Prevent unhandled stream errors during abrupt audio seeks/unmounts
  });
  return Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
}

function rewriteM3u8Manifest(
  manifestText: string,
  baseUrl: string,
  sourceUrl: string
): string {
  const toProxyUrl = (rawUri: string) => {
    const abs = new URL(rawUri, baseUrl).toString();
    return `${MEDIA_SCHEME}://hls-proxy?url=${encodeURIComponent(abs)}&ref=${encodeURIComponent(sourceUrl)}`;
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
          return `URI="${toProxyUrl(uri)}"`;
        });
      }
      return toProxyUrl(trimmed);
    })
    .join('\n');
}

export function registerMediaProtocolHandler(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url);

      if (url.hostname === 'cover') {
        const fileName = url.searchParams.get('file');
        if (!fileName || !/^[a-f0-9]{16,40}\.(jpg|jpeg|png|webp)$/i.test(fileName)) {
          return new Response('Invalid cover filename', { status: 400 });
        }
        const coverPath = path.join(app.getPath('userData'), 'covers', fileName);
        const buf = await fsp.readFile(coverPath);
        const ext = path.extname(fileName).toLowerCase();
        const imgMime =
          ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return new Response(buf, {
          status: 200,
          headers: {
            'Content-Type': imgMime,
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }

      if (url.hostname === 'hls-manifest') {
        const sourceUrl = url.searchParams.get('url');
        if (!sourceUrl || !detectStreamProvider(sourceUrl)) {
          return new Response('Invalid HLS manifest URL', { status: 400 });
        }

        let resolved = await resolveAudioStream(sourceUrl);
        let upstream = await fetch(resolved.streamUrl, {
          headers: resolved.headers,
          signal: request.signal,
        });

        if (upstream.status === 403 || upstream.status === 410) {
          resolved = await resolveAudioStream(sourceUrl, {
            forceRefresh: true,
            skipFast: true,
          });
          upstream = await fetch(resolved.streamUrl, {
            headers: resolved.headers,
            signal: request.signal,
          });
        }

        if (!upstream.ok) {
          return new Response('Failed to load HLS manifest', { status: upstream.status });
        }

        const text = await upstream.text();
        const rewritten = rewriteM3u8Manifest(text, upstream.url || resolved.streamUrl, sourceUrl);
        return new Response(rewritten, {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-cache',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }

      if (url.hostname === 'hls-proxy') {
        const targetUrl = url.searchParams.get('url');
        const refUrl = url.searchParams.get('ref');
        if (
          !targetUrl ||
          !/^https?:\/\//i.test(targetUrl) ||
          !refUrl ||
          !detectStreamProvider(refUrl)
        ) {
          return new Response('Invalid HLS proxy request', { status: 400 });
        }

        const resolved = await resolveAudioStream(refUrl);
        const rangeHeader = request.headers.get('range');
        const reqHeaders: Record<string, string> = { ...resolved.headers };
        if (rangeHeader) {
          reqHeaders.Range = rangeHeader;
        }

        const upstream = await fetch(targetUrl, {
          headers: reqHeaders,
          signal: request.signal,
        });

        const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
        if (
          upstream.ok &&
          (ctype.includes('mpegurl') || targetUrl.toLowerCase().includes('.m3u8'))
        ) {
          const text = await upstream.text();
          const rewritten = rewriteM3u8Manifest(text, upstream.url || targetUrl, refUrl);
          return new Response(rewritten, {
            status: 200,
            headers: {
              'Content-Type': 'application/vnd.apple.mpegurl',
              'Cache-Control': 'no-cache',
              'Access-Control-Allow-Origin': '*',
            },
          });
        }

        const outHeaders = new Headers();
        if (ctype) outHeaders.set('Content-Type', ctype);
        const contentLength = upstream.headers.get('content-length');
        if (contentLength) outHeaders.set('Content-Length', contentLength);
        const contentRange = upstream.headers.get('content-range');
        if (contentRange) outHeaders.set('Content-Range', contentRange);
        outHeaders.set('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
        outHeaders.set('Access-Control-Allow-Origin', '*');

        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: outHeaders,
        });
      }

      if (url.hostname === 'stream') {
        const sourceUrl = url.searchParams.get('url');
        if (!sourceUrl || !detectStreamProvider(sourceUrl)) {
          return new Response('Invalid stream URL', { status: 400 });
        }

        let resolved = await resolveAudioStream(sourceUrl);
        if (resolved.isHls) {
          const stream = await createHlsFallbackStream(sourceUrl, resolved.formatId);
          return new Response(stream, {
            status: 200,
            headers: {
              'Content-Type': resolved.mimeType,
              'Cache-Control': 'no-cache',
            },
          });
        }

        const rangeHeader = request.headers.get('range');
        const buildHeaders = (hdrs: Record<string, string>) => {
          const next: Record<string, string> = { ...hdrs };
          if (rangeHeader) {
            next.Range = rangeHeader;
          }
          return next;
        };

        let upstream = await fetch(resolved.streamUrl, {
          headers: buildHeaders(resolved.headers),
          signal: request.signal,
        });

        if (upstream.status === 403 || upstream.status === 410) {
          resolved = await resolveAudioStream(sourceUrl, {
            forceRefresh: true,
            skipFast: true,
          });
          upstream = await fetch(resolved.streamUrl, {
            headers: buildHeaders(resolved.headers),
            signal: request.signal,
          });
        }

        const outHeaders = new Headers();
        outHeaders.set(
          'Content-Type',
          upstream.headers.get('content-type') || resolved.mimeType
        );
        const contentLength = upstream.headers.get('content-length');
        if (contentLength) outHeaders.set('Content-Length', contentLength);
        const contentRange = upstream.headers.get('content-range');
        if (contentRange) outHeaders.set('Content-Range', contentRange);
        outHeaders.set(
          'Accept-Ranges',
          upstream.headers.get('accept-ranges') || 'bytes'
        );
        outHeaders.set('Cache-Control', 'no-cache');

        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: outHeaders,
        });
      }

      const rawPath = url.searchParams.get('path');
      if (!rawPath) {
        return new Response('Missing path parameter', { status: 400 });
      }

      const filePath = path.resolve(rawPath);
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_MAP[ext];
      if (!mime) {
        return new Response('Unsupported audio format', { status: 403 });
      }

      const stat = await fsp.stat(filePath);
      if (!stat.isFile()) {
        return new Response('Not a file', { status: 404 });
      }

      const totalSize = stat.size;
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
        if (!match) {
          return new Response('Invalid Range', {
            status: 416,
            headers: { 'Content-Range': `bytes */${totalSize}` },
          });
        }

        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;

        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${totalSize}` },
          });
        }

        const chunkSize = end - start + 1;
        const stream = createSafeWebStream(filePath, { start, end });

        return new Response(stream, {
          status: 206,
          statusText: 'Partial Content',
          headers: {
            'Content-Type': mime,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-cache',
          },
        });
      }

      const stream = createSafeWebStream(filePath);
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      console.error('Media protocol error:', err);
      return new Response('Audio file not found', { status: 404 });
    }
  });
}
