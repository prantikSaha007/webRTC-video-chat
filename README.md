# NexCall v2 — Multi-Party WebRTC Video Chat

A production-ready peer-to-peer video calling app. Up to **5 participants** per room, shareable invite links, no sign-up required.

```
nexcall/
├── client/          # React 19 + Vite frontend
│   ├── src/
│   │   ├── context/SocketProvider.jsx   # Socket.IO context (reads VITE_SERVER_URL)
│   │   ├── screens/
│   │   │   ├── lobby.jsx / lobby.css    # Join screen + share link
│   │   │   └── Room.jsx  / room.css     # Multi-party video call screen
│   │   ├── service/peer.js              # PeerService — one RTCPeerConnection per peer
│   │   ├── App.jsx / main.jsx
│   │   └── index.css
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
└── server/
    ├── index.js       # Socket.IO signaling server (multi-party, room:full guard)
    ├── package.json
    └── .env.example
```

---

## Quick start (local)

### 1 — Server

```bash
cd server
npm install
npm run dev        # nodemon auto-reload
# or: npm start   # plain node
```

Runs on **http://localhost:8000**

### 2 — Client

```bash
cd client
cp .env.example .env   # VITE_SERVER_URL=http://localhost:8000
npm install
npm run dev
```

Runs on **http://localhost:3000**

### 3 — Test with two tabs

- Open `http://localhost:3000` in **two different browser tabs** (or devices on the same network)
- Enter any email + the same room code in both
- Click the **🔄 generate** button to auto-create a random code if you want
- Copy the invite link and paste it in the second tab — it pre-fills the room code automatically
- Join from both tabs → cameras connect automatically

---

## Shareable invite links

The lobby generates a link in the format:

```
https://your-domain.com/?room=swift-cedar-4821
```

Anyone who opens this link has the room code pre-filled. They only need to enter their email and click **Join room**.

---

## Production deployment

### Environment variables

| Variable | Where | Description |
|---|---|---|
| `VITE_SERVER_URL` | `client/.env` | Full URL of deployed signaling server |
| `PORT` | `server/.env` | Port to listen on (default: 8000) |

### Deploy server (e.g. Railway / Render / Fly.io)

```bash
cd server
# Set PORT env var on your platform (usually automatic)
npm start
```

After deploy, note your server URL, e.g. `https://nexcall-server.up.railway.app`

### Deploy client (e.g. Vercel / Netlify)

```bash
cd client
# Set VITE_SERVER_URL=https://nexcall-server.up.railway.app in your platform's env vars
npm run build   # outputs to dist/
```

Point your host at the `dist/` folder. Since this is a SPA, configure a catch-all rewrite:
- **Vercel**: add `vercel.json` → `{ "rewrites": [{ "source": "/(.*)", "destination": "/" }] }`
- **Netlify**: add `public/_redirects` → `/* /index.html 200`

---

## How multi-party works

When participant **D** joins a room where **A, B, C** already are:

```
D joins
  └─ server sends D the list: [A, B, C]            (room:peers)
  └─ server tells A, B, C that D joined             (user:joined)

D creates a PeerConnection to each of A, B, C      (callPeer × 3)
A, B, C each create a PeerConnection back to D     (callPeer × 1 each)

Result: full mesh — every pair has a direct P2P connection
```

Maximum: **5 participants → 10 peer connections** (n*(n-1)/2 = 5*4/2).  
The server enforces the 5-person cap and sends `room:full` if exceeded.

---

## What changed from v1 (bug fixes carried forward)

All 10 bug fixes from v1 are included, plus:

| # | Change |
|---|---|
| 1 | **Multi-party**: `PeerService` now manages a `Map<socketId, RTCPeerConnection>` instead of a single peer |
| 2 | **room:full guard**: server rejects the 6th joiner and client shows a clear error message |
| 3 | **Shareable links**: `?room=` query param pre-fills the lobby; copy-link button in lobby + room |
| 4 | **user:left event**: when someone disconnects, their tile is removed from all other clients |
| 5 | **Avatar fallbacks**: coloured initials shown while video is connecting or camera is off |
| 6 | **Invite panel in room**: header Invite button + control-bar button open a share panel |
| 7 | **Light UI**: off-white `#f5f4f1` background, indigo `#4f46e5` accents, no dark theme |
| 8 | **VITE_SERVER_URL env var**: client reads server URL from env for production deployments |
| 9 | **PORT env var**: server reads port from env, plays well with Railway/Render/Fly |
| 10 | **Incoming call toasts**: non-blocking toast-style accept/decline instead of a full-screen overlay |
