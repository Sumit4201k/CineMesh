import { describe, it, expect } from 'vitest';
import { enhanceAudioSDP, getDisplayMediaConstraints, ICE_SERVERS } from '../services/webrtcService';

describe('WebRTC & SDP Munging Engine', () => {
  it('provides public Google STUN servers with zero-cost NAT traversal', () => {
    expect(ICE_SERVERS.iceServers).toBeDefined();
    expect(ICE_SERVERS.iceServers.length).toBeGreaterThanOrEqual(1);
    expect(ICE_SERVERS.iceServers[0].urls).toContain('stun:stun.l.google.com:19302');
  });

  it('builds display media constraints that disable speech filters for lossless stereo sound', () => {
    const constraints = getDisplayMediaConstraints();

    expect(constraints.video.width.ideal).toBe(1920);
    expect(constraints.video.height.ideal).toBe(1080);
    expect(constraints.video.frameRate.ideal).toBe(60);

    // Audio Hi-Fi settings
    expect(constraints.audio.echoCancellation).toBe(false);
    expect(constraints.audio.noiseSuppression).toBe(false);
    expect(constraints.audio.autoGainControl).toBe(false);
    expect(constraints.audio.channelCount).toBe(2);
  });

  it('modifies ONLY Opus fmtp line and never corrupts video codec fmtp lines (Android/iOS H.264/VP9 safety)', () => {
    const rawSdp = [
      'v=0',
      'o=- 123456 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111 103',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=1',
      'a=rtpmap:103 telephone-event/8000',
      'm=video 9 UDP/TLS/RTP/SAVPF 96 102',
      'a=rtpmap:96 VP9/90000',
      'a=fmtp:96 profile-id=0',
      'a=rtpmap:102 H264/90000',
      'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
    ].join('\r\n');

    const mungedSdp = enhanceAudioSDP(rawSdp);
    const lines = mungedSdp.split('\r\n');

    const opusFmtp = lines.find((l) => l.startsWith('a=fmtp:111 '));
    const vp9Fmtp = lines.find((l) => l.startsWith('a=fmtp:96 '));
    const h264Fmtp = lines.find((l) => l.startsWith('a=fmtp:102 '));

    // Opus line gets high-fidelity stereo flags (without duplicate stereo=1)
    expect(opusFmtp).toContain('stereo=1');
    expect(opusFmtp).toContain('sprop-stereo=1');
    expect(opusFmtp).toContain('maxaveragebitrate=262144');
    expect(opusFmtp).toContain('cbr=1');

    // Video fmtp lines MUST remain completely untouched!
    expect(vp9Fmtp).toBe('a=fmtp:96 profile-id=0');
    expect(h264Fmtp).toBe('a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f');

    // Video bitrate cap injected
    expect(mungedSdp).toContain('b=AS:8000');
  });
});
