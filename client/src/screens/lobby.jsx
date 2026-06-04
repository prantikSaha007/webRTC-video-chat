import React, { useState, useCallback, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSocket } from "../context/SocketProvider";
import "./lobby.css";

function generateRoomCode() {
  const adj  = ["swift","calm","bright","cool","fresh","clear","bold","neat","soft","keen"];
  const noun = ["cedar","river","cloud","stone","ember","maple","ocean","grove","spark","ridge"];
  const num  = Math.floor(1000 + Math.random() * 9000);
  return `${adj[Math.random() * adj.length | 0]}-${noun[Math.random() * noun.length | 0]}-${num}`;
}

export default function LobbyScreen() {
  const [searchParams]  = useSearchParams();
  const [email, setEmail]   = useState("");
  const [room,  setRoom]    = useState(() => searchParams.get("room") || "");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError]   = useState("");
  const [focusedField, setFocusedField] = useState(null);
  const [copied, setCopied] = useState(false);

  const socket   = useSocket();
  const navigate = useNavigate();

  const handleSubmitForm = useCallback(
    (e) => {
      e.preventDefault();
      if (!email.trim() || !room.trim()) return;
      setError("");
      setIsLoading(true);
      socket.emit("room:join", { email: email.trim(), room: room.trim() });
    },
    [email, room, socket]
  );

  const handleJoinRoom = useCallback(
    (data) => {
      setIsLoading(false);
      navigate(`/room/${data.room}`, { state: { email: data.email, room: data.room } });
    },
    [navigate]
  );

  const handleRoomFull = useCallback(() => {
    setIsLoading(false);
    setError("This room is full (max 5 participants). Try a different room code.");
  }, []);

  useEffect(() => {
    socket.on("room:join",  handleJoinRoom);
    socket.on("room:full",  handleRoomFull);
    return () => {
      socket.off("room:join",  handleJoinRoom);
      socket.off("room:full",  handleRoomFull);
    };
  }, [socket, handleJoinRoom, handleRoomFull]);

  const handleGenerateRoom = () => {
    setRoom(generateRoomCode());
    setError("");
  };

  const shareLink = room.trim()
    ? `${window.location.origin}/?room=${encodeURIComponent(room.trim())}`
    : "";

  const handleCopyLink = () => {
    if (!shareLink) return;
    navigator.clipboard.writeText(shareLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="lobby-root">
      <div className="lobby-bg-pattern" />

      <div className="lobby-split">
        {/* ── Left branding panel ── */}
        <div className="lobby-left">
          <div className="brand-mark">
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
              <rect width="40" height="40" rx="12" fill="#4f46e5"/>
              <circle cx="14" cy="17" r="4.5" fill="white" fillOpacity="0.9"/>
              <circle cx="26" cy="17" r="4.5" fill="white" fillOpacity="0.9"/>
              <path d="M9 28 Q20 35 31 28" stroke="white" strokeWidth="2.5" strokeLinecap="round" fill="none" strokeOpacity="0.9"/>
            </svg>
            <span className="brand-name">NexCall</span>
          </div>

          <div className="hero-text">
            <h1>Video calls that<br /><em>just work</em></h1>
            <p>No downloads. No accounts. Up to 5 people in one room — peer-to-peer and private.</p>
          </div>

          <ul className="feature-list">
            <li>
              <span className="feat-icon feat-green">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20,6 9,17 4,12"/></svg>
              </span>
              Up to 5 participants per room
            </li>
            <li>
              <span className="feat-icon feat-blue">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20,6 9,17 4,12"/></svg>
              </span>
              Share a link — anyone can join instantly
            </li>
            <li>
              <span className="feat-icon feat-violet">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20,6 9,17 4,12"/></svg>
              </span>
              WebRTC peer-to-peer encrypted
            </li>
          </ul>
        </div>

        {/* ── Right form panel ── */}
        <div className="lobby-right">
          <div className="lobby-card">
            <h2 className="card-title">Join a room</h2>
            <p className="card-sub">Enter your email and a room code to get started.</p>

            <form onSubmit={handleSubmitForm} className="lobby-form">
              {/* Email */}
              <div className={`field-group ${focusedField === "email" ? "focused" : ""}`}>
                <label className="field-label" htmlFor="lob-email">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                    <polyline points="22,6 12,13 2,6"/>
                  </svg>
                  Your email
                </label>
                <input
                  id="lob-email"
                  type="email"
                  className="field-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                  autoComplete="email"
                  required
                />
              </div>

              {/* Room code */}
              <div className={`field-group ${focusedField === "room" ? "focused" : ""}`}>
                <label className="field-label" htmlFor="lob-room">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="18" height="18" rx="3"/>
                    <path d="M9 9h6M9 12h6M9 15h4"/>
                  </svg>
                  Room code
                </label>
                <div className="room-input-row">
                  <input
                    id="lob-room"
                    type="text"
                    className="field-input"
                    placeholder="e.g. swift-cedar-4821"
                    value={room}
                    onChange={(e) => { setRoom(e.target.value); setError(""); }}
                    onFocus={() => setFocusedField("room")}
                    onBlur={() => setFocusedField(null)}
                    required
                  />
                  <button
                    type="button"
                    className="gen-btn"
                    onClick={handleGenerateRoom}
                    title="Generate a random room code"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="23,4 23,10 17,10"/>
                      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                    </svg>
                  </button>
                </div>
              </div>

              {/* Invite link preview — shown as soon as room has a value */}
              {shareLink && (
                <div className="share-box">
                  <div className="share-box-inner">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="share-icon">
                      <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                    </svg>
                    <span className="share-url">{shareLink}</span>
                  </div>
                  <button type="button" className="copy-btn" onClick={handleCopyLink}>
                    {copied
                      ? <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20,6 9,17 4,12"/></svg> Copied!</>
                      : <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy link</>
                    }
                  </button>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="error-box">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                  {error}
                </div>
              )}

              <button
                type="submit"
                className={`join-btn ${isLoading ? "loading" : ""}`}
                disabled={isLoading || !email.trim() || !room.trim()}
              >
                {isLoading
                  ? <span className="spinner" />
                  : <>Join room <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12,5 19,12 12,19"/></svg></>
                }
              </button>
            </form>

            <p className="card-footer">Max 5 participants · No sign-up required</p>
          </div>
        </div>
      </div>
    </div>
  );
}
