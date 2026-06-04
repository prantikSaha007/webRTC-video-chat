import React, { useEffect, useCallback, useState, useRef } from "react";
import ReactPlayer from "react-player";
import peer from "../service/peer";
import { useSocket } from "../context/SocketProvider";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import "./room.css";

/**
 * Peer entry stored in state:
 * { socketId, email, stream, callStatus: 'calling'|'answering'|'connected' }
 */

export default function RoomPage() {
  const socket = useSocket();
  const navigate = useNavigate();
  const { roomId } = useParams();
  const location = useLocation();
  const myEmail = location.state?.email || "You";

  const [peers, setPeers] = useState([]); // array of peer entries
  const [myStream, setMyStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [incomingCalls, setIncomingCalls] = useState([]); // [{from, offer, email?}]
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [copied, setCopied] = useState(false);

  const myStreamRef = useRef(null); // ref so callbacks always see latest stream
  const audioTrackRef = useRef(null);
  const videoTrackRef = useRef(null);

  // ── helpers ──────────────────────────────────────────────────────────

  const getShareLink = () => {
    const origin = window.location.origin;
    return `${origin}/?room=${encodeURIComponent(roomId)}`;
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(getShareLink()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const updatePeer = (socketId, updates) => {
    setPeers((prev) =>
      prev.map((p) => (p.socketId === socketId ? { ...p, ...updates } : p))
    );
  };

  const removePeer = (socketId) => {
    peer.closePeer(socketId);
    setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
  };

  // ── start my camera ───────────────────────────────────────────────────
  const startMyStream = useCallback(async () => {
    if (myStreamRef.current) return myStreamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: true,
    });
    myStreamRef.current = stream;
    audioTrackRef.current = stream.getAudioTracks()[0];
    videoTrackRef.current = stream.getVideoTracks()[0];
    setMyStream(stream);
    return stream;
  }, []);

  // ── create a peer connection and attach handlers ──────────────────────
  const buildPeerConnection = useCallback(
    (socketId) => {
      const pc = peer.createPeer(
        socketId,
        // ontrack
        (ev) => {
          const [remoteStream] = ev.streams;
          updatePeer(socketId, { stream: remoteStream, callStatus: "connected" });
        },
        // onnegotiationneeded
        async () => {
          const offer = await peer.getOffer(socketId);
          if (offer) socket.emit("user:call", { to: socketId, offer });
        }
      );
      return pc;
    },
    [socket]
  );

  // ── initiate call to a peer (we are the caller) ───────────────────────
  const callPeer = useCallback(
    async (socketId) => {
      const stream = await startMyStream();
      buildPeerConnection(socketId);
      peer.addTracks(socketId, stream);
      // negotiationneeded fires automatically after addTrack → sends offer
      updatePeer(socketId, { callStatus: "calling" });
    },
    [startMyStream, buildPeerConnection]
  );

  // ── when a new user joins, we call them ───────────────────────────────
  const handleUserJoined = useCallback(
    ({ email, id }) => {
      setPeers((prev) => {
        if (prev.find((p) => p.socketId === id)) return prev;
        return [...prev, { socketId: id, email, stream: null, callStatus: "idle" }];
      });
      callPeer(id);
    },
    [callPeer]
  );

  // ── server sends us the list of peers already in the room ─────────────
  const handleRoomPeers = useCallback(
    ({ peers: existingPeers }) => {
      existingPeers.forEach(({ id, email }) => {
        setPeers((prev) => {
          if (prev.find((p) => p.socketId === id)) return prev;
          return [...prev, { socketId: id, email, stream: null, callStatus: "idle" }];
        });
        callPeer(id);
      });
    },
    [callPeer]
  );

  // ── incoming call from a peer ─────────────────────────────────────────
  const handleIncomingCall = useCallback(({ from, offer }) => {
    setIncomingCalls((prev) => {
      if (prev.find((c) => c.from === from)) return prev;
      return [...prev, { from, offer }];
    });
  }, []);

  const acceptCall = useCallback(
    async ({ from, offer }) => {
      setIncomingCalls((prev) => prev.filter((c) => c.from !== from));
      const stream = await startMyStream();
      buildPeerConnection(from);
      peer.addTracks(from, stream);
      const ans = await peer.getAnswer(from, offer);
      socket.emit("call:accepted", { to: from, ans });
      updatePeer(from, { callStatus: "answering" });
    },
    [socket, startMyStream, buildPeerConnection]
  );

  const declineCall = useCallback(({ from }) => {
    setIncomingCalls((prev) => prev.filter((c) => c.from !== from));
  }, []);

  // ── call accepted (callee responded) ─────────────────────────────────
  const handleCallAccepted = useCallback(
    async ({ from, ans }) => {
      await peer.setRemoteDescription(from, ans);
      // Add tracks if not yet added (edge case)
      if (myStreamRef.current) peer.addTracks(from, myStreamRef.current);
      updatePeer(from, { callStatus: "connected" });
    },
    []
  );

  // ── renegotiation ─────────────────────────────────────────────────────
  const handleNegoIncoming = useCallback(
    async ({ from, offer }) => {
      const ans = await peer.getAnswer(from, offer);
      socket.emit("peer:nego:done", { to: from, ans });
    },
    [socket]
  );

  const handleNegoFinal = useCallback(async ({ from, ans }) => {
    await peer.setRemoteDescription(from, ans);
  }, []);

  // ── peer left ─────────────────────────────────────────────────────────
  const handleUserLeft = useCallback(({ id }) => {
    removePeer(id);
  }, []);

  // ── socket event wiring ───────────────────────────────────────────────
  useEffect(() => {
    socket.on("room:peers", handleRoomPeers);
    socket.on("user:joined", handleUserJoined);
    socket.on("incomming:call", handleIncomingCall);
    socket.on("call:accepted", handleCallAccepted);
    socket.on("peer:nego:needed", handleNegoIncoming);
    socket.on("peer:nego:final", handleNegoFinal);
    socket.on("user:left", handleUserLeft);

    return () => {
      socket.off("room:peers", handleRoomPeers);
      socket.off("user:joined", handleUserJoined);
      socket.off("incomming:call", handleIncomingCall);
      socket.off("call:accepted", handleCallAccepted);
      socket.off("peer:nego:needed", handleNegoIncoming);
      socket.off("peer:nego:final", handleNegoFinal);
      socket.off("user:left", handleUserLeft);
    };
  }, [
    socket,
    handleRoomPeers,
    handleUserJoined,
    handleIncomingCall,
    handleCallAccepted,
    handleNegoIncoming,
    handleNegoFinal,
    handleUserLeft,
  ]);

  // ── media controls ────────────────────────────────────────────────────
  const toggleMute = () => {
    if (audioTrackRef.current) {
      audioTrackRef.current.enabled = !audioTrackRef.current.enabled;
      setIsMuted((m) => !m);
    }
  };

  const toggleVideo = () => {
    if (videoTrackRef.current) {
      videoTrackRef.current.enabled = !videoTrackRef.current.enabled;
      setIsVideoOff((v) => !v);
    }
  };

  const handleLeave = () => {
    if (myStreamRef.current) myStreamRef.current.getTracks().forEach((t) => t.stop());
    peer.closeAll();
    navigate("/");
  };

  // ── layout helpers ────────────────────────────────────────────────────
  const connectedPeers = peers.filter((p) => p.stream);
  const totalTiles = 1 + connectedPeers.length; // me + connected peers
  const gridClass = `video-grid grid-${Math.min(totalTiles, 6)}`;

  const avatarColor = (email) => {
    const colors = ["#4f46e5", "#0891b2", "#059669", "#d97706", "#dc2626", "#7c3aed"];
    let h = 0;
    for (let i = 0; i < (email || "").length; i++) h = (h * 31 + email.charCodeAt(i)) & 0xffff;
    return colors[h % colors.length];
  };

  const initials = (email) =>
    (email || "?")
      .split("@")[0]
      .split(/[._-]/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || "")
      .join("") || "?";

  // ── render ────────────────────────────────────────────────────────────
  return (
    <div className="room-root">
      {/* Header */}
      <header className="room-header">
        <div className="room-brand">
          <svg width="28" height="28" viewBox="0 0 40 40" fill="none">
            <rect width="40" height="40" rx="10" fill="#4f46e5"/>
            <circle cx="14" cy="17" r="4.5" fill="white" fillOpacity="0.9"/>
            <circle cx="26" cy="17" r="4.5" fill="white" fillOpacity="0.9"/>
            <path d="M9 28 Q20 35 31 28" stroke="white" strokeWidth="2.5" strokeLinecap="round" fill="none" strokeOpacity="0.9"/>
          </svg>
          <span className="room-brand-name">NexCall</span>
        </div>

        <div className="room-center-info">
          <span className="room-id-label">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="3"/>
            </svg>
            {roomId}
          </span>
          <span className="participant-count">
            <span className={`hdr-dot ${peers.length > 0 ? "dot-green" : "dot-amber"}`}/>
            {1 + peers.length} / 5
          </span>
        </div>

        <div className="room-header-actions">
          <button
            className="hdr-btn share-hdr-btn"
            onClick={() => setShowSharePanel((v) => !v)}
            title="Share invite link"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
            Invite
          </button>
          <button className="hdr-btn leave-hdr-btn" onClick={handleLeave}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16,17 21,12 16,7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            Leave
          </button>
        </div>
      </header>

      {/* Share panel dropdown */}
      {showSharePanel && (
        <div className="share-panel">
          <p className="share-panel-title">Invite others to this room</p>
          <div className="share-panel-row">
            <span className="share-panel-url">{getShareLink()}</span>
            <button className="copy-btn-panel" onClick={handleCopyLink}>
              {copied ? "✓ Copied!" : "Copy"}
            </button>
          </div>
          <p className="share-panel-note">Anyone with this link can join (max 5 people).</p>
        </div>
      )}

      {/* Incoming call toasts */}
      {incomingCalls.length > 0 && (
        <div className="toast-stack">
          {incomingCalls.map((call) => (
            <div key={call.from} className="incoming-toast">
              <div className="toast-avatar" style={{ background: avatarColor(call.from) }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
              </div>
              <div className="toast-info">
                <span className="toast-title">Incoming call</span>
                <span className="toast-sub">{call.email || call.from.slice(0, 8)}</span>
              </div>
              <button className="toast-decline" onClick={() => declineCall(call)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
              <button className="toast-accept" onClick={() => acceptCall(call)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.37 2 2 0 0 1 3.59 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.91 8.96a16 16 0 0 0 6 6l.92-.92a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Video grid */}
      <main className="room-main">
        <div className={gridClass}>
          {/* My tile */}
          <div className="video-tile my-tile">
            {myStream && !isVideoOff ? (
              <ReactPlayer playing muted height="100%" width="100%" url={myStream}
                style={{ display: "block" }} />
            ) : (
              <div className="avatar-placeholder" style={{ background: avatarColor(myEmail) }}>
                <span className="avatar-initials">{initials(myEmail)}</span>
              </div>
            )}
            <div className="tile-bar">
              <span className="tile-name">
                <span className="tile-dot" />
                {myEmail.split("@")[0]}
                {isMuted && <span className="mute-badge">🔇</span>}
              </span>
            </div>
          </div>

          {/* Remote peers */}
          {peers.map((p) => (
            <div key={p.socketId} className="video-tile remote-tile">
              {p.stream ? (
                <ReactPlayer playing height="100%" width="100%" url={p.stream}
                  style={{ display: "block" }} />
              ) : (
                <div className="avatar-placeholder" style={{ background: avatarColor(p.email) }}>
                  <span className="avatar-initials">{initials(p.email)}</span>
                  <span className="connecting-badge">
                    {p.callStatus === "calling" || p.callStatus === "answering"
                      ? "Connecting…"
                      : "Waiting…"}
                  </span>
                </div>
              )}
              <div className="tile-bar">
                <span className="tile-name">
                  <span className={`tile-dot ${p.stream ? "dot-live" : "dot-wait"}`} />
                  {(p.email || p.socketId).split("@")[0]}
                </span>
              </div>
            </div>
          ))}

          {/* Empty slots up to 5 */}
          {peers.length < 4 && (
            <div className="video-tile empty-tile">
              <div className="empty-inner">
                <div className="empty-icon">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                    <circle cx="9" cy="7" r="4"/>
                    <line x1="19" y1="8" x2="19" y2="14"/>
                    <line x1="22" y1="11" x2="16" y2="11"/>
                  </svg>
                </div>
                <p className="empty-label">Invite someone</p>
                <button className="empty-invite-btn" onClick={() => setShowSharePanel(true)}>
                  Copy link
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Control bar */}
      <div className="control-bar">
        <div className="ctrl-group">
          <button
            className={`ctrl-pill ${isMuted ? "ctrl-pill-off" : ""}`}
            onClick={toggleMute}
            disabled={!myStream}
            title={isMuted ? "Unmute" : "Mute mic"}
          >
            {isMuted ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="1" y1="1" x2="23" y2="23"/>
                <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
                <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>
                <line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
            )}
            <span>{isMuted ? "Unmute" : "Mute"}</span>
          </button>

          <button
            className={`ctrl-pill ${isVideoOff ? "ctrl-pill-off" : ""}`}
            onClick={toggleVideo}
            disabled={!myStream}
            title={isVideoOff ? "Start camera" : "Stop camera"}
          >
            {isVideoOff ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/>
                <line x1="1" y1="1" x2="23" y2="23"/>
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="23 7 16 12 23 17 23 7"/>
                <rect x="1" y="5" width="15" height="14" rx="2"/>
              </svg>
            )}
            <span>{isVideoOff ? "Start video" : "Stop video"}</span>
          </button>

          <button className="ctrl-pill share-ctrl-pill" onClick={() => setShowSharePanel((v) => !v)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
            <span>Invite</span>
          </button>
        </div>

        <button className="end-call-btn" onClick={handleLeave}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.42 19.42 0 0 1 4.69 12"/>
            <path d="M22 2L2 22"/>
          </svg>
          End call
        </button>
      </div>
    </div>
  );
}
