import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { attachWebSocket, log } from './logger.js';
import { requireAuth, generateToken, API_KEY } from './auth.js';
import { getStats } from './cost-tracker.js';
import { getResource, searchResources, createResource } from './fhir/store.js';
import { seedFhirStore } from './fhir/seed.js';
import { handleScreeningTurn, handleTriageTurn, handleContinuityTurn, reasignarCupo, cerrarEncounter } from './coordinator.js';

const app = express();
const server = http.createServer(app);

attachWebSocket(server); // ws://localhost:PORT/ws/logs

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '50kb' }));

// ─── Frontend estático — SPA mínima (vista paciente + backstage FHIR) ────────
// En local: fhir-lab/frontend (sibling de backend/). En Docker: /frontend
// (ver Dockerfile) — misma ruta relativa desde __dirname en ambos casos.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, '../../frontend')));

// ─── Health ───────────────────────────────────────────────────────────────────
app.get('/health', (_, res) => res.json({ status: 'ok', version: '0.1.0' }));

// ─── Auth ─────────────────────────────────────────────────────────────────────
app.post('/auth/token', (req, res) => {
  const { apiKey } = req.body;
  if (!API_KEY || apiKey !== API_KEY) return res.status(401).json({ error: 'API key inválida' });
  try {
    res.json({ token: generateToken() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Cost stats ───────────────────────────────────────────────────────────────
app.get('/api/cost-stats', (_, res) => res.json(getStats()));

// ─── Seed ─────────────────────────────────────────────────────────────────────
app.post('/api/seed', requireAuth, (_, res) => {
  const result = seedFhirStore();
  res.json({ ok: true, ...result });
});

// ─── FHIR-lite REST ─────────────────────────────────────────────────────────
// Subset mínimo: GET por id, GET search por tipo, POST create. No es un
// servidor FHIR conforme — ver longevidad/fhir-lab/backend/src/fhir/profiles.js.
//
// Errores en formato OperationOutcome (no {error: "..."} plano) y
// Content-Type: application/fhir+json — corregido tras probar la skill
// healthcare:fhir-developer, que documenta ambos como requisito de
// conformidad FHIR que este archivo no cumplía antes.
function operationOutcome(severity, code, diagnostics) {
  return { resourceType: 'OperationOutcome', issue: [{ severity, code, diagnostics }] };
}

// GET /fhir/metadata — CapabilityStatement. Debe registrarse ANTES de la ruta
// genérica /fhir/:resourceType/:id, si no Express interpreta "metadata" como
// un resourceType y esta ruta nunca se alcanza.
//
// Agregado tras probar la skill healthcare:fhir (conector oficial de
// Anthropic) contra este mismo servidor: se conectó y pudo leer recursos
// reales sin problema (get_patient funcionó perfecto), pero capability()
// devolvió {} vacío porque este endpoint no existía — un servidor FHIR
// conforme siempre debe exponerlo. No es un CapabilityStatement completo
// (no declara cada interacción por recurso); documenta lo mínimo real.
app.get('/fhir/metadata', (_, res) => {
  res.type('application/fhir+json').json({
    resourceType: 'CapabilityStatement',
    status: 'active',
    date: new Date().toISOString(),
    kind: 'instance',
    software: { name: 'longevidad-fhir-lab', version: '0.1.0' },
    fhirVersion: '4.0.1',
    format: ['application/fhir+json'],
    rest: [{
      mode: 'server',
      resource: ['Patient', 'Encounter', 'Condition', 'Observation', 'MedicationRequest', 'PractitionerRole']
        .map(type => ({ type, interaction: [{ code: 'read' }, { code: 'search-type' }, { code: 'create' }] })),
    }],
  });
});

app.get('/fhir/:resourceType/:id', (req, res) => {
  const resource = getResource(req.params.resourceType, req.params.id);
  if (!resource) {
    return res.status(404).type('application/fhir+json')
      .json(operationOutcome('error', 'not-found', `${req.params.resourceType}/${req.params.id} not found`));
  }
  res.type('application/fhir+json').json(resource);
});

// Filtro de búsqueda soportado: ?subject=Patient/xxx (o solo el id: ?subject=xxx).
// Único parámetro implementado hoy — cualquier otro (?code=, ?date=, etc.) se
// ignora, mismo comportamiento que antes. Cierra parcialmente el gap de
// checklist_fhir_pendiente.md sobre búsqueda FHIR real.
app.get('/fhir/:resourceType', (req, res) => {
  const subjectParam = req.query.subject;
  const subjectRef = subjectParam
    ? (subjectParam.includes('/') ? subjectParam : `Patient/${subjectParam}`)
    : null;
  const predicate = subjectRef ? (r) => r.subject?.reference === subjectRef : undefined;

  res.type('application/fhir+json').json({
    resourceType: 'Bundle', type: 'searchset',
    entry: searchResources(req.params.resourceType, predicate).map(r => ({ resource: r })),
  });
});

app.post('/fhir/:resourceType', requireAuth, (req, res) => {
  try {
    const resource = createResource(req.params.resourceType, req.body);
    res.status(201).location(`/fhir/${req.params.resourceType}/${resource.id}`)
      .type('application/fhir+json').json(resource);
  } catch (err) {
    res.status(422).type('application/fhir+json')
      .json(operationOutcome('error', 'required', err.message));
  }
});

// ─── Módulo C · Prevención — screening ─────────────────────────────────────────
app.post('/api/screening', requireAuth, async (req, res) => {
  const { mensaje, historialPrevio = [], datosPersona } = req.body;
  if (!mensaje) return res.status(400).json({ error: 'mensaje es requerido' });

  const sessionId = `screening-${Date.now()}`;
  try {
    const resultado = await handleScreeningTurn({ mensaje, historialPrevio, datosPersona, sessionId });
    res.json({ ...resultado, sessionId });
  } catch (err) {
    log(sessionId, { type: 'result', agent: 'SISTEMA', status: 'error', message: err.message });
    res.status(500).json({ error: err.message });
  }
});

// ─── Módulo A · Descompresión — triage ────────────────────────────────────────
app.post('/api/triage/:patientId', requireAuth, async (req, res) => {
  const { mensaje, historialPrevio = [] } = req.body;
  if (!mensaje) return res.status(400).json({ error: 'mensaje es requerido' });

  const sessionId = `triage-${req.params.patientId}-${Date.now()}`;
  try {
    const resultado = await handleTriageTurn({
      patientId: req.params.patientId, mensaje, historialPrevio, sessionId
    });
    res.json({ ...resultado, sessionId });
  } catch (err) {
    log(sessionId, { type: 'result', agent: 'SISTEMA', status: 'error', message: err.message });
    const status = err.code === 'not_found' ? 404 : 500;
    res.status(status).json({ error: err.message });
  }
});

// ─── Módulo B · Continuidad — seguimiento post-alta ───────────────────────────
app.post('/api/continuidad/:patientId', requireAuth, async (req, res) => {
  const { mensaje } = req.body;
  if (!mensaje) return res.status(400).json({ error: 'mensaje es requerido' });

  const sessionId = `continuidad-${req.params.patientId}-${Date.now()}`;
  try {
    const resultado = await handleContinuityTurn({ patientId: req.params.patientId, mensaje, sessionId });
    res.json({ ...resultado, sessionId });
  } catch (err) {
    log(sessionId, { type: 'result', agent: 'SISTEMA', status: 'error', message: err.message });
    res.status(500).json({ error: err.message });
  }
});

// ─── Bolsa de cupos ────────────────────────────────────────────────────────────
app.post('/api/cupos/reasignar', requireAuth, (req, res) => {
  const sessionId = `cupos-${Date.now()}`;
  const resultado = reasignarCupo({ sessionId });
  res.json(resultado);
});

// ─── Conexión 2 — cerrar Encounter (evento "Terminar" de TEI) ─────────────────
app.post('/api/encounter/:encounterId/cerrar', requireAuth, (req, res) => {
  const { patientId } = req.body;
  if (!patientId) return res.status(400).json({ error: 'patientId es requerido' });

  const sessionId = `cerrar-${req.params.encounterId}-${Date.now()}`;
  try {
    const resultado = cerrarEncounter({ patientId, encounterId: req.params.encounterId, sessionId });
    res.json({ ...resultado, sessionId });
  } catch (err) {
    log(sessionId, { type: 'result', agent: 'SISTEMA', status: 'error', message: err.message });
    const status = err.code === 'not_found' ? 404 : 500;
    res.status(status).json({ error: err.message });
  }
});

// ─── Arranque ───────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3010;

const seedResult = seedFhirStore();
console.log(`Seed FHIR-lite cargado — ${seedResult.patients} pacientes sintéticos.`);

server.listen(PORT, () => {
  console.log(`Longevidad FHIR-lab backend corriendo en http://localhost:${PORT}`);
  console.log(`WebSocket de logs en ws://localhost:${PORT}/ws/logs`);
});
