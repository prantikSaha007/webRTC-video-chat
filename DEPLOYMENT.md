# NexCall — Deployment Guide

## Overview

NexCall has two independently deployed pieces:

| Piece | What it is | Suggested host |
|---|---|---|
| **Server** | Node.js Socket.IO signaling server | Railway, Render, Fly.io |
| **Client** | React SPA (static files after `npm run build`) | Vercel, Netlify, Cloudflare Pages |

They can be on different hosts. The only requirement is that the client knows the server's URL via the `VITE_SERVER_URL` environment variable at build time.

---

## Prerequisites

Before deploying, make sure you have:

- [x] Node.js ≥ 18 installed locally
- [x] Git repository (GitHub / GitLab / Bitbucket) — most hosts deploy directly from Git
- [x] The project runs locally (`npm run dev` in both `server/` and `client/`)

---

## Step 1 — Deploy the Server

The server **must** be deployed before the client so you have the server URL to paste into the client's environment variables.

---

### Option A — Railway (recommended, free tier available)

1. Go to [railway.app](https://railway.app) and sign in with GitHub.
2. Click **New Project → Deploy from GitHub repo**.
3. Select your repository.
4. Railway will detect a Node.js project. Set the **Root Directory** to `server`.
5. In the Railway dashboard, open your service → **Variables** tab, add:

   | Key | Value |
   |---|---|
   | `PORT` | (leave blank — Railway sets this automatically) |
   | `ALLOWED_ORIGIN` | `https://your-client-domain.vercel.app` ← fill in after client deploy |

6. Click **Deploy**. Railway will run `npm install && npm start`.
7. Go to **Settings → Networking → Generate Domain**. Your server URL will be something like `https://nexcall-server-production.up.railway.app`.
8. Copy this URL — you need it in Step 2.

**Health check:** Visit `https://your-server.railway.app/health` — you should see:
```json
{ "status": "ok", "rooms": 0, "uptime": 42.3 }
```

---

### Option B — Render (free tier available)

1. Go to [render.com](https://render.com) → **New → Web Service**.
2. Connect your GitHub repo. Set **Root Directory** to `server`.
3. Set:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Under **Environment**, add:

   | Key | Value |
   |---|---|
   | `ALLOWED_ORIGIN` | `https://your-client-domain.vercel.app` |

5. Render sets `PORT` automatically — do not set it manually.
6. Click **Create Web Service**. Your URL will be `https://nexcall-server.onrender.com`.

> **Note:** Render free-tier services spin down after 15 minutes of inactivity. The first request after a spin-down takes ~30 seconds. Use a paid plan or an uptime monitor (e.g. UptimeRobot pinging `/health`) to keep it warm.

---

### Option C — Fly.io

1. Install the Fly CLI: `curl -L https://fly.io/install.sh | sh`
2. From inside the `server/` directory:

```bash
cd server
fly auth login
fly launch          # follow prompts, choose a region close to your users
fly secrets set ALLOWED_ORIGIN=https://your-client-domain.vercel.app
fly deploy
```

3. Your server will be at `https://nexcall-server.fly.dev`.

---

## Step 2 — Deploy the Client

### Option A — Vercel (recommended)

1. Go to [vercel.com](https://vercel.com) → **Add New Project**.
2. Import your GitHub repo.
3. Set **Root Directory** to `client`.
4. Vercel auto-detects Vite. Confirm:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
5. Under **Environment Variables**, add:

   | Key | Value |
   |---|---|
   | `VITE_SERVER_URL` | `https://your-server.railway.app` (from Step 1) |

6. Click **Deploy**.

The `vercel.json` file in `client/` already contains the SPA rewrite rule:
```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/" }] }
```
This ensures that direct links like `https://nexcall.vercel.app/room/my-room` work correctly.

---

### Option B — Netlify

1. Go to [netlify.com](https://netlify.com) → **Add new site → Import an existing project**.
2. Connect your GitHub repo. Set **Base directory** to `client`.
3. Confirm:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. Under **Site configuration → Environment variables**, add:

   | Key | Value |
   |---|---|
   | `VITE_SERVER_URL` | `https://your-server.railway.app` |

5. Click **Deploy site**.

The `netlify.toml` file in `client/` handles the SPA redirect automatically:
```toml
[[redirects]]
  from = "/*"
  to   = "/index.html"
  status = 200
```

---

### Option C — Cloudflare Pages

1. Go to [pages.cloudflare.com](https://pages.cloudflare.com) → **Create application → Pages → Connect to Git**.
2. Select your repo. Under **Build settings**:
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `client`
3. Under **Environment variables (production)**, add:

   | Key | Value |
   |---|---|
   | `VITE_SERVER_URL` | `https://your-server.railway.app` |

4. Add a `_redirects` file inside `client/public/` (Cloudflare Pages uses this instead of `netlify.toml`):

```
/* /index.html 200
```

---

## Step 3 — Wire Up CORS

Once both are deployed, update the server's `ALLOWED_ORIGIN` environment variable to your exact client URL:

- On Railway: dashboard → Variables → edit `ALLOWED_ORIGIN`
- On Render: dashboard → Environment → edit `ALLOWED_ORIGIN`
- On Fly.io: `fly secrets set ALLOWED_ORIGIN=https://nexcall.vercel.app`

Then redeploy the server (or it will pick it up on the next restart).

**Example values:**

```
# If client is on Vercel:
ALLOWED_ORIGIN=https://nexcall.vercel.app

# If client is on a custom domain:
ALLOWED_ORIGIN=https://app.nexcall.io

# Multiple origins (Socket.IO supports arrays):
# Edit server/index.js: origin: ["https://nexcall.vercel.app", "https://nexcall.netlify.app"]
```

---

## Step 4 — Custom Domain (optional)

### Client (Vercel)
1. Vercel dashboard → your project → **Settings → Domains**.
2. Add your domain (e.g. `nexcall.io`) and follow the DNS instructions.

### Server (Railway)
1. Railway dashboard → your service → **Settings → Networking → Custom Domain**.
2. Add (e.g. `api.nexcall.io`) and follow the DNS instructions.
3. Update `ALLOWED_ORIGIN` on the server and `VITE_SERVER_URL` on the client to use the new domains.
4. Redeploy both.

---

## Environment Variables Summary

### Server (`server/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `8000` | Port to listen on. Most hosts set this automatically — do not override. |
| `ALLOWED_ORIGIN` | **Yes in prod** | `*` | Exact client URL for CORS. `*` is acceptable locally only. |

### Client (`client/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_SERVER_URL` | **Yes in prod** | `http://localhost:8000` | Full URL of the deployed signaling server. Must not have a trailing slash. |

> **Important:** Any variable starting with `VITE_` is embedded into the client bundle at build time by Vite. It is public — do not put secrets here.

---

## Verifying Your Deployment

### 1. Server health check
```
GET https://your-server.railway.app/health
```
Expected:
```json
{ "status": "ok", "rooms": 0, "uptime": 123.4 }
```

### 2. Client loads
Open `https://nexcall.vercel.app` — you should see the NexCall lobby (light-theme, two-column layout).

### 3. Socket connection
Open browser DevTools → Network → WS. You should see a WebSocket connection to your server after the page loads.

### 4. End-to-end test
- Open the lobby in two browser tabs (or two devices on different networks).
- Enter any email and the same room code in both.
- Both should connect and stream video.

---

## Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| "This room is full" on first join | Server not resetting state between deploys; or a stale socket | Restart the server; refresh both tabs |
| Video works locally but not in production | Mixed content (HTTP server, HTTPS client) | Your server **must** use HTTPS in production. All major hosts (Railway, Render, Fly) provide TLS automatically. |
| "Cannot connect to server" in console | Wrong `VITE_SERVER_URL` or CORS blocked | Check env var; check `ALLOWED_ORIGIN` on server matches client URL exactly |
| Black video tiles | Camera permission denied | User must allow camera/mic access in browser; WebRTC requires HTTPS or `localhost` |
| Signaling works but video doesn't flow | Peer behind symmetric NAT | Add a TURN server (see below) |
| Server on Render spins down | Free tier | Upgrade to paid, or use UptimeRobot to ping `/health` every 5 minutes |

---

## Adding TURN Servers (for strict NAT networks)

By default NexCall uses Google's public STUN servers. These work in ~85% of cases. For users on corporate or symmetric NAT networks you need a TURN server.

**Using Twilio Network Traversal Service (easiest):**

1. Create a free [Twilio](https://twilio.com) account.
2. Get your Account SID and Auth Token.
3. In `client/src/service/peer.js`, replace the `ICE_SERVERS` constant:

```js
// Fetch ephemeral credentials from your own backend endpoint
// (never put Twilio secrets in client-side code)
const res = await fetch("/api/ice-servers");
const { iceServers } = await res.json();
```

4. Create a `/api/ice-servers` route on your server that returns Twilio NTS credentials dynamically.

**Free self-hosted option:** Deploy [coturn](https://github.com/coturn/coturn) on a VPS and add it to the `ICE_SERVERS` array in `peer.js`.

---

## Security Checklist Before Going Live

- [ ] `ALLOWED_ORIGIN` is set to your exact client domain (not `*`)
- [ ] Server is behind HTTPS (required for WebRTC)
- [ ] No secrets in `client/.env` (Vite embeds everything into the bundle)
- [ ] `.env` files are in `.gitignore` (never commit them)
- [ ] Rate limiting — consider adding `express-rate-limit` or Socket.IO middleware to prevent room spam

---

## Quick Reference — Commands

```bash
# ── Local development ──────────────────────────────────
cd server  &&  npm install  &&  npm run dev   # :8000
cd client  &&  npm install  &&  npm run dev   # :3000

# ── Production build (client) ──────────────────────────
cd client
cp .env.example .env
# Edit .env: VITE_SERVER_URL=https://your-server.railway.app
npm run build     # outputs to client/dist/
npm run preview   # preview the production build locally

# ── Deploy server to Fly.io ────────────────────────────
cd server
fly launch
fly secrets set ALLOWED_ORIGIN=https://nexcall.vercel.app
fly deploy
```
