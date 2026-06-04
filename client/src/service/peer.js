const ICE_SERVERS = {
  iceServers: [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:global.stun.twilio.com:3478",
      ],
    },
  ],
};

class PeerService {
  constructor() {
    // Map<socketId, RTCPeerConnection>
    this.peers = new Map();
  }

  /**
   * Create a new RTCPeerConnection for the given remote socket id.
   * Returns the connection so callers can attach ontrack / onicecandidate.
   */
  createPeer(socketId, onTrack, onNegotiationNeeded) {
    if (this.peers.has(socketId)) {
      this.peers.get(socketId).close();
    }
    const pc = new RTCPeerConnection(ICE_SERVERS);

    if (onTrack) pc.addEventListener("track", onTrack);
    if (onNegotiationNeeded) pc.addEventListener("negotiationneeded", onNegotiationNeeded);

    this.peers.set(socketId, pc);
    return pc;
  }

  getPeer(socketId) {
    return this.peers.get(socketId) || null;
  }

  async getOffer(socketId) {
    const pc = this.peers.get(socketId);
    if (!pc) return null;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(new RTCSessionDescription(offer));
    return offer;
  }

  async getAnswer(socketId, offer) {
    const pc = this.peers.get(socketId);
    if (!pc) return null;
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(new RTCSessionDescription(ans));
    return ans;
  }

  async setRemoteDescription(socketId, sdp) {
    const pc = this.peers.get(socketId);
    if (pc) await pc.setRemoteDescription(new RTCSessionDescription(sdp));
  }

  addTracks(socketId, stream) {
    const pc = this.peers.get(socketId);
    if (!pc || !stream) return;
    stream.getTracks().forEach((track) => {
      // Avoid duplicate tracks
      const senders = pc.getSenders();
      const already = senders.some((s) => s.track === track);
      if (!already) pc.addTrack(track, stream);
    });
  }

  closePeer(socketId) {
    const pc = this.peers.get(socketId);
    if (pc) {
      pc.close();
      this.peers.delete(socketId);
    }
  }

  closeAll() {
    this.peers.forEach((pc) => pc.close());
    this.peers.clear();
  }
}

// Export a singleton
export default new PeerService();
