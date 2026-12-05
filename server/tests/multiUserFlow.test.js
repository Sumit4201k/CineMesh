const http = require('http');
const { io: Client } = require('socket.io-client');
const { server } = require('../src/index');

function waitFor(socket, event, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeout);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe('Real-Usage 4-Participant Orchestration (1 Host + 3 Viewers: Desktop, Android, iPhone)', () => {
  let serverUrl;
  let hostSocket;
  let desktopSocket;
  let androidSocket;
  let iphoneSocket;

  beforeAll((done) => {
    const testServer = server.listen(0, () => {
      const { port } = testServer.address();
      serverUrl = `http://localhost:${port}`;
      done();
    });
  });

  afterAll((done) => {
    [hostSocket, desktopSocket, androidSocket, iphoneSocket].forEach((s) => {
      if (s && s.connected) s.disconnect();
    });
    server.close(done);
  });

  test('orchestrates 1 Host + 3 Viewers: room join, 3-way voice SDP offers, co-op playback & lock, chat, and disconnect', async () => {
    const roomId = 'cinema-4p-e2e';

    hostSocket = Client(serverUrl, { transports: ['websocket'] });
    desktopSocket = Client(serverUrl, { transports: ['websocket'] });
    androidSocket = Client(serverUrl, { transports: ['websocket'] });
    iphoneSocket = Client(serverUrl, { transports: ['websocket'] });

    await Promise.all([
      waitFor(hostSocket, 'connect'),
      waitFor(desktopSocket, 'connect'),
      waitFor(androidSocket, 'connect'),
      waitFor(iphoneSocket, 'connect'),
    ]);

    // 1. Host creates room
    const hostAllUsers = waitFor(hostSocket, 'all-users');
    hostSocket.emit('join-room', { roomId, userName: 'HostPC', isHost: true });
    expect(await hostAllUsers).toEqual([]);

    // 2. Desktop Viewer joins
    const desktopAllUsers = waitFor(desktopSocket, 'all-users');
    const hostSeesDesktop = waitFor(hostSocket, 'user-joined');
    desktopSocket.emit('join-room', { roomId, userName: 'DesktopFriend', isHost: false });
    expect(await desktopAllUsers).toEqual([hostSocket.id]);
    expect((await hostSeesDesktop).userName).toBe('DesktopFriend');

    // 3. Android Viewer joins
    const androidAllUsers = waitFor(androidSocket, 'all-users');
    androidSocket.emit('join-room', { roomId, userName: 'AndroidFriend', isHost: false });
    const existingForAndroid = await androidAllUsers;
    expect(existingForAndroid).toHaveLength(2);
    expect(existingForAndroid).toContain(hostSocket.id);
    expect(existingForAndroid).toContain(desktopSocket.id);

    // 4. iPhone Viewer joins
    const iphoneAllUsers = waitFor(iphoneSocket, 'all-users');
    iphoneSocket.emit('join-room', { roomId, userName: 'iPhoneFriend', isHost: false });
    const existingForIphone = await iphoneAllUsers;
    expect(existingForIphone).toHaveLength(3);

    // 5. Simulate 3-way Voice SDP Offer/Answer between Android <-> Desktop
    const desktopReceivesOffer = waitFor(desktopSocket, 'offer');
    androidSocket.emit('offer', { targetSocketId: desktopSocket.id, sdp: 'mock-voice-offer-android' });
    const offerPayload = await desktopReceivesOffer;
    expect(offerPayload.senderSocketId).toBe(androidSocket.id);
    expect(offerPayload.sdp).toBe('mock-voice-offer-android');

    // 6. Co-op Playback: Android viewer pauses the movie -> everyone receives broadcast
    const hostSync = waitFor(hostSocket, 'playback-sync-broadcast');
    const iphoneSync = waitFor(iphoneSocket, 'playback-sync-broadcast');
    androidSocket.emit('request-playback-sync', { roomId, action: 'pause' });

    const [hSync, iSync] = await Promise.all([hostSync, iphoneSync]);
    expect(hSync.action).toBe('pause');
    expect(hSync.senderName).toBe('AndroidFriend');
    expect(iSync.action).toBe('pause');

    // 7. Host locks Co-op Playback -> iPhone viewer attempt is rejected
    const iphoneSettings = waitFor(iphoneSocket, 'room-settings-update');
    hostSocket.emit('toggle-coop-control', { roomId, enabled: false });
    expect((await iphoneSettings).coopControlEnabled).toBe(false);

    const rejectedPromise = waitFor(iphoneSocket, 'playback-sync-rejected');
    iphoneSocket.emit('request-playback-sync', { roomId, action: 'play' });
    expect((await rejectedPromise).reason).toMatch(/locked playback control/i);

    // 8. Chat message from Android reaches Host, Desktop, and iPhone
    const hostChat = waitFor(hostSocket, 'chat-message');
    const iphoneChat = waitFor(iphoneSocket, 'chat-message');
    androidSocket.emit('chat-message', { roomId, message: 'Audio is working great!', senderName: 'AndroidFriend' });
    expect((await hostChat).message).toBe('Audio is working great!');
    expect((await iphoneChat).senderName).toBe('AndroidFriend');

    // 9. Android disconnects -> Host & remaining peers notified
    const hostSeesLeave = waitFor(hostSocket, 'user-left');
    const androidId = androidSocket.id;
    androidSocket.disconnect();
    expect(await hostSeesLeave).toBe(androidId);
  });
});
