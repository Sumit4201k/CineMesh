/**
 * @file signalingHandler.js
 * @description Handles WebRTC SDP offers, SDP answers, ICE candidates,
 * room join events, chat messages, playback sync control (Co-op/Decentralized Play/Pause),
 * and socket disconnect cleanup.
 */

const { roomStore } = require('../stores/roomStore');

// In-memory map of roomId -> { coopControlEnabled: boolean }
const roomSettings = new Map();

function registerSignalingHandlers(io, socket) {
  // ==========================================
  // 1. ROOM JOINING & PEER DISCOVERY
  // ==========================================
  socket.on('join-room', ({ roomId, userName, isHost }) => {
    socket.join(roomId);
    socket.data = { roomId, userName, isHost };

    if (!roomSettings.has(roomId)) {
      roomSettings.set(roomId, { coopControlEnabled: true });
    }

    // Register user in store and get other peers already waiting in the lounge
    const existingUserIds = roomStore.addUser(roomId, socket.id, { userName, isHost });

    // Tell the newly joined user about everyone already in the room
    socket.emit('all-users', existingUserIds);

    // Send current room settings (co-op mode state)
    socket.emit('room-settings-update', roomSettings.get(roomId));

    // Notify other peers in the room that a new participant has arrived
    socket.to(roomId).emit('user-joined', {
      socketId: socket.id,
      userName,
      isHost,
    });
  });

  // ==========================================
  // 2. WEBRTC SDP OFFER RELAY (Host -> Viewer)
  // ==========================================
  socket.on('offer', ({ targetSocketId, sdp }) => {
    io.to(targetSocketId).emit('offer', {
      senderSocketId: socket.id,
      sdp,
    });
  });

  // ==========================================
  // 3. WEBRTC SDP ANSWER RELAY (Viewer -> Host)
  // ==========================================
  socket.on('answer', ({ targetSocketId, sdp }) => {
    io.to(targetSocketId).emit('answer', {
      senderSocketId: socket.id,
      sdp,
    });
  });

  // ==========================================
  // 4. ICE CANDIDATE EXCHANGE (NAT Traversal)
  // ==========================================
  socket.on('ice-candidate', ({ targetSocketId, candidate }) => {
    io.to(targetSocketId).emit('ice-candidate', {
      senderSocketId: socket.id,
      candidate,
    });
  });

  // ==========================================
  // 5. DECENTRALIZED CO-OP PLAYBACK SYNC & PERMISSIONS
  // ==========================================
  // Host updates co-op permission toggle (allow/disallow viewers to pause/play)
  socket.on('toggle-coop-control', ({ roomId, enabled }) => {
    if (socket.data?.isHost) {
      const settings = roomSettings.get(roomId) || {};
      settings.coopControlEnabled = !!enabled;
      roomSettings.set(roomId, settings);
      io.to(roomId).emit('room-settings-update', settings);
    }
  });

  // Viewer or Host requests a play/pause action
  socket.on('request-playback-sync', ({ roomId, action, seekTime }) => {
    const settings = roomSettings.get(roomId) || { coopControlEnabled: true };
    const isHost = socket.data?.isHost;

    // Allowed if user is host OR if co-op control is enabled
    if (isHost || settings.coopControlEnabled) {
      io.to(roomId).emit('playback-sync-broadcast', {
        action, // 'play' | 'pause' | 'seek'
        seekTime,
        senderName: socket.data?.userName || 'A viewer',
        senderSocketId: socket.id,
        timestamp: Date.now(),
      });
    } else {
      socket.emit('playback-sync-rejected', {
        reason: 'Host has locked playback control for viewers.',
      });
    }
  });

  // ==========================================
  // 6. ROOM CHAT RELAY
  // ==========================================
  socket.on('chat-message', ({ roomId, message, senderName, timestamp }) => {
    io.to(roomId).emit('chat-message', {
      senderSocketId: socket.id,
      senderName,
      message,
      timestamp: timestamp || new Date().toISOString(),
    });
  });

  // ==========================================
  // 7. DISCONNECTION & CLEANUP
  // ==========================================
  socket.on('disconnect', () => {
    const roomId = socket.data?.roomId;
    if (roomId) {
      const isEmpty = roomStore.removeUser(roomId, socket.id);
      if (isEmpty) {
        roomSettings.delete(roomId);
      } else {
        socket.to(roomId).emit('user-left', socket.id);
      }
    }
  });
}

module.exports = { registerSignalingHandlers };
