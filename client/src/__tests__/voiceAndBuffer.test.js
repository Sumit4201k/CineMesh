import { describe, it, expect } from 'vitest';
import { applyJitterBufferDelay, getVoiceMicrophoneConstraints } from '../services/webrtc/voiceAndBufferService';

describe('Voice & Jitter Buffer Tuning Engine', () => {
  it('provides voice-optimized constraints with AEC and noise suppression enabled for speech', () => {
    const constraints = getVoiceMicrophoneConstraints();

    expect(constraints.audio.echoCancellation).toBe(true);
    expect(constraints.audio.noiseSuppression).toBe(true);
    expect(constraints.audio.autoGainControl).toBe(true);
    expect(constraints.audio.channelCount).toBe(1); // Mono for voice efficiency
  });

  it('sets playoutDelayHint on video and audio receivers to absorb network jitter', () => {
    const mockTrack = { kind: 'video' };
    const mockReceiver = {
      track: mockTrack,
      playoutDelayHint: 0,
    };

    const mockPeerConnection = {
      getReceivers: () => [mockReceiver],
    };

    const applied = applyJitterBufferDelay(mockPeerConnection, 2.5);
    expect(applied).toBe(true);
    expect(mockReceiver.playoutDelayHint).toBe(2.5);
  });
});
