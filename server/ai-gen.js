// Video preparation (FFmpeg 9:16 vertical crop/scale) and Cloud AI Face-Swap / Pose generation.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

/**
 * Converts an uploaded video to 720x1280 (9:16) H.264 MP4 with AAC audio
 * so it loops seamlessly in the rerun scene without aspect distortion.
 */
export function prepareVerticalVideo(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', inputPath,
      '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
      '-movflags', '+faststart',
      outputPath,
    ];
    const ff = spawn(ffmpegPath, args);
    let errText = '';
    ff.stderr.on('data', (d) => { errText += d.toString(); });
    ff.on('error', reject);
    ff.on('exit', (code) => {
      if (code === 0) resolve(outputPath);
      else reject(new Error(errText || `FFmpeg exited with code ${code}`));
    });
  });
}

function fileToDataUri(filePath) {
  const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'mp4';
  const mime = ext === 'png' ? 'image/png'
    : (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg'
      : ext === 'webp' ? 'image/webp'
        : 'video/mp4';
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

/**
 * Calls fal.ai queue API for face-swap or pose/motion transfer.
 * mode: 'faceswap' | 'liveportrait'
 */
export async function generateWithFal({ apiKey, mode, videoPath, facePath, outPath }) {
  if (!apiKey) throw new Error('กรุณาใส่ FAL_KEY ในการตั้งค่า AI ก่อน');

  const endpoint = mode === 'liveportrait'
    ? 'https://queue.fal.run/fal-ai/live-portrait'
    : 'https://queue.fal.run/fal-ai/face-swap';

  const body = mode === 'liveportrait'
    ? {
        image_url: fileToDataUri(facePath),
        video_url: fileToDataUri(videoPath),
      }
    : {
        base_image_url: fileToDataUri(facePath),
        swap_image_url: fileToDataUri(facePath),
        video_url: fileToDataUri(videoPath),
      };

  const submitRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!submitRes.ok) {
    const txt = await submitRes.text();
    throw new Error(`fal.ai error (${submitRes.status}): ${txt.slice(0, 200)}`);
  }
  const job = await submitRes.json();
  const statusUrl = job.status_url;
  const responseUrl = job.response_url;
  if (!statusUrl || !responseUrl) {
    throw new Error('fal.ai did not return queue URLs');
  }

  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stRes = await fetch(statusUrl, {
      headers: { Authorization: `Key ${apiKey}` },
    });
    const st = await stRes.json();
    if (st.status === 'COMPLETED') {
      const outRes = await fetch(responseUrl, {
        headers: { Authorization: `Key ${apiKey}` },
      });
      const result = await outRes.json();
      const videoUrl = result?.video?.url || result?.output?.url || result?.url;
      if (!videoUrl) throw new Error('ไม่พบไฟล์วิดีโอในผลลัพธ์จาก fal.ai');
      const dl = await fetch(videoUrl);
      const arrBuf = await dl.arrayBuffer();
      fs.writeFileSync(outPath, Buffer.from(arrBuf));
      return outPath;
    }
    if (st.status === 'FAILED') {
      throw new Error(st.error || 'fal.ai job failed');
    }
  }
  throw new Error('AI ใช้เวลาประมวลผลนานเกินกำหนด (Timeout)');
}
