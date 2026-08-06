// Perfiles FHIR-lite (subset simplificado para el prototipo del hackathon).
//
// Esto NO es un validador FHIR R4 completo. Tampoco implementa perfiles
// oficiales chilenos porque, verificado directamente contra la guía de Minsal
// (interoperabilidad.minsal.cl/fhir/ig/eis) DOS VECES con más de dos años de
// diferencia (v0.1.0 marzo 2024, v0.2.0 julio 2026), esos perfiles clínicos
// siguen sin estar definidos ("There are no Global profiles defined") — no es
// un dato viejo que ya cambió. Existe una guía separada más madura, CL Core de
// HL7 Chile (hl7chile.cl/fhir/ig/clcore), con perfiles reales (ej.
// CorePacienteCl), pero tampoco es obligatoria oficialmente. Este es un
// chequeo mínimo de forma (resourceType + campos requeridos) sobre FHIR R4
// genérico, para que el prototipo hable el mismo vocabulario de recursos que
// un servidor FHIR real (Patient, Encounter, Condition, Observation,
// MedicationRequest) y sea directo de reemplazar por validación contra un
// servidor de referencia (ej. HAPI FHIR), contra CL Core, o contra el perfil
// oficial de Minsal cuando exista. El reglamento técnico que fijaría esa
// obligatoriedad —la actualización pendiente del Decreto N°41/2012 que
// ordena la Ley 21.668, art. tercero transitorio, plazo ~nov-2025— seguía
// sin publicarse según la última fuente verificada (abril 2026). Sí existe
// ya una guía FHIR oficial de Minsal específica para lista de espera (TEI,
// interoperabilidad.minsal.cl/fhir/ig/tei, v0.2.2, abril 2026), útil como
// referencia de nombres/flujo para el módulo de triage — ver agents/triage-agent.js.
// Ver longevidad/propuesta_fhir_claude_healthcare.md, sección "Riesgos".

export const REQUIRED_FIELDS = {
  Patient: ['resourceType', 'id', 'name', 'gender', 'birthDate'],
  // `programado`/`asistio` (opcionales, no exigidos por REQUIRED_FIELDS) son
  // una extensión propia del prototipo, no campos FHIR R4 estándar — un
  // sistema real modelaría esto con Encounter.status (planned/arrived/
  // cancelled/noshow) + Appointment. Se mantienen como booleanos simples
  // porque trayecta-back (mcp-server) los consume así para calcular el
  // componente O (señales objetivas) del SFD: atenciones no programadas y
  // inasistencias.
  Encounter: ['resourceType', 'id', 'status', 'subject', 'class'],
  // `severity` (opcional, no exigido) — CodeableConcept simplificado
  // ({text: 'mild'|'moderate'|'severe'}) consumido por el motor de score
  // externo (score-engine.service.ts, componente B). Antes ningún Condition
  // sembrado lo traía, así que B daba siempre 0 en modo http — gap real
  // encontrado corriendo el stack completo con Docker, cerrado ahora.
  Condition: ['resourceType', 'id', 'subject', 'code', 'clinicalStatus'],
  Observation: ['resourceType', 'id', 'status', 'subject', 'code'],
  MedicationRequest: ['resourceType', 'id', 'status', 'subject', 'medicationCodeableConcept'],
  PractitionerRole: ['resourceType', 'id', 'practitioner', 'code'],
  // Registrado para Prioridad 1 de checklist_fhir_pendiente.md — campos
  // mínimos para que exista un recurso FHIR-válido donde un motor de score
  // externo (etapa "Priorizar" de TEI, perfil real ServiceRequestLE) pueda
  // escribir su output. DECISIÓN: hoy el score de triage-agent.js sigue
  // viviendo en Condition._triage (ver coordinator.js) — eso NO cambia con
  // este registro; es una opción disponible, no una migración. La forma
  // final de conectar el motor de score externo (mcp-server, fuera de este
  // repo) es una decisión de Jose Daniel, no tomada aquí.
  ServiceRequest: ['resourceType', 'id', 'status', 'subject', 'priority'],
  // Cierra el gap de adherencia de TRAYECTA (ver checklist_fhir_pendiente.md):
  // retiro real de farmacia, referenciando la receta SNRE vía
  // authorizingPrescription. Campos mínimos FHIR R4 (MedicationDispense).
  MedicationDispense: ['resourceType', 'id', 'status', 'subject', 'authorizingPrescription', 'whenHandedOver'],
  // Instrumento estandarizado de seguimiento (ej. AVD-BARTHEL-mini). Antes
  // vivía hardcodeado en el cliente HTTP de trayecta-back como fallback;
  // ahora es un recurso real consultable.
  Questionnaire: ['resourceType', 'id', 'status', 'item'],
  // Respuesta de un seguimiento completado. `questionnaire` referencia el
  // instrumento (canonical), `item` las respuestas codificadas.
  QuestionnaireResponse: ['resourceType', 'id', 'status', 'subject', 'questionnaire', 'item'],
  // Último perfil TEI declarado como fuera de alcance en checklist_fhir_pendiente.md
  // (Prioridad 3) — se agrega la estructura mínima FHIR R4 (status, subject,
  // intent), sin ningún código médico nuevo que verificar. TEI define un
  // perfil real (CarePlanLE) con más campos que este subset no cubre.
  CarePlan: ['resourceType', 'id', 'status', 'subject', 'intent'],
};

export function validateResource(resource) {
  const errors = [];
  const type = resource?.resourceType;

  if (!type) {
    return { valid: false, errors: ['resourceType es requerido'] };
  }
  const required = REQUIRED_FIELDS[type];
  if (!required) {
    return { valid: false, errors: [`resourceType '${type}' no soportado en este prototipo — soportados: ${Object.keys(REQUIRED_FIELDS).join(', ')}`] };
  }
  for (const field of required) {
    if (resource[field] === undefined || resource[field] === null) {
      errors.push(`Campo requerido faltante: ${field}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

// Validación TEI — más estricta que validateResource(), verifica presencia
// de las extensiones/campos que los perfiles reales de TEI/CL Core exigen
// con cardinalidad obligatoria (1..1), confirmados en
// longevidad/fuentes-verificadas/tei-perfiles-recursos/ y
// longevidad/propuesta_tei_referencia.md. NO valida contra el StructureDefinition
// completo (ej. bindings de ValueSet exhaustivos, slicing de nombre) — es un
// paso intermedio entre el chequeo mínimo de arriba y una validación real
// contra un servidor FHIR con el paquete hl7.fhir.cl.minsal.tei cargado.
import { EXT_URLS } from './tei-extensions.js';

export function validateTEIPatient(resource) {
  const { valid: baseValid, errors: baseErrors } = validateResource(resource);
  const errors = [...baseErrors];

  const extUrls = (resource.extension || []).map(e => e.url);
  for (const [key, url] of Object.entries(EXT_URLS)) {
    if (!extUrls.includes(url)) errors.push(`Extensión TEI/CL Core requerida faltante: ${key} (${url})`);
  }
  if (!resource.identifier?.length) errors.push('PatientLE exige identifier (1..*)');
  if (!resource.telecom?.length) errors.push('PatientLE exige telecom (1..*)');

  return { valid: baseValid && errors.length === 0, errors };
}

export function validateTEICondition(resource) {
  const { valid: baseValid, errors: baseErrors } = validateResource(resource);
  const errors = [...baseErrors];

  if (!resource.code?.coding?.length && !resource.code?.text) {
    errors.push('ConditionDiagnosticoLE exige code con coding o al menos text');
  }
  if (resource.code?.coding?.length && !resource.category) {
    errors.push('ConditionDiagnosticoLE exige category (1..1) cuando hay coding');
  }

  return { valid: baseValid && errors.length === 0, errors };
}

// Validación SNRE — mismo criterio que validateTEIPatient/Condition, para
// el perfil RecetaPrescripcionCl (Sistema Nacional de Receta Electrónica,
// Minsal, v0.9.6). Verifica los campos con cardinalidad obligatoria (1..1)
// confirmados contra la página oficial del perfil — no un StructureDefinition
// completo. Ver longevidad/explicacion_fhir_tei_capas.md, sección "Quinta
// capa encontrada: SNRE".
export function validateSNREPrescripcion(resource) {
  const { valid: baseValid, errors: baseErrors } = validateResource(resource);
  const errors = [...baseErrors];

  if (resource.intent !== 'order') {
    errors.push('RecetaPrescripcionCl exige intent="order" (patrón fijo, 1..1)');
  }
  if (!resource.requester) {
    errors.push('RecetaPrescripcionCl exige requester (1..1) — el prescriptor');
  }
  if (!resource.dispenseRequest?.validityPeriod) {
    errors.push('RecetaPrescripcionCl exige dispenseRequest con validityPeriod (1..1)');
  }

  return { valid: baseValid && errors.length === 0, errors };
}

// Validación TEI para los perfiles Observation de deterioro funcional —
// mismo criterio que validateTEIPatient/Condition/SNREPrescripcion, campos
// con cardinalidad obligatoria confirmados contra
// longevidad/fuentes-verificadas/tei-perfiles-recursos/. Ver
// fhir/tei-extensions.js para los builders correspondientes.
import { LOINC_SYSTEM, LOINC_DISCAPACIDAD, LOINC_CUIDADOR } from './tei-extensions.js';

function validateObservationLEBase(resource) {
  const { valid: baseValid, errors: baseErrors } = validateResource(resource);
  const errors = [...baseErrors];

  if (resource.status !== 'final') {
    errors.push("Perfil Observation LE exige status con patrón fijo 'final'");
  }
  if (!resource.subject?.reference?.startsWith('Patient/')) {
    errors.push('Perfil Observation LE exige subject como Reference(PatientLE) (1..1)');
  }
  return { baseValid, errors };
}

export function validateTEIObservacionDiscapacidad(resource) {
  const { baseValid, errors } = validateObservationLEBase(resource);
  const coding = resource.code?.coding?.[0];
  if (coding?.system !== LOINC_SYSTEM || coding?.code !== LOINC_DISCAPACIDAD) {
    errors.push(`ObservationDiscapacidadLE exige code.coding fijo LOINC ${LOINC_DISCAPACIDAD}`);
  }
  if (typeof resource.valueBoolean !== 'boolean') {
    errors.push('ObservationDiscapacidadLE exige value[x]=valueBoolean (1..1)');
  }
  return { valid: baseValid && errors.length === 0, errors };
}

export function validateTEIObservacionIndiceComorbilidad(resource) {
  const { baseValid, errors } = validateObservationLEBase(resource);
  if (resource.code?.coding?.[0]?.code !== 'ECICEP') {
    errors.push("ObservationIndiceComorbilidadLE exige code.coding fijo (patrón 'ECICEP')");
  }
  if (!resource.valueCodeableConcept) {
    errors.push('ObservationIndiceComorbilidadLE exige value[x]=valueCodeableConcept (1..1)');
  }
  return { valid: baseValid && errors.length === 0, errors };
}

export function validateTEIObservacionCuidador(resource) {
  const { baseValid, errors } = validateObservationLEBase(resource);
  const coding = resource.code?.coding?.[0];
  if (coding?.system !== LOINC_SYSTEM || coding?.code !== LOINC_CUIDADOR) {
    errors.push(`ObservationIniciarCuidadorLE exige code.coding fijo LOINC ${LOINC_CUIDADOR}`);
  }
  if (typeof resource.valueBoolean !== 'boolean') {
    errors.push('ObservationIniciarCuidadorLE exige value[x]=valueBoolean (1..1)');
  }
  return { valid: baseValid && errors.length === 0, errors };
}
