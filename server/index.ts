import express from "express";
import { WebSocketServer } from "ws";
import http from "http";
import path from "path";
import routes from "./routes.js";
import { setWsServer, reconcileQueueOnStartup } from "./runner.js";

export type WsServer = WebSocketServer;

const PORT = 3001;
const app = express();

app.use(express.json());
app.use("/api", routes);

// Serve built client in production
const clientDist = path.join(__dirname, "../../dist/client");
if (process.env.NODE_ENV === "production") {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

setWsServer(wss);

wss.on("connection", (ws) => {
  console.log("[ws] Client connected");
  ws.on("close", () => console.log("[ws] Client disconnected"));
});

reconcileQueueOnStartup();

server.listen(PORT, () => {
  console.log(`[server] Jira Automation running on http://localhost:${PORT}`);
});
