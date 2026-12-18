// Probes and selects the best available H.264 encoder for FFmpeg (NVENC, QSV, AMF, or libx264).
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

function candidatesForPlatform() {
  if (process.platform === 'darwin') return ['h264_videotoolbox', 'libx264'];
  if (process.platform === 'win32') return ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'];
  return ['h264_nvenc', 'h264_qsv', 'libx264'];
}

export function videoEncoderArgs(encoder, bitrateKbps = 4500) {
  const rate = `${bitrateKbps}k`;
  const maxrate = `${Math.round(bitrateKbps * 1.08)}k`;
  const buf = `${bitrateKbps}k`;
  const common = ['-b:v', rate, '-maxrate', maxrate, '-bufsize', buf];
  switch (encoder) {
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'll', '-profile:v', 'main', '-rc', 'cbr', ...common];
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-profile:v', 'main', ...common];
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-rc', 'cbr', '-profile:v', 'main', ...common];
    case 'h264_videotoolbox':
      return ['-c:v', 'h264_videotoolbox', '-profile:v', 'main', '-realtime', '1', ...common];
    default:
      return ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-profile:v', 'main', '-level', '4.1', ...common];
  }
}

function testEncoder(encoder) {
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30:d=0.1',
      '-c:v', encoder, '-f', 'null', '-',
    ]);
    let done = false;
    const finish = (ok) => { if (!done) { done = true; clearTimeout(tm); resolve(ok); } };
    const tm = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} finish(false); }, 4000);
    p.on('error', () => finish(false));
    p.on('exit', (code) => finish(code === 0));
  });
}

let cachedEncoder = null;
export async function pickBestEncoder() {
  if (cachedEncoder) return cachedEncoder;
  for (const enc of candidatesForPlatform()) {
    if (enc === 'libx264' || await testEncoder(enc)) {
      cachedEncoder = enc;
      return enc;
    }
  }
  cachedEncoder = 'libx264';
  return cachedEncoder;
}
