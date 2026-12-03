import fs from 'node:fs/promises';
import path from 'node:path';

const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

export async function ensureYtDlpAt(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    if (stat.isFile() && stat.size > 1_000_000) {
      return targetPath;
    }
  } catch {
    // Not present yet
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  console.log(`Downloading yt-dlp.exe to ${targetPath}...`);
  const res = await fetch(YTDLP_URL, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download yt-dlp.exe: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpPath = `${targetPath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, buf);
  await fs.rename(tmpPath, targetPath);
  console.log(`Downloaded yt-dlp.exe (${buf.length} bytes).`);
  return targetPath;
}

const binPath = path.resolve('bin', 'yt-dlp.exe');
await ensureYtDlpAt(binPath);
