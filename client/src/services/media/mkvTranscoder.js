/**
 * @file mkvTranscoder.js
 * @description In-browser client-side WebAssembly (Wasm) remuxer for .mkv containers using FFmpeg.
 * 
 * WHY IS THIS CRITICAL?
 * Browsers cannot demux MKV containers natively.
 * FFmpeg Wasm copies the underlying video track (H.264 / HEVC) without re-encoding (-c:v copy)
 * and transcodes audio to standard web-compatible AAC (-c:a aac), outputting a streamable MP4 in seconds.
 */

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';

let ffmpegInstance = null;

export async function getFFmpeg(onProgress) {
  if (!ffmpegInstance) {
    ffmpegInstance = new FFmpeg();
    
    if (onProgress) {
      ffmpegInstance.on('progress', ({ progress }) => {
        onProgress(Math.round(progress * 100));
      });
    }

    // Load Wasm binaries from public unpkg/cdnjs CDN
    await ffmpegInstance.load({
      coreURL: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js',
      wasmURL: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm',
    });
  }
  return ffmpegInstance;
}

/**
 * Remuxes an MKV file to a browser-compatible MP4 container.
 * Performs fast remux with audio fallback to AAC.
 * 
 * @param {File} file - The local MKV file
 * @param {Function} onProgress - Callback receiving 0-100 progress percentage
 * @returns {Promise<Blob>}
 */
export async function remuxMkvToMp4(file, onProgress) {
  const ffmpeg = await getFFmpeg(onProgress);

  const inputName = 'input.mkv';
  const outputName = 'output.mp4';

  // Mount file into FFmpeg virtual filesystem
  await ffmpeg.writeFile(inputName, await fetchFile(file));

  // Fast stream copy for video, transcode audio to stereo AAC for 100% web compatibility
  await ffmpeg.exec([
    '-i', inputName,
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '256k',
    '-ac', '2',
    '-movflags', 'faststart',
    outputName,
  ]);

  const data = await ffmpeg.readFile(outputName);

  // Clean up virtual memory
  await ffmpeg.deleteFile(inputName);
  await ffmpeg.deleteFile(outputName);

  return new Blob([data.buffer], { type: 'video/mp4' });
}
