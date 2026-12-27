// media: video / image / voice. ffprobe JSON (duration, streams, codec, resolution, fps), loudness through ffmpeg ebur128 when there is audio,
// three frames into raw/ for a video. Local tools only: no model call (E2 S2.2).
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { run, must, emptyFacts, writeFacts } from './_lib.mjs';

const fps = (s) => { const [a, b] = String(s || '0/1').split('/').map(Number); return b ? Math.round((a / b) * 100) / 100 : 0; };

export async function extract(uri, outDir) {
  must(uri);
  const p = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', uri], { tool: 'ffprobe (ffmpeg)' });
  if (p.code !== 0) throw new Error(`ffprobe cannot read the file: ${p.stderr.trim().slice(0, 200)}`);
  const j = JSON.parse(p.stdout);
  const streams = (j.streams || []).map((s) => ({ type: s.codec_type, codec: s.codec_name, ...(s.codec_type === 'video' ? { width: s.width, height: s.height, fps: fps(s.avg_frame_rate) } : {}), ...(s.codec_type === 'audio' ? { channels: s.channels, sample_rate: s.sample_rate } : {}) }));
  const video = streams.find((s) => s.type === 'video'); const audio = streams.find((s) => s.type === 'audio');
  const duration = Number(j.format?.duration) || 0;
  const f = emptyFacts('media');
  fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'raw', 'ffprobe.json'), JSON.stringify(j, null, 1), 'utf8');
  f.meta = { name: path.basename(uri), format: j.format?.format_name, size: Number(j.format?.size) || fs.statSync(uri).size, duration_s: Math.round(duration * 100) / 100, streams };
  const isImage = video && !audio && (duration < 0.5 || /image2|png_pipe|jpeg_pipe|webp_pipe|gif/.test(f.meta.format || ''));
  f.meta.kind = isImage ? 'image' : video ? 'video' : audio ? 'audio' : 'unknown';

  if (audio && !isImage) {
    // ebur128 prints its summary on stderr; a failure here only drops the loudness line
    try {
      const l = await run('ffmpeg', ['-nostats', '-hide_banner', '-i', uri, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { tool: 'ffmpeg', timeout: 300000 });
      const sum = l.stderr.slice(l.stderr.lastIndexOf('Summary:'));
      const g = (re) => { const m = sum.match(re); return m ? Number(m[1]) : null; };
      f.meta.loudness = { integrated_lufs: g(/I:\s+(-?[\d.]+)\s+LUFS/), range_lu: g(/LRA:\s+(-?[\d.]+)\s+LU\b/), true_peak_dbfs: g(/Peak:\s+(-?[\d.]+)\s+dBFS/) };
      if (f.meta.loudness.integrated_lufs === null) delete f.meta.loudness;
    } catch { /* no loudness: the rest is still true */ }
  }
  if (video && !isImage && duration > 0) {
    f.files = [];
    for (const [i, at] of [0.1, 0.5, 0.9].entries()) {
      const name = `frame-${i + 1}.jpg`;
      try {
        const r = await run('ffmpeg', ['-y', '-v', 'error', '-ss', String((duration * at).toFixed(2)), '-i', uri, '-frames:v', '1', '-q:v', '3', path.join(outDir, 'raw', name)], { tool: 'ffmpeg', timeout: 60000 });
        if (r.code === 0 && fs.existsSync(path.join(outDir, 'raw', name))) f.files.push(`raw/${name}`);
      } catch { /* a frame is a bonus */ }
    }
    if (!f.files.length) f.risks.push('no frames could be taken');
  }
  if (f.meta.kind === 'video' && !audio) f.risks.push('video has no audio track');
  if (f.meta.loudness && f.meta.loudness.integrated_lufs < -30) f.risks.push(`audio is very quiet (${f.meta.loudness.integrated_lufs} LUFS)`);
  if (f.meta.loudness && f.meta.loudness.true_peak_dbfs > -0.1) f.risks.push('audio peaks at 0 dBFS (clipping)');
  const res = video ? `${video.width}x${video.height}${video.fps ? ` ${video.fps}fps` : ''} ${video.codec}` : '';
  f.summary = `${f.meta.kind}: ${path.basename(uri)}${duration ? `, ${f.meta.duration_s}s` : ''}${res ? `, ${res}` : ''}${audio ? `, audio ${audio.codec}` : ''}`;
  return writeFacts(outDir, f);
}
