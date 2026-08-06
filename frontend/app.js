// SPA mínima, sin build step — vanilla JS. Vista paciente (chat) + backstage
// FHIR en vivo. Ver longevidad/propuesta_loop_tres_lineas.md.
//
// Asume backend en modo dev abierto (sin JWT_SECRET configurado) — mismo modo
// que usa demo.sh, sin cabecera Authorization. Si el backend corre con
// JWT_SECRET configurado, las llamadas POST devolverán 401 y esta SPA no
// implementa el flujo de login — ver README para ese caso.

const API = ''; // mismo origen — el backend sirve este frontend como estático

const state = {
  stage: 'prevencion', // 'prevencion' | 'descompresion' | 'continuidad'
  patientId: null,
  encounterId: null,
  medReqId: null,
  historialScreening: [],
  historialTriage: [],
  lastQuestionScreening: null,
  lastQuestionTriage: null,
};

const el = {
  chatLog: document.getElementById('chatLog'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput'),
  actionRow: document.getElementById('actionRow'),
  stageTracker: document.getElementById('stageTracker'),
  eventsLog: document.getElementById('eventsLog'),
  wsDot: document.getElementById('wsDot'),
  costCalls: document.getElementById('costCalls'),
  costUSD: document.getElementById('costUSD'),
  btnReset: document.getElementById('btnReset'),
};

// ── Chat helpers ─────────────────────────────────────────────────────────

function addMsg(kind, text, agentLabel) {
  const div = document.createElement('div');
  div.className = `msg ${kind}`;
  if (agentLabel) {
    const label = document.createElement('span');
    label.className = 'msg-agent-label';
    label.textContent = agentLabel;
    div.appendChild(label);
  }
  div.appendChild(document.createTextNode(text));
  el.chatLog.appendChild(div);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

function addSystemMsg(text) {
  addMsg('system', text);
}

function setActionRow(buttons) {
  el.actionRow.innerHTML = '';
  if (!buttons || !buttons.length) {
    el.actionRow.style.display = 'none';
    return;
  }
  el.actionRow.style.display = 'flex';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.textContent = b.label;
    btn.onclick = b.onClick;
    el.actionRow.appendChild(btn);
  }
}

function setStage(stage) {
  state.stage = stage;
  const order = ['prevencion', 'descompresion', 'continuidad'];
  const idx = order.indexOf(stage);
  el.stageTracker.querySelectorAll('.stage').forEach(s => {
    const sIdx = order.indexOf(s.dataset.stage);
    s.classList.toggle('active', sIdx === idx);
    s.classList.toggle('done', sIdx < idx);
  });
}

// ── API helpers ──────────────────────────────────────────────────────────

async function postJSON(path, body) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.issue?.[0]?.diagnostics || `HTTP ${res.status}`);
  }
  return data;
}

async function refreshCostStats() {
  try {
    const stats = await fetch(API + '/api/cost-stats').then(r => r.json());
    el.costCalls.textContent = stats.calls ?? 0;
    el.costUSD.textContent = (stats.totalCostUSD ?? 0).toFixed(6);
  } catch { /* no bloquea la demo si falla */ }
}

// ── Backstage: resource cards ────────────────────────────────────────────

function flash(cardEl) {
  cardEl.classList.remove('empty');
  cardEl.classList.add('flash');
  setTimeout(() => cardEl.classList.remove('flash'), 900);
}

function conformanceBadge(check) {
  if (!check) return '';
  const cls = check.valid ? 'valid' : 'invalid';
  const label = check.valid ? '✓ conforme' : `✗ ${check.errors?.length || 0} error(es)`;
  return `<span class="conformance-badge ${cls}">${label}</span>`;
}

function renderPatientCard(patient, teiCheck) {
  const cardEl = document.getElementById('res-Patient');
  cardEl.innerHTML = `
    <dl>
      <dt>id</dt><dd>Patient/${patient.id}</dd>
      <dt>nombre</dt><dd>${patient.name?.[0]?.text ?? '—'}</dd>
      <dt>gender</dt><dd>${patient.gender ?? '—'}</dd>
      <dt>birthDate</dt><dd>${patient.birthDate ?? '—'}</dd>
    </dl>
    ${conformanceBadge(teiCheck)}
  `;
  flash(cardEl);
}

function renderConditionCard(condicion, teiCheck) {
  const cardEl = document.getElementById('res-Condition');
  cardEl.innerHTML = `
    <dl>
      <dt>id</dt><dd>Condition/${condicion.id}</dd>
      <dt>code.text</dt><dd>${condicion.code?.text ?? '—'}</dd>
      <dt>clinicalStatus</dt><dd>${condicion.clinicalStatus?.text ?? '—'}</dd>
    </dl>
    ${conformanceBadge(teiCheck)}
  `;
  flash(cardEl);
}

function renderEncounterCard(encounter) {
  const cardEl = document.getElementById('res-Encounter');
  cardEl.innerHTML = `
    <dl>
      <dt>id</dt><dd>Encounter/${encounter.id}</dd>
      <dt>status</dt><dd>${encounter.status ?? '—'}</dd>
      <dt>class</dt><dd>${encounter.class?.code ?? '—'}</dd>
      <dt>reasonCode</dt><dd>${encounter.reasonCode?.[0]?.text ?? '—'}</dd>
    </dl>
  `;
  flash(cardEl);
}

function renderPractitionerRoleCard(role) {
  const cardEl = document.getElementById('res-PractitionerRole');
  cardEl.innerHTML = `
    <dl>
      <dt>id</dt><dd>PractitionerRole/${role.id}</dd>
      <dt>practitioner</dt><dd>${role.practitioner?.display ?? '—'}</dd>
      <dt>especialidad</dt><dd>${role.code?.[0]?.text ?? '—'}</dd>
    </dl>
  `;
  flash(cardEl);
}

function renderMedicationRequestCard(medReq, snreCheck) {
  const cardEl = document.getElementById('res-MedicationRequest');
  cardEl.innerHTML = `
    <dl>
      <dt>id</dt><dd>MedicationRequest/${medReq.id}</dd>
      <dt>intent</dt><dd>${medReq.intent ?? '—'}</dd>
      <dt>status</dt><dd>${medReq.status ?? '—'}</dd>
      <dt>requester</dt><dd>${medReq.requester?.reference ?? medReq.requester?.display ?? '—'}</dd>
      <dt>validityPeriod.end</dt><dd>${medReq.dispenseRequest?.validityPeriod?.end?.slice(0, 10) ?? '—'}</dd>
    </dl>
    ${conformanceBadge(snreCheck)}
  `;
  flash(cardEl);
}

// ── Flujo: Módulo C · Prevención ─────────────────────────────────────────

async function handleScreeningTurn(userText) {
  const body = {
    mensaje: userText,
    historialPrevio: state.historialScreening,
    datosPersona: { nombre: 'Paciente demo', gender: 'unknown', birthDate: '1965-02-10' },
  };
  const data = await postJSON('/api/screening', body);

  state.historialScreening.push({
    pregunta: state.lastQuestionScreening || 'Mensaje inicial',
    respuesta: userText,
  });

  if (data.requiere_escalamiento_humano) {
    addMsg('agent escalate', `⚠ ${data.razon_escalamiento || 'Señal de riesgo vital detectada'} — derivando a atención humana inmediata.`, 'SCREENING');
    return;
  }

  if (!data.suficiente_informacion) {
    state.lastQuestionScreening = data.pregunta_seguimiento;
    addMsg('agent', data.pregunta_seguimiento, 'SCREENING');
    return;
  }

  if (!data.requiere_derivacion) {
    addMsg('agent', 'No se detectan señales suficientes para derivar por ahora. Screening cerrado — seguirás sin entrar a la lista de espera.', 'SCREENING');
    return;
  }

  addMsg('agent', `Con lo que me cuentas, corresponde derivarte a evaluación. Señales registradas: ${(data.senales || []).join('; ')}.`, 'SCREENING');

  if (data.pacienteCreado) {
    const { patient, condicion, encounter, practitionerRole, teiConformance } = data.pacienteCreado;
    state.patientId = patient.id;
    state.encounterId = encounter.id;

    renderPatientCard(patient, teiConformance.patient);
    renderConditionCard(condicion, teiConformance.condition);
    renderEncounterCard(encounter);
    renderPractitionerRoleCard(practitionerRole);

    addSystemMsg(`✓ Conexión 1 — Patient/${patient.id} entra al store FHIR (status Encounter: planned)`);
    setStage('descompresion');
  }
}

// ── Flujo: Módulo A · Descompresión ──────────────────────────────────────

async function handleTriageTurn(userText) {
  const data = await postJSON(`/api/triage/${state.patientId}`, {
    mensaje: userText,
    historialPrevio: state.historialTriage,
  });

  state.historialTriage.push({
    pregunta: state.lastQuestionTriage || 'Mensaje inicial',
    respuesta: userText,
  });

  if (data.requiere_escalamiento_humano) {
    addMsg('agent escalate', `⚠ ${data.razon_escalamiento || 'Señal de riesgo vital detectada'} — derivando a atención humana inmediata.`, 'TRIAGE');
  } else if (!data.suficiente_informacion) {
    state.lastQuestionTriage = data.pregunta_seguimiento;
    addMsg('agent', data.pregunta_seguimiento, 'TRIAGE');
  } else {
    addMsg('agent', `Urgencia estimada: ${data.urgencia_estimada}/100 (${data.nivel}). Señales: ${(data.senales || []).join('; ')}.`, 'TRIAGE');
  }

  showCloseEncounterAction();
}

function showCloseEncounterAction() {
  setActionRow([{
    label: '✓ Marcar como atendido (cierra Encounter → Conexión 2)',
    onClick: closeEncounter,
  }]);
}

async function closeEncounter() {
  setActionRow([]);
  try {
    const data = await postJSON(`/api/encounter/${state.encounterId}/cerrar`, { patientId: state.patientId });
    renderEncounterCard(data.encounter);
    renderMedicationRequestCard(data.medicationRequestGenerado, data.snreConformance);
    state.medReqId = data.medicationRequestGenerado.id;
    addSystemMsg(`✓ Conexión 2 — Encounter/${state.encounterId} finished, MedicationRequest/${state.medReqId} generado (conformidad SNRE: ${data.snreConformance.valid ? 'válida' : 'con errores'})`);
    setStage('continuidad');
    addMsg('agent', 'Ya quedaste atendido. Desde ahora puedes preguntarme por tu seguimiento post-atención.', 'CONTINUIDAD');
  } catch (err) {
    addSystemMsg(`✗ Error al cerrar Encounter: ${err.message}`);
    showCloseEncounterAction();
  }
}

// ── Flujo: Módulo B · Continuidad ────────────────────────────────────────

async function handleContinuityTurn(userText) {
  const data = await postJSON(`/api/continuidad/${state.patientId}`, { mensaje: userText });

  const suffix = data.anclado_a ? ` (anclado a MedicationRequest/${data.anclado_a})` : '';
  const kind = data.requiere_escalamiento_humano ? 'agent escalate' : 'agent';
  addMsg(kind, `${data.respuesta}${suffix}`, 'CONTINUIDAD');
}

// ── Envío de mensajes ────────────────────────────────────────────────────

el.chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  el.chatInput.value = '';
  el.chatInput.disabled = true;
  addMsg('user', text);

  try {
    if (state.stage === 'prevencion') await handleScreeningTurn(text);
    else if (state.stage === 'descompresion') await handleTriageTurn(text);
    else await handleContinuityTurn(text);
  } catch (err) {
    addSystemMsg(`✗ Error: ${err.message}`);
  } finally {
    el.chatInput.disabled = false;
    el.chatInput.focus();
    refreshCostStats();
  }
});

el.btnReset.addEventListener('click', () => location.reload());

// ── WebSocket de eventos del coordinador ─────────────────────────────────

function connectEventStream() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws/logs`);

  ws.onopen = () => el.wsDot.classList.add('connected');
  ws.onclose = () => {
    el.wsDot.classList.remove('connected');
    setTimeout(connectEventStream, 2000);
  };
  ws.onerror = () => {};
  ws.onmessage = (ev) => {
    let e;
    try { e = JSON.parse(ev.data); } catch { return; }
    const line = document.createElement('div');
    line.className = 'event-line';
    const agent = document.createElement('span');
    agent.className = `event-agent ${e.status === 'error' ? 'error' : e.status === 'ok' ? 'ok' : ''}`;
    agent.textContent = `[${e.agent}]`;
    const msg = document.createElement('span');
    msg.className = 'event-msg';
    msg.textContent = e.message;
    line.appendChild(agent);
    line.appendChild(msg);
    el.eventsLog.appendChild(line);
    el.eventsLog.scrollTop = el.eventsLog.scrollHeight;
  };
}

// ── Arranque ─────────────────────────────────────────────────────────────

setStage('prevencion');
addSystemMsg('Cuéntame cómo te sientes o qué te preocupa — este es el screening preventivo (Línea 01).');
connectEventStream();
refreshCostStats();
