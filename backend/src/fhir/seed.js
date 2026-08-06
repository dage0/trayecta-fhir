import { createResource, resetStore } from './store.js';
import { buildObservationDiscapacidadLE, buildObservationIndiceComorbilidadLE } from './tei-extensions.js';

// Datos 100% sintéticos — nombres, RUTs y fechas inventados para la demo.
// No son datos reales de pacientes. Cumple la regla del Lab: "solo datos
// anonimizados/agregados... o prospección sintética; prohibida la re-identificación".
// Ver longevidad/hackathon_overview.md, sección "Datos y cumplimiento".

const PACIENTES_SINTETICOS = [
  { id: 'pac-001', name: 'María Elena Soto Pérez', gender: 'female', birthDate: '1952-03-14' },
  { id: 'pac-002', name: 'Juan Carlos Fuentes Ríos', gender: 'male',   birthDate: '1958-11-02' },
  { id: 'pac-003', name: 'Rosa Alicia Contreras Vidal', gender: 'female', birthDate: '1945-07-29' },
  { id: 'pac-004', name: 'Pedro Antonio Muñoz Silva', gender: 'male',   birthDate: '1961-05-18' },
  { id: 'pac-005', name: 'Carmen Gloria Herrera Ojeda', gender: 'female', birthDate: '1949-09-08' },
];

export function seedFhirStore({ reset = true } = {}) {
  if (reset) resetStore();

  const patients = PACIENTES_SINTETICOS.map(p =>
    createResource('Patient', {
      id: p.id,
      name: [{ text: p.name }],
      gender: p.gender,
      birthDate: p.birthDate,
    })
  );

  // ── Módulo Descompresión: lista de espera ──────────────────────────────
  // pac-001, pac-002, pac-005 esperan evaluación — status 'planned' en Encounter,
  // Condition inicial con clinicalStatus 'active' y sin score de riesgo aún
  // (lo asigna el agente de triage al primer contacto).
  createResource('Encounter', {
    id: 'enc-001', status: 'planned', class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatorio' },
    subject: { reference: 'Patient/pac-001' },
    reasonCode: [{ text: 'Espera evaluación cardiológica' }],
  });
  createResource('Condition', {
    id: 'cond-001', subject: { reference: 'Patient/pac-001' },
    code: { text: 'Sospecha de descompensación cardíaca' },
    clinicalStatus: { text: 'active' },
    severity: { text: 'moderate' },
  });

  createResource('Encounter', {
    id: 'enc-002', status: 'planned', class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatorio' },
    subject: { reference: 'Patient/pac-002' },
    reasonCode: [{ text: 'Espera evaluación traumatológica — rodilla' }],
  });
  createResource('Condition', {
    id: 'cond-002', subject: { reference: 'Patient/pac-002' },
    code: { text: 'Dolor articular crónico, estable' },
    clinicalStatus: { text: 'active' },
    severity: { text: 'mild' },
  });

  createResource('Encounter', {
    id: 'enc-005', status: 'planned', class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatorio' },
    subject: { reference: 'Patient/pac-005' },
    reasonCode: [{ text: 'Espera evaluación oftalmológica — cataratas' }],
  });
  createResource('Condition', {
    id: 'cond-005', subject: { reference: 'Patient/pac-005' },
    code: { text: 'Disminución de agudeza visual progresiva' },
    clinicalStatus: { text: 'active' },
    severity: { text: 'moderate' },
  });

  // Ejemplo de conformidad con los perfiles TEI Observation para deterioro
  // funcional (ObservationDiscapacidadLE / ObservationIndiceComorbilidadLE),
  // cerrados en checklist_fhir_pendiente.md, Prioridad 3. pac-005 es la
  // paciente sintética de mayor edad (1945) — dato ilustrativo, no producto
  // de ningún cálculo real de riesgo.
  createResource('Observation', {
    id: 'obs-005-discapacidad',
    ...buildObservationDiscapacidadLE({ patientId: 'pac-005', encounterId: 'enc-005', tieneDiscapacidad: false }),
  });
  createResource('Observation', {
    id: 'obs-005-comorbilidad',
    ...buildObservationIndiceComorbilidadLE({
      patientId: 'pac-005', encounterId: 'enc-005',
      riesgoTexto: 'Riesgo bajo — sin comorbilidades activas registradas',
    }),
  });

  // ── Módulo Continuidad: seguimiento post-alta ───────────────────────────
  // pac-003, pac-004 fueron dados de alta con una indicación de medicamentos —
  // el agente de continuidad debe anclar cada respuesta a este MedicationRequest.
  createResource('Encounter', {
    id: 'enc-003', status: 'finished', class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'IMP', display: 'hospitalización' },
    subject: { reference: 'Patient/pac-003' },
    reasonCode: [{ text: 'Alta post cirugía de cadera' }],
  });
  // Antes pac-003 no tenía Condition — followups.schedule() no podía resolver
  // conditionCode y el seguimiento nunca arrancaba para el paciente con más
  // datos de adherencia sembrados. Gap encontrado corriendo el stack completo.
  createResource('Condition', {
    id: 'cond-003', subject: { reference: 'Patient/pac-003' },
    code: { text: 'Post cirugía de cadera' },
    clinicalStatus: { text: 'active' },
    severity: { text: 'moderate' },
  });
  createResource('MedicationRequest', {
    id: 'medreq-003', status: 'active',
    subject: { reference: 'Patient/pac-003' },
    medicationCodeableConcept: { text: 'Paracetamol 500mg cada 8 horas por 10 días' },
    dosageInstruction: [{ text: 'Tomar con alimentos. Suspender si hay dolor abdominal.' }],
    dispenseRequest: { numberOfRepeatsAllowed: 6 },
  });
  // pac-003: adherencia alta — 6/6 retiros reales (MedicationDispense, cierra
  // el gap de adherencia de checklist_fhir_pendiente.md).
  for (let i = 1; i <= 6; i++) {
    createResource('MedicationDispense', {
      id: `mdisp-003-${i}`,
      status: 'completed',
      subject: { reference: 'Patient/pac-003' },
      authorizingPrescription: [{ reference: 'MedicationRequest/medreq-003' }],
      whenHandedOver: `2026-0${Math.min(i, 7)}-01`,
    });
  }
  // pac-003: atención de urgencia no programada tras el alta (señal objetiva
  // O del SFD) — cierra el gap de checklist_fhir_pendiente.md sobre
  // Encounter.programado/asistio.
  createResource('Encounter', {
    id: 'enc-003-urg', status: 'finished',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'EMER', display: 'urgencia' },
    subject: { reference: 'Patient/pac-003' },
    reasonCode: [{ text: 'Consulta de urgencia por dolor post-quirúrgico' }],
    programado: false,
    asistio: true,
  });

  createResource('Encounter', {
    id: 'enc-004', status: 'finished', class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'IMP', display: 'hospitalización' },
    subject: { reference: 'Patient/pac-004' },
    reasonCode: [{ text: 'Alta post descompensación diabética' }],
  });
  createResource('Condition', {
    id: 'cond-004', subject: { reference: 'Patient/pac-004' },
    code: { text: 'Diabetes descompensada, post alta' },
    clinicalStatus: { text: 'active' },
    severity: { text: 'severe' },
  });
  createResource('MedicationRequest', {
    id: 'medreq-004', status: 'active',
    subject: { reference: 'Patient/pac-004' },
    medicationCodeableConcept: { text: 'Metformina 850mg dos veces al día' },
    dosageInstruction: [{ text: 'Con las comidas. Control de glicemia capilar diario.' }],
    dispenseRequest: { numberOfRepeatsAllowed: 6 },
  });
  // pac-004: adherencia parcial — 3/6 retiros reales.
  for (let i = 1; i <= 3; i++) {
    createResource('MedicationDispense', {
      id: `mdisp-004-${i}`,
      status: 'completed',
      subject: { reference: 'Patient/pac-004' },
      authorizingPrescription: [{ reference: 'MedicationRequest/medreq-004' }],
      whenHandedOver: `2026-0${i}-15`,
    });
  }
  // pac-004: inasistencia a control programado (señal objetiva O del SFD).
  createResource('Encounter', {
    id: 'enc-004-control', status: 'cancelled',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatorio' },
    subject: { reference: 'Patient/pac-004' },
    reasonCode: [{ text: 'Control de glicemia programado' }],
    programado: true,
    asistio: false,
  });

  // ── Instrumento estandarizado de seguimiento longitudinal ───────────────
  // Cierra el gap de Questionnaire de checklist_fhir_pendiente.md — antes
  // vivía hardcodeado como fallback en el cliente HTTP de trayecta-back.
  // `opciones` es una extensión propia del prototipo (no FHIR estándar) para
  // el mapeo determinista texto libre → valor codificado; FHIR real usaría
  // item.answerOption con valueCoding.
  createResource('Questionnaire', {
    id: 'q-avd-barthel-mini',
    status: 'active',
    code: [{ code: 'AVD-BARTHEL-mini', display: 'AVD funcional (mini-Barthel)' }],
    item: [
      {
        linkId: 'movilidad',
        text: '¿Puedes caminar y valerte por ti mismo?',
        type: 'choice',
        scoresF: true,
        opciones: [
          { raw: ['no puedo', 'apenas', 'muy dificil'], value: 20 },
          { raw: ['con ayuda', 'cuesta', 'me cuesta', 'dificultad'], value: 55 },
          { raw: ['bien', 'sin problema', 'normal'], value: 90 },
        ],
      },
    ],
  });

  return { patients: patients.length };
}

// Permite `npm run seed`
if (import.meta.url === `file://${process.argv[1]}`) {
  const result = seedFhirStore();
  console.log(`Seed FHIR-lite completo — ${result.patients} pacientes sintéticos cargados.`);
}
