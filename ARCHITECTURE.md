# NexCall — Architecture & Function Reference

## Table of Contents
1. [Project Structure](#project-structure)
2. [System Architecture](#system-architecture)
3. [Signaling Flow](#signaling-flow)
4. [File-by-File Reference](#file-by-file-reference)
   - [server/index.js](#serverindexjs)
   - [client/src/service/peer.js](#clientsrcservicepeersj)
   - [client/src/context/SocketProvider.jsx](#clientsrccontextsocketproviderjsx)
   - [client/src/screens/lobby.jsx](#clientsrcscreenslobbyjsx)
   - [client/src/screens/Room.jsx](#clientsrcscreensroomjsx)
   - [client/src/App.jsx](#clientsrcappjsx)
   - [client/src/main.jsx](#clientsrcmainjsx)
5. [Socket Event Map](#socket-event-map)
6. [State Shape](#state-shape)
7. [Multi-party Mesh Topology](#multi-party-mesh-topology)

---

## Project Structure

```
nexcall/
├── server/
│   ├── index.js           ← Socket.IO signaling server + HTTP health endpoint
│   ├── package.json
│   ├── .env.example
│   └── .env               ← (you create this; gitignored)
│
└── client/
    ├── src/
    │   ├── main.jsx               ← React entry point
    │   ├── App.jsx                ← Route declarations
    │   ├── index.css              ← Global resets + font import
    │   ├── App.css                ← App-level layout
    │   ├── context/
    │   │   └── SocketProvider.jsx ← Socket.IO singleton via React context
    │   ├── service/
    │   │   └── peer.js            ← PeerService — manages all RTCPeerConnections
    │   └── screens/
    │       ├── lobby.jsx          ← Join / create room screen
    │       ├── lobby.css
    │       ├── Room.jsx           ← Live video call screen
    │       └── room.css
    ├── index.html
    ├── vite.config.js
    ├── package.json
    ├── .env.example
    ├── .env                       ← (you create this; gitignored)
    ├── vercel.json                ← SPA rewrite rule for Vercel
    └── netlify.toml               ← Build config + SPA redirect for Netlify
```

---

## System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     BROWSER (Peer A)                     │
│                                                          │
│  React App                                               │
│  ┌──────────────┐  ┌───────────────┐  ┌──────────────┐  │
│  │ LobbyScreen  │  │  RoomPage     │  │ PeerService  │  │
│  │              │  │               │  │              │  │
│  │ email input  │  │ video grid    │  │ Map<id, PC>  │  │
│  │ room input   │  │ control bar   │  │              │  │
│  │ share link   │  │ share panel   │  │ createPeer() │  │
│  └──────┬───────┘  └──────┬────────┘  │ getOffer()   │  │
│         │                 │           │ getAnswer()  │  │
│  SocketProvider (context) │           │ addTracks()  │  │
│  └─── socket.io-client ───┘           │ closePeer()  │  │
│              │                        └──────┬───────┘  │
└──────────────│────────────────────────────── │ ─────────┘
               │ WebSocket                     │ WebRTC (P2P)
               │ (signaling only)              │ (media streams)
┌──────────────▼──────────────┐               │
│    NexCall Signaling Server  │               │
│    (Node.js + Socket.IO)     │        ┌──────▼──────────────┐
│                              │        │   BROWSER (Peer B)   │
│  roomMembers Map             │        │                      │
│  emailToSocketId Map         │        │  Same React app      │
│  socketidToEmail Map         │        │  PeerService         │
│                              │        │  RTCPeerConnection   │
│  GET /health → JSON stats    │        └─────────────────────-┘
└──────────────────────────────┘
```

**Key principle:** The signaling server only relays small SDP and ICE messages to help peers find each other. Once a call is established, all audio/video flows directly peer-to-peer via WebRTC — the server is not in the media path at all.

---

## Signaling Flow

### Joining a room (Peer D joins a room where A, B, C already are)

```
Peer D                  Server              Peer A / B / C
  │                       │                      │
  │── room:join ─────────►│                      │
  │                       │── user:joined ───────►│  (tells A,B,C about D)
  │◄── room:peers ────────│  [{A}, {B}, {C}]     │  (tells D who is already here)
  │◄── room:join ─────────│  (join confirmed)    │
  │                       │                      │
  │ [D calls A]           │                      │
  │── user:call ─────────►│── incomming:call ───►│A
  │◄── call:accepted ─────│◄── call:accepted ────│A
  │                       │                      │
  │ [D calls B, C — same pattern]                │
  │                       │                      │
  │◄═══════════════ WebRTC P2P audio/video ══════│  (direct, server not involved)
```

### Renegotiation (e.g. adding a screen share track later)

```
Peer A                  Server              Peer B
  │                       │                      │
  │── peer:nego:needed ──►│── peer:nego:needed ──►│  (A sends new offer)
  │◄── peer:nego:final ───│◄── peer:nego:done ────│  (B sends answer)
```

---

## File-by-File Reference

---

### `server/index.js`

The Node.js signaling server. Does **not** handle media — only coordinates who is in which room and relays SDP/ICE messages between browsers.

#### In-memory state

| Variable | Type | Purpose |
|---|---|---|
| `emailToSocketIdMap` | `Map<email, socketId>` | Look up a socket by email |
| `socketidToEmailMap` | `Map<socketId, email>` | Look up an email by socket |
| `roomMembers` | `Map<roomId, Map<socketId, email>>` | Who is in each room |

#### HTTP routes

| Route | Method | Response |
|---|---|---|
| `GET /health` | GET | `{ status, rooms, uptime }` — used by hosting platforms to confirm the server is alive |
| `*` (catch-all) | GET | Plain text "NexCall signaling server" |

#### Socket.IO event handlers

| Event (received) | Payload | What it does |
|---|---|---|
| `room:join` | `{ email, room }` | Checks room is not full (max 5). Adds user to tracking maps and the Socket.IO room. Sends the joiner `room:peers` (existing members) and notifies existing members with `user:joined`. Confirms to joiner with `room:join`. |
| `user:call` | `{ to, offer }` | Forwards an SDP offer to the target socket as `incomming:call`. |
| `call:accepted` | `{ to, ans }` | Forwards an SDP answer to the target socket as `call:accepted`. |
| `peer:nego:needed` | `{ to, offer }` | Forwards a renegotiation offer to the target socket as `peer:nego:needed`. |
| `peer:nego:done` | `{ to, ans }` | Forwards a renegotiation answer to the target socket as `peer:nego:final`. |
| `disconnect` | — | Removes user from all maps and rooms. Emits `user:left` to remaining room members. |

| Event (emitted) | To whom | Payload |
|---|---|---|
| `room:full` | Joiner | `{ room, max }` — room has reached 5 participants |
| `room:peers` | Joiner | `{ peers: [{id, email}] }` — people already in the room |
| `user:joined` | Existing room members | `{ email, id }` — a new person just joined |
| `room:join` | Joiner | `{ email, room }` — join confirmed, navigate to room |
| `incomming:call` | Target | `{ from, offer }` — incoming SDP offer |
| `call:accepted` | Target | `{ from, ans }` — SDP answer |
| `peer:nego:needed` | Target | `{ from, offer }` — renegotiation offer |
| `peer:nego:final` | Target | `{ from, ans }` — renegotiation answer |
| `user:left` | Room members | `{ id, email }` — a participant disconnected |

#### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Port to listen on |
| `ALLOWED_ORIGIN` | `*` | CORS allowed origin — set to exact frontend URL in production |

---

### `client/src/service/peer.js`

A singleton class (`PeerService`) that owns all `RTCPeerConnection` objects. The Room component never constructs peer connections directly — it always goes through this service.

#### Why a singleton?
React components can re-render and remount. Keeping peer connections in a module-level singleton means they survive renders and are accessible from any async callback without stale closure issues.

#### Class: `PeerService`

**Internal state**

| Property | Type | Purpose |
|---|---|---|
| `this.peers` | `Map<socketId, RTCPeerConnection>` | One connection per remote participant |

**Methods**

| Method | Signature | Description |
|---|---|---|
| `createPeer` | `(socketId, onTrack, onNegotiationNeeded) → RTCPeerConnection` | Creates a new `RTCPeerConnection` for `socketId`, attaches the two event listeners, stores it in the map, and returns it. If a connection for this socketId already exists it is closed first. |
| `getPeer` | `(socketId) → RTCPeerConnection \| null` | Returns the existing connection or null. |
| `getOffer` | `async (socketId) → RTCSessionDescriptionInit \| null` | Calls `createOffer()`, sets it as local description, returns the offer SDP. |
| `getAnswer` | `async (socketId, offer) → RTCSessionDescriptionInit \| null` | Sets the remote offer as remote description, calls `createAnswer()`, sets it as local description, returns the answer SDP. |
| `setRemoteDescription` | `async (socketId, sdp) → void` | Applies an SDP answer (from the callee) as the remote description of the connection. |
| `addTracks` | `(socketId, stream) → void` | Adds all tracks from `stream` to the connection. Duplicate-safe — checks existing senders before adding. |
| `closePeer` | `(socketId) → void` | Closes the connection and removes it from the map. Called when a remote peer disconnects. |
| `closeAll` | `() → void` | Closes every connection and clears the map. Called when the local user leaves the room. |

---

### `client/src/context/SocketProvider.jsx`

Creates a single `socket.io-client` connection and exposes it through React context so any component can call `useSocket()` to get it.

#### Exports

| Export | Type | Description |
|---|---|---|
| `SocketProvider` | React component | Wraps the app; creates the socket once via `useMemo` |
| `useSocket` | React hook | Returns the socket instance from context |

#### How the server URL is resolved
```
import.meta.env.VITE_SERVER_URL  ||  "http://localhost:8000"
```
Set `VITE_SERVER_URL` in `client/.env` for local dev or in your host's env vars for production.

---

### `client/src/screens/lobby.jsx`

The join screen. Two panels: left (branding + feature list), right (form).

#### Functions

| Function | Type | Description |
|---|---|---|
| `generateRoomCode` | pure function | Returns a random human-readable code like `"swift-cedar-4821"` by picking one adjective + one noun from fixed lists, then appending a 4-digit number. |
| `LobbyScreen` | React component | The entire lobby screen. |

#### State

| State variable | Initial value | Purpose |
|---|---|---|
| `email` | `""` | Controlled input — user's email address |
| `room` | `searchParams.get("room") \|\| ""` | Controlled input — room code (pre-filled from `?room=` URL param) |
| `isLoading` | `false` | Shows spinner on join button while waiting for server confirmation |
| `error` | `""` | Shown in a red error box (e.g. room full message) |
| `focusedField` | `null` | Tracks which field is focused for label colour animation |
| `copied` | `false` | Toggles copy button label between "Copy link" and "✓ Copied!" |

#### Event handlers

| Handler | Trigger | What it does |
|---|---|---|
| `handleSubmitForm` | Form submit | Validates inputs, sets loading state, emits `room:join` to server |
| `handleJoinRoom` | Socket `room:join` event | Server confirmed join — navigates to `/room/:roomId` passing email+room as route state |
| `handleRoomFull` | Socket `room:full` event | Clears loading, sets error message |
| `handleGenerateRoom` | Click on 🔄 button | Calls `generateRoomCode()` and puts result in room state |
| `handleCopyLink` | Click on Copy button | Writes `shareLink` to clipboard, sets `copied` for 2 seconds |

#### Share link format
```
{window.location.origin}/?room={encodeURIComponent(room)}
```
Shown live in a teal box as soon as `room` has any value. Opening the link pre-fills the room field for the recipient.

---

### `client/src/screens/Room.jsx`

The live video call screen. Manages all WebRTC state and renders the video grid, control bar, share panel, and incoming call toasts.

#### State

| State variable | Purpose |
|---|---|
| `peers` | Array of `{ socketId, email, stream, callStatus }` — one entry per remote participant |
| `myStream` | Local `MediaStream` from camera+mic |
| `isMuted` | Whether the local audio track is disabled |
| `isVideoOff` | Whether the local video track is disabled |
| `incomingCalls` | Queue of `{ from, offer }` objects for pending incoming calls |
| `showSharePanel` | Whether the invite link panel is visible |
| `copied` | Copy-button feedback state |

#### Refs (survive re-renders, safe in async callbacks)

| Ref | Purpose |
|---|---|
| `myStreamRef` | Holds the local `MediaStream`; async callbacks use this instead of the state value |
| `audioTrackRef` | Direct handle to the audio track for mute toggle |
| `videoTrackRef` | Direct handle to the video track for camera toggle |

#### Functions

| Function | Description |
|---|---|
| `getShareLink()` | Returns the invite URL: `{origin}/?room={roomId}` |
| `handleCopyLink()` | Copies share link to clipboard and briefly shows "✓ Copied!" |
| `updatePeer(socketId, updates)` | Immutably merges `updates` into the peer entry matching `socketId` |
| `removePeer(socketId)` | Calls `peer.closePeer(socketId)` then filters that peer out of state |
| `startMyStream()` | Acquires camera + mic once (idempotent — returns cached stream on subsequent calls). Stores stream in ref and state, stores audio/video track refs |
| `buildPeerConnection(socketId)` | Calls `peer.createPeer(socketId, onTrack, onNegotiationNeeded)`. The `onTrack` callback updates the peer's stream in state. The `onNegotiationNeeded` callback gets an SDP offer and emits `user:call` to the server |
| `callPeer(socketId)` | Orchestrates outgoing call: `startMyStream` → `buildPeerConnection` → `peer.addTracks` → `updatePeer(callStatus: "calling")` |
| `handleRoomPeers({ peers })` | Socket handler — fired once on join with the list of existing room members. Adds each to state and calls `callPeer` for each |
| `handleUserJoined({ email, id })` | Socket handler — a new participant joined after us. Adds them to state and calls `callPeer(id)` |
| `handleIncomingCall({ from, offer })` | Socket handler — queues a new incoming call into `incomingCalls` state |
| `acceptCall({ from, offer })` | Removes from queue, acquires media, builds connection, adds tracks, creates SDP answer, emits `call:accepted` |
| `declineCall({ from })` | Removes the call from the `incomingCalls` queue without answering |
| `handleCallAccepted({ from, ans })` | Applies the SDP answer as remote description, ensures tracks are added |
| `handleNegoIncoming({ from, offer })` | Handles renegotiation offer from remote: creates answer, emits `peer:nego:done` |
| `handleNegoFinal({ from, ans })` | Handles renegotiation answer from remote: applies as remote description |
| `handleUserLeft({ id })` | Calls `removePeer(id)` — cleans up connection and removes tile |
| `toggleMute()` | Flips `audioTrackRef.current.enabled` and updates `isMuted` state |
| `toggleVideo()` | Flips `videoTrackRef.current.enabled` and updates `isVideoOff` state |
| `handleLeave()` | Stops all local tracks, calls `peer.closeAll()`, navigates to `/` |
| `avatarColor(email)` | Pure function — deterministic colour from email string using a simple hash mod 6 |
| `initials(email)` | Pure function — extracts up to 2 uppercase initials from the part before `@` |

#### Grid layout logic

| `totalTiles` | CSS class | Layout |
|---|---|---|
| 1 | `grid-1` | Single full-width tile |
| 2 | `grid-2` | Two equal columns |
| 3 | `grid-3` | First tile spans full width, two below |
| 4 | `grid-4` | 2×2 grid |
| 5–6 | `grid-5` / `grid-6` | 3-column grid |

`totalTiles = 1 + peers.length` (my tile + one tile per remote peer).

---

### `client/src/App.jsx`

Declares two routes:

| Path | Component |
|---|---|
| `/` | `LobbyScreen` |
| `/room/:roomId` | `RoomPage` |

---

### `client/src/main.jsx`

Entry point. Wraps the app in:
1. `React.StrictMode`
2. `BrowserRouter` — enables client-side routing
3. `SocketProvider` — creates the Socket.IO connection once at the top of the tree

---

## Socket Event Map

```
CLIENT emits          →    SERVER receives    →    SERVER emits        →    CLIENT listens

room:join             →    room:join          →    room:full           →    lobby (error)
                                              →    room:peers          →    Room (handleRoomPeers)
                                              →    user:joined         →    Room (handleUserJoined)
                                              →    room:join           →    lobby (navigate)

user:call             →    user:call          →    incomming:call      →    Room (handleIncomingCall)

call:accepted         →    call:accepted      →    call:accepted       →    Room (handleCallAccepted)

peer:nego:needed      →    peer:nego:needed   →    peer:nego:needed    →    Room (handleNegoIncoming)

peer:nego:done        →    peer:nego:done     →    peer:nego:final     →    Room (handleNegoFinal)

[socket disconnect]   →    disconnect         →    user:left           →    Room (handleUserLeft)
```

---

## State Shape

### `peers` array (in `RoomPage`)

```js
[
  {
    socketId:   "abc123",          // remote socket id — used as React key and Map key
    email:      "alice@corp.com",  // shown in tile label
    stream:     MediaStream,       // null until WebRTC tracks arrive; triggers ReactPlayer
    callStatus: "connected",       // 'idle' | 'calling' | 'answering' | 'connected'
  },
  // ...one entry per remote participant
]
```

### `roomMembers` map (on server)

```js
Map {
  "swift-cedar-4821" => Map {
    "socketId_A" => "alice@corp.com",
    "socketId_B" => "bob@corp.com",
  },
  "another-room" => Map { ... }
}
```

---

## Multi-party Mesh Topology

NexCall uses a **full mesh** topology: every participant connects directly to every other participant.

```
       A
      / \
     /   \
    B─────C
     \   /
      \ /
       D
```

With N participants there are **N×(N-1)/2** peer connections total:
- 2 people → 1 connection
- 3 people → 3 connections
- 4 people → 6 connections
- 5 people → **10 connections**

Each browser holds N-1 `RTCPeerConnection` objects (one per other participant).

**Why mesh and not SFU?** A Selective Forwarding Unit (like mediasoup or LiveKit) would scale better beyond ~6 people, but requires a media server that re-encodes/routes streams (higher cost, more infrastructure). For up to 5 participants, direct mesh P2P is simpler, cheaper, and has lower latency because media never touches a server.
