import { WebSocketServer } from 'ws';

// Reuso directo del patrón de escudo-financiero/backend/src/logger.js —
// mismo formato de evento, mismo mecanismo de broadcast por WebSocket.

let wss = null;
const sessions = new Map(); // sessionId → [logs]

export function attachWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws/logs' });
  wss.on('connection', (ws) => {
    ws.on('error', () => {});
  });
}

function broadcast(event) {
  if (!wss) return;
  const msg = JSON.stringify(event);
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(msg);
  });
}

// agent: 'TRIAGE' | 'CONTINUIDAD' | 'FHIR' | 'COORDINADOR' | 'SISTEMA'
export function log(sessionId, { type, agent, status, message, data, duration }) {
  const entry = {
    sessionId,
    type,          // 'start' | 'step' | 'request' | 'response' | 'result' | 'error' | 'done'
    agent,
    status,        // 'running' | 'ok' | 'warn' | 'error'
    message,
    data: data ?? null,
    duration: duration ?? null,
    ts: Date.now()
  };

  if (!sessions.has(sessionId)) sessions.set(sessionId, []);
  sessions.get(sessionId).push(entry);

  const cutoff = Date.now() - 5 * 60 * 1000;
  for (const [id, logs] of sessions.entries()) {
    if (logs[logs.length - 1]?.ts < cutoff) sessions.delete(id);
  }

  broadcast(entry);
}

export function getSessionLogs(sessionId) {
  return sessions.get(sessionId) ?? [];
}
