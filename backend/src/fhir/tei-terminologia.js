// Terminología curada para Condition.code — TEI exige un CodeableConcept
// codificado, no texto libre.
//
// BUG ENCONTRADO Y CORREGIDO (2026-07-17), vía la skill healthcare:icd10-cm
// probada de verdad con el conector ICD10_Codes real: la versión anterior de
// este archivo usaba el CodeSystem GES (Garantías Explícitas en Salud) de
// Minsal para codificar el motivo de derivación del SCREENING — asignando,
// por ejemplo, "Diabetes mellitus tipo 1" a un caso que el propio texto
// describía como "sin evaluación previa" (es decir, una sospecha, no un
// diagnóstico confirmado). GES es un sistema de enfermedades YA
// DIAGNOSTICADAS con garantías explícitas de tratamiento — usarlo para una
// sospecha de screening es exactamente el error que la skill de codificación
// ICD-10 prohíbe explícitamente: "uncertain diagnoses — probable, suspected,
// rule out — nunca se codifican; codifica el síntoma presentado en su lugar."
//
// Corrección: el módulo de Prevención (screening) ahora codifica el HALLAZGO
// reportado (síntoma o signo), nunca la enfermedad sospechada, usando ICD-10-CM
// real verificado contra el conector MCP ICD10_Codes (ver GES_CODES más abajo
// para el uso correcto de GES, reservado para Condition ya diagnosticada en
// Descompresión/Continuidad, no en Prevención).

export const ICD10_SYSTEM = 'http://hl7.org/fhir/sid/icd-10-cm';

// Códigos verificados con mcp__plugin_healthcare_ICD10_Codes__search_codes +
// validate_code (2026-07-17) — no inventados, no de memoria.
export const ICD10_HALLAZGOS = {
  perdidaPesoAnormal: { code: 'R63.4', display: 'Abnormal weight loss' },
  polidipsia: { code: 'R63.1', display: 'Polydipsia' },
  antecedenteFamiliarDiabetes: { code: 'Z83.3', display: 'Family history of diabetes mellitus' },
};

export const GES_CODE_SYSTEM = 'https://interoperabilidad.minsal.cl/fhir/ig/tei/CodeSystem/cs-problema-ges-tei';

// GES = enfermedad YA CONFIRMADA con garantía explícita de tratamiento.
// Reservado para Condition de pacientes ya diagnosticados (Descompresión/
// Continuidad) — NO usar para motivos de screening/sospecha (ver nota arriba).
// Subconjunto curado a mano, verificado contra
// interoperabilidad.minsal.cl/fhir/ig/tei/0.2.2/CodeSystem-cs-problema-ges-tei.html
// — NO es la tabla completa de 90 códigos GES. La elección de qué código usar
// debe validarla el perfil de Profesional de Salud del equipo, no el AI Builder.
export const GES_CODES = {
  diabetesTipo1: { code: '6', display: 'Diabetes mellitus tipo 1' },
  hipertensionArterial: { code: '21', display: 'Hipertensión arterial primaria o esencial en personas de 15 años y más' },
  cancerPulmon: { code: '81', display: 'Cáncer de pulmón en personas de 15 años y más' },
  infartoAgudoMiocardio: { code: '5', display: 'Infarto agudo del miocardio' },
  enfermedadRenalCronica: { code: '1', display: 'Enfermedad renal crónica etapa 4 y 5' },
};

// Codifica un motivo de SCREENING con hallazgos ICD-10 (síntomas/signos/
// antecedentes reportados), nunca con un código de enfermedad confirmada.
// Puede haber más de un hallazgo — se listan todos los coding que apliquen.
export function condicionScreeningCodificada(hallazgoKeys, textoOriginal) {
  const codings = (hallazgoKeys || [])
    .map(k => ICD10_HALLAZGOS[k])
    .filter(Boolean)
    .map(h => ({ system: ICD10_SYSTEM, code: h.code, display: h.display }));

  if (!codings.length) return { text: textoOriginal };
  return { coding: codings, text: textoOriginal };
}

// Codifica una Condition ya diagnosticada (Descompresión/Continuidad) con
// terminología GES — no usar en el flujo de screening.
export function condicionGesCodificada(gesKey, textoOriginal) {
  const c = gesKey ? GES_CODES[gesKey] : null;
  if (!c) return { text: textoOriginal };
  return {
    coding: [{ system: GES_CODE_SYSTEM, code: c.code, display: c.display }],
    text: textoOriginal,
  };
}
