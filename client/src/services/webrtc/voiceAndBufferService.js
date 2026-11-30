/**
 * @file voiceAndBufferService.js
 * @description Provides:
 * 1. Independent voice microphone audio constraints (with Echo Cancellation & Noise Suppression)
 * 2. PlayoutDelayHint Jitter Buffer tuning to absorb Wi-Fi instability and packet jitter.
 */

/**
 * Returns audio constraints optimized for human voice speech.
 * Enables AEC, NS, and AGC so microphone speech is crystal clear
 * without polluting or degrading the high-fidelity stereo movie stream.
 */
export function getVoiceMicrophoneConstraints() {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1, // Mono for efficient voice
    },
    video: false,
  };
}

/**
 * Applies a playout delay buffer (jitter buffer) to all WebRTC receivers.
 * Setting playoutDelayHint tells the browser to hold 1.5 to 3.0 seconds of frames
 * in memory before rendering. This prevents stuttering on unstable Wi-Fi connections!
 * 
 * @param {RTCPeerConnection} peerConnection 
 * @param {number} delaySeconds (default: 2.0s)
 * @returns {boolean}
 */
export function applyJitterBufferDelay(peerConnection, delaySeconds = 2.0) {
  if (!peerConnection || typeof peerConnection.getReceivers !== 'function') {
    return false;
  }

  let applied = false;
  const receivers = peerConnection.getReceivers();

  receivers.forEach((receiver) => {
    if ('playoutDelayHint' in receiver) {
      receiver.playoutDelayHint = delaySeconds;
      applied = true;
    }
  });

  return applied;
}
