const { Server } = require("socket.io");

const PORT = process.env.PORT || 8000;

const io = new Server(PORT, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// Tracking maps
const emailToSocketIdMap = new Map();
const socketidToEmailMap = new Map();
const roomMembers = new Map(); // roomId -> Map<socketId, email>

io.on("connection", (socket) => {
  console.log(`[connect]  ${socket.id}`);

  socket.on("room:join", ({ email, room }) => {
    // Enforce max 5 participants per room
    const members = roomMembers.get(room) || new Map();
    if (members.size >= 5) {
      socket.emit("room:full", { room });
      return;
    }

    // Register user
    emailToSocketIdMap.set(email, socket.id);
    socketidToEmailMap.set(socket.id, email);
    if (!roomMembers.has(room)) roomMembers.set(room, new Map());
    const roomMap = roomMembers.get(room);

    // Send the new joiner the list of everyone already in the room
    const existingPeers = [];
    roomMap.forEach((memberEmail, memberId) => {
      existingPeers.push({ id: memberId, email: memberEmail });
    });
    socket.emit("room:peers", { peers: existingPeers });

    // Notify everyone already in the room about the newcomer
    socket.to(room).emit("user:joined", { email, id: socket.id });

    // Add to tracking and join the socket.io room
    roomMap.set(socket.id, email);
    socket.join(room);

    // Confirm back to the joiner
    io.to(socket.id).emit("room:join", { email, room });
    console.log(`[room:join] ${email} → "${room}" (${roomMap.size}/5)`);
  });

  // ── Targeted signaling ── all carry a `to` field (specific socket id)
  socket.on("user:call", ({ to, offer }) => {
    io.to(to).emit("incomming:call", { from: socket.id, offer });
  });

  socket.on("call:accepted", ({ to, ans }) => {
    io.to(to).emit("call:accepted", { from: socket.id, ans });
  });

  socket.on("peer:nego:needed", ({ to, offer }) => {
    io.to(to).emit("peer:nego:needed", { from: socket.id, offer });
  });

  socket.on("peer:nego:done", ({ to, ans }) => {
    io.to(to).emit("peer:nego:final", { from: socket.id, ans });
  });

  // ── Disconnect cleanup ──
  socket.on("disconnect", () => {
    const email = socketidToEmailMap.get(socket.id);
    if (email) {
      emailToSocketIdMap.delete(email);
      socketidToEmailMap.delete(socket.id);
    }
    roomMembers.forEach((members, room) => {
      if (members.has(socket.id)) {
        members.delete(socket.id);
        io.to(room).emit("user:left", { id: socket.id, email });
        if (members.size === 0) roomMembers.delete(room);
      }
    });
    console.log(`[disconnect] ${socket.id} (${email || "unknown"})`);
  });
});

console.log(`NexCall signaling server running on :${PORT}`);
