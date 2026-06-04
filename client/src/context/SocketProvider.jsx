import React, { createContext, useMemo, useContext } from "react";
import { io } from "socket.io-client";

const SocketContext = createContext(null);

export const useSocket = () => useContext(SocketContext);

export const SocketProvider = ({ children }) => {
  // In production replace with your deployed server URL via env var
  const socket = useMemo(
    () => io(import.meta.env.VITE_SERVER_URL || "http://localhost:8000"),
    []
  );
  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
};
