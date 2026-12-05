/**
 * @file sdpMunger.js
 * @description Modifies WebRTC Session Description Protocol (SDP) strings.
 *
 * WHY IS THIS NEEDED?
 * By default, browsers optimize WebRTC audio for voice calls (32kbps Mono).
 * They aggressively filter out background noise, which cuts off movie soundtracks and bass.
 *
 * SDP MUNGING SOLUTION:
 * We locate ONLY the Opus audio payload type from `a=rtpmap:<pt> opus/48000`
 * and append high-fidelity flags to its specific `a=fmtp:<pt>` line without
 * ever touching video codec fmtp lines (which would break Android/iOS H.264/VP9 decoders).
 */

export function enhanceAudioSDP(sdp) {
  if (!sdp) return sdp;
  let modifiedSdp = sdp;

  // 1. Target ONLY the Opus payload type so video fmtp lines remain untouched
  const opusMatch = modifiedSdp.match(/a=rtpmap:(\d+) opus\/48000/i);
  if (opusMatch) {
    const opusPayloadType = opusMatch[1];
    const fmtpRegex = new RegExp(`(a=fmtp:${opusPayloadType} [^\\r\\n]+)`, 'g');
    const opusParams = 'stereo=1;sprop-stereo=1;maxaveragebitrate=262144;cbr=1;maxplaybackrate=48000';

    if (fmtpRegex.test(modifiedSdp)) {
      modifiedSdp = modifiedSdp.replace(fmtpRegex, (match) => {
        if (match.includes('maxaveragebitrate=')) return match;
        return `${match};${opusParams}`;
      });
    } else {
      const rtpmapRegex = new RegExp(`(a=rtpmap:${opusPayloadType} opus\\/48000[^\\r\\n]*\\r\\n)`, 'i');
      modifiedSdp = modifiedSdp.replace(
        rtpmapRegex,
        `$1a=fmtp:${opusPayloadType} minptime=10;useinbandfec=1;${opusParams}\r\n`
      );
    }
  }

  // 2. Inject 8 Mbps bandwidth allocation for 1080p60 video line
  if (modifiedSdp.includes('m=video') && !modifiedSdp.includes('b=AS:')) {
    modifiedSdp = modifiedSdp.replace(
      /(m=video [^\r\n]+\r\n)/g,
      '$1b=AS:8000\r\n'
    );
  }

  return modifiedSdp;
}
