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
//
// Tabla COMPLETA de 90 problemas de salud GES (cierra el gap de
// checklist_fhir_pendiente.md — antes solo 5 curados a mano), obtenida de
// interoperabilidad.minsal.cl/fhir/ig/tei/0.2.2/CodeSystem-cs-problema-ges-tei.html
// (2026-08-06). El código = posición numérica en la tabla oficial — verificado
// cruzando los 5 códigos que ya estaban confirmados en este archivo antes de
// esta expansión (posiciones 1, 5, 6, 21, 81 coinciden exactamente con
// enfermedadRenalCronica/infartoAgudoMiocardio/diabetesTipo1/
// hipertensionArterial/cancerPulmon). La elección de qué código usar en un
// caso real debe validarla el perfil de Profesional de Salud del equipo, no
// el AI Builder.
const GES_POR_CODIGO = {
  1: 'Enfermedad renal crónica etapa 4 y 5',
  2: 'Cardiopatías congénitas operables',
  3: 'Cáncer cervicouterino en personas de 15 años y más',
  4: 'Alivio del dolor y cuidados paliativos por cáncer',
  5: 'Infarto agudo del miocardio',
  6: 'Diabetes mellitus tipo 1',
  7: 'Diabetes mellitus tipo 2',
  8: 'Cáncer de mama en personas de 15 años y más',
  9: 'Disrafias espinales',
  10: 'Tratamiento quirúrgico de escoliosis en personas menores de 25 años',
  11: 'Tratamiento quirúrgico de cataratas',
  12: 'Endoprótesis total de cadera en personas de 65 años y más con artrosis de cadera con limitación funcional severa',
  13: 'Fisura labiopalatina',
  14: 'Cáncer en personas menores de 15 años',
  15: 'Esquizofrenia',
  16: 'Cáncer de testículo en personas de 15 años y más',
  17: 'Linfomas en personas de 15 años y más',
  18: 'Síndrome de la inmunodeficiencia adquirida VIH/SIDA',
  19: 'Infección respiratoria aguda (IRA) de manejo ambulatorio en personas menores de 5 años',
  20: 'Neumonía adquirida en la comunidad de manejo ambulatorio en personas de 65 años y más',
  21: 'Hipertensión arterial primaria o esencial en personas de 15 años y más',
  22: 'Epilepsia en personas desde 1 año y menores de 15 años',
  23: 'Salud oral integral para niños y niñas de 6 años',
  24: 'Prevención de parto prematuro',
  25: 'Trastornos de generación del impulso y conducción en personas de 15 años y más, que requieren marcapasos',
  26: 'Colecistectomía preventiva del cáncer de vesícula en personas de 35 a 49 años',
  27: 'Cáncer gástrico',
  28: 'Cáncer de próstata en personas de 15 años y más',
  29: 'Vicios de refracción en personas de 65 años y más',
  30: 'Estrabismo en personas menores de 9 años',
  31: 'Retinopatía diabética',
  32: 'Desprendimiento de retina regmatógeno no traumático',
  33: 'Hemofilia',
  34: 'Depresión en personas de 15 años y más',
  35: 'Tratamiento de la hiperplasia benigna de la próstata en personas sintomáticas',
  36: 'Ayudas técnicas para personas de 65 años y más',
  37: 'Ataque cerebrovascular isquémico en personas de 15 años y más',
  38: 'Enfermedad pulmonar obstructiva crónica de tratamiento ambulatorio',
  39: 'Asma bronquial moderada y grave en personas menores de 15 años',
  40: 'Síndrome de dificultad respiratoria en el recién nacido',
  41: 'Tratamiento médico en personas de 55 años y más con artrosis de cadera y/o rodilla, leve o moderada',
  42: 'Hemorragia subaracnoidea secundaria a ruptura de uno o más aneurismas cerebrales',
  43: 'Tumores primarios del sistema nervioso central en personas de 15 años y más',
  44: 'Tratamiento quirúrgico de hernia del núcleo pulposo lumbar',
  45: 'Leucemia en personas de 15 años y más',
  46: 'Urgencia odontológica ambulatoria',
  47: 'Salud oral integral de personas de 60 años',
  48: 'Politraumatizado grave',
  49: 'Traumatismo cráneo encefálico moderado o grave',
  50: 'Trauma ocular grave',
  51: 'Fibrosis quística',
  52: 'Artritis reumatoidea',
  53: 'Consumo perjudicial o dependencia de riesgo bajo a moderado de alcohol y drogas en personas menores de 20 años',
  54: 'Analgesia del parto',
  55: 'Gran quemado',
  56: 'Hipoacusia bilateral en personas de 65 años y más que requieren uso de audífono',
  57: 'Retinopatía del prematuro',
  58: 'Displasia broncopulmonar del prematuro',
  59: 'Hipoacusia neurosensorial bilateral del prematuro',
  60: 'Epilepsia en personas de 15 años y más',
  61: 'Asma bronquial en personas de 15 años y más',
  62: 'Enfermedad de Parkinson',
  63: 'Artritis idiopática juvenil',
  64: 'Prevención secundaria enfermedad renal crónica terminal',
  65: 'Displasia luxante de caderas',
  66: 'Salud oral integral de la persona gestante',
  67: 'Esclerosis múltiple remitente recurrente',
  68: 'Hepatitis crónica por virus hepatitis B',
  69: 'Hepatitis crónica por virus hepatitis C',
  70: 'Cáncer colorrectal en personas de 15 años y más',
  71: 'Cáncer de ovario epitelial',
  72: 'Cáncer vesical en personas de 15 años y más',
  73: 'Osteosarcoma en personas de 15 años y más',
  74: 'Tratamiento quirúrgico de lesiones crónicas de la válvula aórtica en personas de 15 años y más',
  75: 'Trastorno bipolar en personas de 15 años y más',
  76: 'Hipotiroidismo en personas de 15 años y más',
  77: 'Hipoacusia moderada, severa y profunda en personas menores de 4 años',
  78: 'Lupus eritematoso sistémico',
  79: 'Tratamiento quirúrgico de lesiones crónicas de las válvulas mitral y tricúspide en personas de 15 años y más',
  80: 'Tratamiento de erradicación del Helicobacter pylori',
  81: 'Cáncer de pulmón en personas de 15 años y más',
  82: 'Cáncer de tiroides en personas de 15 años y más',
  83: 'Cáncer renal en personas de 15 años y más',
  84: 'Mieloma múltiple en personas de 15 años y más',
  85: 'Enfermedad de Alzheimer y otras demencias',
  86: 'Atención integral de salud en agresión sexual aguda',
  87: 'Rehabilitación SARS-CoV-2',
  88: 'Tratamiento farmacológico tras alta hospitalaria por cirrosis hepática',
  89: 'Tratamiento hospitalario para personas menores de 15 años con depresión grave refractaria o psicótica con riesgo suicida',
  90: 'Cesación del consumo de tabaco en personas de 25 años y más',
};

/** { code: '1'..'90', display } indexado por código — acceso directo. */
export const GES_CODES_BY_CODE = Object.fromEntries(
  Object.entries(GES_POR_CODIGO).map(([code, display]) => [code, { code, display }]),
);

// Alias con nombres semánticos (compat con el subconjunto original de este
// archivo) — mismos objetos que GES_CODES_BY_CODE, solo con clave legible.
export const GES_CODES = {
  enfermedadRenalCronica: GES_CODES_BY_CODE['1'],
  infartoAgudoMiocardio: GES_CODES_BY_CODE['5'],
  diabetesTipo1: GES_CODES_BY_CODE['6'],
  hipertensionArterial: GES_CODES_BY_CODE['21'],
  cancerPulmon: GES_CODES_BY_CODE['81'],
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
// terminología GES — no usar en el flujo de screening. Acepta un alias con
// nombre (GES_CODES) o directamente el código numérico '1'..'90'.
export function condicionGesCodificada(gesKey, textoOriginal) {
  const c = gesKey ? (GES_CODES[gesKey] ?? GES_CODES_BY_CODE[String(gesKey)]) : null;
  if (!c) return { text: textoOriginal };
  return {
    coding: [{ system: GES_CODE_SYSTEM, code: c.code, display: c.display }],
    text: textoOriginal,
  };
}
