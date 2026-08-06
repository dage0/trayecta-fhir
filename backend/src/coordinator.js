import { runScreeningStep } from './agents/screening-agent.js';
import { runTriageStep } from './agents/triage-agent.js';
import { runContinuityStep } from './agents/continuity-agent.js';
import { searchResources, updateResource, createResource, getResource } from './fhir/store.js';
import { buildPatientLE, buildPractitionerRoleLE } from './fhir/tei-extensions.js';
import { buildRecetaPrescripcionCl } from './fhir/snre-extensions.js';
import { condicionScreeningCodificada, ICD10_HALLAZGOS } from './fhir/tei-terminologia.js';
import { validateTEIPatient, validateTEICondition, validateSNREPrescripcion } from './fhir/profiles.js';
import { log } from './logger.js';

// Orquesta los tres módulos (Prevención, Descompresión, Continuidad) sobre el
// mismo store FHIR-lite compartido — el "loop de las tres líneas".
// Ver longevidad/prompt_maestro_fhir_zero_shot.md,
// longevidad/propuesta_loop_tres_lineas.md y longevidad/propuesta_tei_referencia.md.

// Heurística simple de palabras clave para mapear el motivo de screening a
// hallazgos ICD-10 (síntomas/signos/antecedentes) — NUNCA a un código de
// enfermedad confirmada. Corregido tras probar la skill healthcare:icd10-cm
// de verdad: codificar la enfermedad sospechada (ej. "diabetes") en vez del
// hallazgo reportado (ej. "pérdida de peso") es el error que esa skill
// prohíbe explícitamente para casos sin diagnóstico establecido. NO es
// criterio clínico — el perfil de Profesional de Salud del equipo debe
// validar/corregir esta asignación en un uso real. Ver Riesgos en
// propuesta_tei_referencia.md.
function inferirHallazgosICD10(textoMotivo) {
  const t = (textoMotivo || '').toLowerCase();
  const hallazgos = [];
  if (/p[ée]rdida de peso|bajar.*kilo|adelgaz/.test(t)) hallazgos.push('perdidaPesoAnormal');
  if (/sed excesiva|polidipsia|mucha sed/.test(t)) hallazgos.push('polidipsia');
  if (/antecedente familiar.*diabetes|padre.*diabetes|madre.*diabetes|familia.*diabetes/.test(t)) {
    hallazgos.push('antecedenteFamiliarDiabetes');
  }
  return hallazgos;
}

export async function handleScreeningTurn({ mensaje, historialPrevio, datosPersona, sessionId }) {
  const resultado = await runScreeningStep({ mensaje, historialPrevio, sessionId });

  // CONEXIÓN 1: si el screening deriva, la persona entra al store FHIR-lite
  // con conformidad real a PatientLE/ConditionDiagnosticoLE/PractitionerRoleLE
  // de TEI (extensiones obligatorias + terminología codificada), no solo la
  // forma mínima anterior — ver propuesta_tei_referencia.md.
  let pacienteCreado = null;
  if (resultado.suficiente_informacion && resultado.requiere_derivacion && !resultado.requiere_escalamiento_humano) {
    const patientData = buildPatientLE({
      nombre: datosPersona?.nombre || 'Persona derivada por screening (nombre pendiente de registrar)',
      gender: datosPersona?.gender || 'unknown',
      birthDate: datosPersona?.birthDate || '1900-01-01', // placeholder explícito — ver Riesgos en propuesta_loop_tres_lineas.md
      identidadGeneroKey: 'noRevelado', // no se recolecta en el screening — placeholder honesto, no inferido
      perteneceAPueblosOriginarios: false, // no se recolecta — placeholder, no asumir
    });
    const patient = createResource('Patient', patientData);
    const teiPatientCheck = validateTEIPatient(patient);

    const hallazgoKeys = inferirHallazgosICD10(resultado.motivo_derivacion);
    const condicion = createResource('Condition', {
      subject: { reference: `Patient/${patient.id}` },
      code: condicionScreeningCodificada(hallazgoKeys, resultado.motivo_derivacion || 'Derivación por screening preventivo'),
      category: hallazgoKeys.length ? { text: 'hallazgo-screening' } : undefined,
      clinicalStatus: { text: 'active' },
    });
    const teiConditionCheck = validateTEICondition(condicion);

    const practitionerRole = createResource('PractitionerRole', buildPractitionerRoleLE({
      nombreProfesional: 'Profesional de salud (placeholder — asignación real pendiente de agenda)',
      especialidad: 'Medicina general',
    }));

    const now = new Date().toISOString();
    const encounter = createResource('Encounter', {
      status: 'planned',
      class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatorio' },
      subject: { reference: `Patient/${patient.id}` },
      participant: [{ individual: { reference: `PractitionerRole/${practitionerRole.id}` } }],
      period: { start: now },
      diagnosis: [{ condition: { reference: `Condition/${condicion.id}` } }],
      reasonCode: [{ text: resultado.motivo_derivacion || 'Derivación por screening preventivo' }],
    });

    const hallazgosCodificados = hallazgoKeys.map(k => ICD10_HALLAZGOS[k]);
    pacienteCreado = {
      patient, condicion, encounter, practitionerRole,
      teiConformance: {
        patient: teiPatientCheck,
        condition: teiConditionCheck,
        hallazgosICD10: hallazgosCodificados,
      },
    };
    log(sessionId, { type: 'result', agent: 'COORDINADOR', status: 'ok',
      message: `✓ Screening derivó a evaluación — Patient/${patient.id} entra a lista de espera (Módulo Descompresión)`,
      data: {
        patientId: patient.id, motivo: resultado.motivo_derivacion,
        hallazgosICD10: hallazgosCodificados,
        teiPatientConforme: teiPatientCheck.valid, teiPatientErrores: teiPatientCheck.errors,
        teiConditionConforme: teiConditionCheck.valid, teiConditionErrores: teiConditionCheck.errors,
      } });
  }

  return { ...resultado, pacienteCreado };
}

export async function handleTriageTurn({ patientId, mensaje, historialPrevio, sessionId }) {
  const [condicion] = searchResources('Condition', r => r.subject?.reference === `Patient/${patientId}`);
  if (!condicion) {
    const err = new Error(`No hay Condition registrada para Patient/${patientId}`);
    err.code = 'not_found';
    throw err;
  }

  const resultado = await runTriageStep({
    patientId,
    condicionBase: condicion.code?.text || '(sin descripción)',
    mensaje,
    historialPrevio,
    sessionId,
  });

  // Se escribe en el store cuando el agente tiene suficiente información O
  // cuando escala (el escalamiento es en sí mismo un resultado de máxima
  // prioridad, no un turno "incompleto" — nunca debe quedar sin reflejarse).
  // Un turno que solo pide más información, sin escalar, no muta el recurso.
  let condicionActualizada = condicion;
  if (resultado.suficiente_informacion || resultado.requiere_escalamiento_humano) {
    const nivel = resultado.requiere_escalamiento_humano ? 'rojo' : resultado.nivel;
    const urgenciaEstimada = resultado.requiere_escalamiento_humano
      ? (resultado.urgencia_estimada ?? 100)
      : resultado.urgencia_estimada;

    condicionActualizada = updateResource('Condition', condicion.id, {
      // Campo no-estándar del prototipo — documentado en profiles.js como
      // extensión FHIR-lite, no parte del recurso Condition oficial de FHIR R4.
      _triage: {
        urgenciaEstimada,
        nivel,
        escalamiento: resultado.requiere_escalamiento_humano,
        actualizadoEn: new Date().toISOString(),
      },
    });
    log(sessionId, { type: 'step', agent: 'COORDINADOR', status: 'ok',
      message: `Condition/${condicion.id} actualizada — urgencia ${urgenciaEstimada} (${nivel})${resultado.requiere_escalamiento_humano ? ' — ESCALADO' : ''}` });
  }

  return { ...resultado, condicion: condicionActualizada };
}

export async function handleContinuityTurn({ patientId, mensaje, sessionId }) {
  return runContinuityStep({ patientId, mensaje, sessionId });
}

// Bolsa de cupos — dado un cupo liberado, reasigna al paciente en espera con
// mayor urgencia registrada (los que aún no fueron triageados quedan al final,
// urgencia 0, para no adelantarlos artificialmente sobre pacientes evaluados).
export function reasignarCupo({ sessionId }) {
  const planificados = searchResources('Encounter', e => e.status === 'planned');
  if (planificados.length === 0) {
    return { reasignado: false, motivo: 'No hay pacientes en lista de espera (Encounter status=planned)' };
  }

  const conUrgencia = planificados.map(enc => {
    const [condicion] = searchResources('Condition', c => c.subject?.reference === enc.subject?.reference);
    return { encounter: enc, condicion, urgencia: condicion?._triage?.urgenciaEstimada ?? 0 };
  });

  conUrgencia.sort((a, b) => b.urgencia - a.urgencia);
  const elegido = conUrgencia[0];

  const encounterActualizado = updateResource('Encounter', elegido.encounter.id, { status: 'booked' });

  log(sessionId, { type: 'result', agent: 'COORDINADOR', status: 'ok',
    message: `✓ Cupo reasignado a ${elegido.encounter.subject?.reference} (urgencia ${elegido.urgencia})`,
    data: { encounterId: elegido.encounter.id, urgencia: elegido.urgencia } });

  return { reasignado: true, encounter: encounterActualizado, urgencia: elegido.urgencia, candidatosEvaluados: conUrgencia.length };
}

// CONEXIÓN 2 — evento "Terminar" de TEI: cuando un Encounter reservado
// (status='booked') se marca como atendido, se cierra (status='finished') y se
// genera automáticamente el gancho que el Módulo B (Continuidad) necesita para
// operar sobre ese paciente desde el primer contacto post-alta.
//
// Simplificación de demo: en un flujo real, un profesional de salud registraría
// la indicación real (MedicationRequest) al momento del alta — este prototipo
// automatiza ese paso para poder demostrar el loop completo en una sola sesión.
// Ver longevidad/propuesta_loop_tres_lineas.md, sección "Riesgos".
export function cerrarEncounter({ patientId, encounterId, sessionId }) {
  const encounter = getResource('Encounter', encounterId);
  if (!encounter || encounter.subject?.reference !== `Patient/${patientId}`) {
    const err = new Error(`No se encontró Encounter/${encounterId} para Patient/${patientId}`);
    err.code = 'not_found';
    throw err;
  }

  const encounterActualizado = updateResource('Encounter', encounterId, { status: 'finished' });

  // Conformidad real con RecetaPrescripcionCl (SNRE, Minsal) — no solo la
  // forma mínima anterior. Reusa el PractitionerRole del Encounter (mismo
  // prescriptor que ya participó en la etapa de derivación) como `requester`,
  // exigido con cardinalidad 1..1 por el perfil. Ver
  // longevidad/explicacion_fhir_tei_capas.md, sección "Quinta capa encontrada: SNRE".
  const prescriptorRef = encounter.participant?.[0]?.individual?.reference;
  const prescriptorRoleId = prescriptorRef?.startsWith('PractitionerRole/')
    ? prescriptorRef.slice('PractitionerRole/'.length)
    : undefined;

  const medicationRequestGenerado = createResource('MedicationRequest', buildRecetaPrescripcionCl({
    patientId,
    medicamentoTexto: 'Plan de seguimiento post-atención (placeholder generado automáticamente al cierre del Encounter)',
    dosageText: 'Pendiente de que un profesional de salud complete la indicación real. Este registro habilita el seguimiento del Módulo Continuidad.',
    prescriptorRoleId,
  }));
  const snreCheck = validateSNREPrescripcion(medicationRequestGenerado);

  log(sessionId, { type: 'result', agent: 'COORDINADOR', status: 'ok',
    message: `✓ Encounter/${encounterId} cerrado (atendido) — MedicationRequest/${medicationRequestGenerado.id} generado para habilitar Continuidad`,
    data: {
      patientId, encounterId, medicationRequestId: medicationRequestGenerado.id,
      snreConforme: snreCheck.valid, snreErrores: snreCheck.errors,
    } });

  return { encounter: encounterActualizado, medicationRequestGenerado, snreConformance: snreCheck };
}
