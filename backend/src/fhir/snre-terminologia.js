// Terminología propia de SNRE (Sistema Nacional de Receta Electrónica, Minsal
// v0.9.6) — cierra parcialmente el gap de checklist_fhir_pendiente.md ("8
// CodeSystems/ValueSets propios de SNRE"). La guía real define 9 pares
// CodeSystem/ValueSet (confirmado vía interoperabilidad.minsal.cl/fhir/ig/
// snre/0.9.6/qa.html, 2026-08-06). De esos, 4 se transcriben aquí completos y
// verificados contra su página oficial; los otros 5 quedan solo referenciados
// (URL canónica real, sin conceptos transcritos) para no fabricar
// terminología sin verificar — ver nota al final del archivo.

export const SNRE_BASE = 'https://interoperabilidad.minsal.cl/fhir/ig/snre';

// Verificado contra CodeSystem-CSCodificacionCategoria.html (2026-08-06).
export const CS_CODIFICACION_CATEGORIA = `${SNRE_BASE}/CodeSystem/CSCodificacionCategoria`;
export const CODIFICACION_CATEGORIA = {
  inpatient: { code: 'inpatient', display: 'Hospitalizado' },
  outpatient: { code: 'outpatient', display: 'Ambulatorio' },
  community: { code: 'community', display: 'community' },
  discharge: { code: 'discharge', display: 'Alta' },
};

// Verificado contra CodeSystem-CSTipoPrescripcion.html (2026-08-06).
export const CS_TIPO_PRESCRIPCION = `${SNRE_BASE}/CodeSystem/CSTipoPrescripcion`;
export const TIPO_PRESCRIPCION = {
  idLocal: { code: 'Id_Local', display: 'Identificador local' },
  idCheque: { code: 'Id_Cheque', display: 'Identificador de cheque' },
  idRecetaGrafica: { code: 'Id_Receta_Grafica', display: 'Identificador de receta gráfica' },
};

// Verificado contra CodeSystem-CSFuncionProfesionalDispensacion.html (2026-08-06).
export const CS_FUNCION_PROFESIONAL_DISPENSACION = `${SNRE_BASE}/CodeSystem/CSFuncionProfesionalDispensacion`;
export const FUNCION_PROFESIONAL_DISPENSACION = {
  dispensador: { code: 'Dispensador', display: 'Dispensador' },
  validador: { code: 'Validador', display: 'Validador' },
};

// Verificado contra CodeSystem-CSRazonEstadoDispensacion.html (2026-08-06).
export const CS_RAZON_ESTADO_DISPENSACION = `${SNRE_BASE}/CodeSystem/CSRazonEstadoDispensacion`;
export const RAZON_ESTADO_DISPENSACION = {
  frr01: { code: 'frr01', display: 'Orden detenida' },
  frr02: { code: 'frr02', display: 'Orden caducada' },
  frr03: { code: 'frr03', display: 'Información incompleta' },
  frr04: { code: 'frr04', display: 'Producto no disponible' },
  frr06: { code: 'frr06', display: 'Incapaz de proporcionar cuidados' },
  altchoice: { code: 'altchoice', display: 'Primero probar otro tratamiento' },
  clarif: { code: 'clarif', display: 'La prescripción requiere una aclaración' },
  drughigh: { code: 'drughigh', display: 'Dosis del fármaco es muy alta' },
  hospadm: { code: 'hospadm', display: 'Admisión a hospital' },
  labint: { code: 'labint', display: 'Interferencia con exámenes de laboratorio' },
  nonAvail: { code: 'non-avail', display: 'Paciente no disponible' },
  preg: { code: 'preg', display: 'Paciente embarazada/amamantando' },
  saig: { code: 'saig', display: 'Alergia' },
  sddi: { code: 'sddi', display: 'Fármaco interactúa con otro fármaco' },
  sdupther: { code: 'sdupther', display: 'Terapia duplicada' },
  sintol: { code: 'sintol', display: 'Intolerancia sospechada' },
  surg: { code: 'surg', display: 'Paciente programado para cirugía' },
  washout: { code: 'washout', display: 'En espera de eliminación de fármaco previo' },
  outofstock: { code: 'outofstock', display: 'Fármaco no disponible — sin stock' },
  offmarket: { code: 'offmarket', display: 'Fármaco no disponible — fuera del mercado' },
};

// Los siguientes 5 pares CodeSystem/ValueSet de SNRE quedan SOLO
// referenciados (URL canónica real, confirmada en qa.html) — no se
// transcriben sus conceptos en este archivo:
//   - CSViasAdmin/VSViasAdmin: 72 códigos SNOMED-CT (vías de administración).
//     Transcribir 72 códigos SNOMED de un resumen no verbatim tiene riesgo
//     real de error de transcripción en terminología clínica — no vale la
//     pena el riesgo para un prototipo de Lab. Usar el binding externo real:
//     https://interoperabilidad.minsal.cl/fhir/ig/snre/ValueSet/VSViasAdmin
//   - CSCodificacionPatron/VSCodificacionPatron
//   - CSMetodos/VSMetodos
//   - CSStatusReason/VSStatusReason
//   - CSUnidadAsistencial/VSUnidadAsistencial
// Ver interoperabilidad.minsal.cl/fhir/ig/snre/0.9.6/qa.html para la lista
// completa de artefactos si se necesita cerrar estos también.
