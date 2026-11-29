/**
 * @file mediaCapture.js
 * @description Handles video and audio stream acquisition for:
 * 1. Desktop & System Audio Screen Share
 * 2. Direct Local Movie File Streaming (MP4, WebM, and MKV Wasm remuxing)
 */

import { remuxMkvToMp4 } from './mkvTranscoder';

/**
 * Returns DisplayMedia constraints configured for:
 * - 1920x1080 resolution @ 60 FPS
 * - Echo cancellation OFF (Preserves cinema reverb and spatial effects)
 * - Noise suppression OFF (Preserves background score and subtle instruments)
 * - Auto gain control OFF (Preserves cinematic dynamic volume range)
 */
export function getDisplayMediaConstraints() {
  return {
    video: {
      width: { ideal: 1920, max: 1920 },
      height: { ideal: 1080, max: 1080 },
      frameRate: { ideal: 60, max: 60 },
      cursor: 'always',
    },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2, // Stereo 2-channel
      sampleRate: 48000,
    },
  };
}

/**
 * Streams a local movie file directly into WebRTC:
 * - If file is .mkv, optionally passes through Wasm remuxing if native playback is unsupported.
 * - Extracts live decoded frames & audio output via HTMLMediaElement.captureStream(60).
 * 
 * @param {File} file - Local movie file (.mp4, .mkv, .webm)
 * @param {HTMLVideoElement} videoElement - Reference to player video tag
 * @param {Function} onProgress - Progress callback for MKV processing
 * @returns {Promise<{ stream: MediaStream, fileUrl: string }>}
 */
export async function captureLocalFileStream(file, videoElement, onProgress) {
  let playableFile = file;

  const isMkv = file.name.toLowerCase().endsWith('.mkv');

  // Check if browser can play MKV natively; if not, use Wasm remuxer
  if (isMkv && !videoElement.canPlayType('video/x-matroska')) {
    try {
      if (onProgress) onProgress(10);
      const remuxedBlob = await remuxMkvToMp4(file, onProgress);
      playableFile = new File([remuxedBlob], file.name.replace(/\.mkv$/i, '.mp4'), {
        type: 'video/mp4',
      });
    } catch (wasmErr) {
      console.warn('Wasm remuxing fallback to direct blob load:', wasmErr);
      // Fallback: try loading directly in case Chrome has partial Matroska support
    }
  }

  return new Promise((resolve, reject) => {
    try {
      const fileUrl = URL.createObjectURL(playableFile);
      videoElement.src = fileUrl;
      videoElement.load();

      videoElement.onloadedmetadata = () => {
        const stream = videoElement.captureStream
          ? videoElement.captureStream(60)
          : videoElement.mozCaptureStream(60);
        resolve({ stream, fileUrl });
      };

      videoElement.onerror = (e) => reject(e);
    } catch (err) {
      reject(err);
    }
  });
}
