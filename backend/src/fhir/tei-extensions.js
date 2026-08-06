// Extensiones y helpers para conformidad real con TEI (Tiempos de Espera
// Interoperable, Minsal) y CL Core (HL7 Chile) — no solo "inspirado en FHIR".
//
// URLs canónicas verificadas directamente contra las páginas oficiales de
// los perfiles (WebFetch, 2026-07-17) — ver longevidad/fuentes-verificadas/
// y longevidad/propuesta_tei_referencia.md para el detalle de cada campo.
//
// Corrección respecto al análisis inicial de gap: "nacionalidad" NO es una
// extensión separada — no existe como tal en los índices de artefactos de
// clcore ni de tei. Era una paráfrasis imprecisa de PaisOrigenMPI en un
// resumen anterior. Se usan las 3 extensiones que sí se verificaron como
// reales: IdentidadDeGenero, PaisOrigenMPI, PueblosOriginariosPerteneciente.

export const EXT_URLS = {
  identidadDeGenero: 'https://hl7chile.cl/fhir/ig/clcore/StructureDefinition/IdentidadDeGenero',
  paisOrigenMPI: 'https://interoperabilidad.minsal.cl/fhir/ig/tei/StructureDefinition/PaisOrigenMPI',
  pueblosOriginariosPerteneciente: 'https://interoperabilidad.minsal.cl/fhir/ig/tei/StructureDefinition/PueblosOriginariosPerteneciente',
};

// Códigos reales del ValueSet VSIdentidaddeGenero (CSIdentidaddeGenero),
// verificados contra hl7chile.cl/fhir/ig/clcore/1.9.4/ValueSet-VSIdentidaddeGenero.html
export const IDENTIDAD_GENERO_SYSTEM = 'https://hl7chile.cl/fhir/ig/clcore/CodeSystem/CSIdentidaddeGenero';
export const IDENTIDAD_GENERO_CODES = {
  masculino: { code: '1', display: 'Masculino' },
  femenina: { code: '2', display: 'Femenina' },
  transMasculino: { code: '3', display: 'Transgénero Masculino' },
  transFemenina: { code: '4', display: 'Transgénero Femenina' },
  noBinarie: { code: '5', display: 'No binarie' },
  otra: { code: '6', display: 'Otra' },
  noRevelado: { code: '7', display: 'No Revelado' },
};

// País de origen — no se verificó el ValueSet completo de códigos de país
// (CodigoPaises/CodPais), se usa ISO 3166-1 alpha-2 como aproximación
// razonable, documentado como no verificado exhaustivamente contra el
// ValueSet real de Minsal. Ver Riesgos en propuesta_tei_referencia.md.
export const PAIS_ORIGEN_SYSTEM_APROXIMADO = 'urn:iso:std:iso:3166';

export function extIdentidadDeGenero(codigoKey) {
  const c = IDENTIDAD_GENERO_CODES[codigoKey];
  if (!c) throw new Error(`Código de identidad de género desconocido: ${codigoKey}`);
  return {
    url: EXT_URLS.identidadDeGenero,
    valueCodeableConcept: {
      coding: [{ system: IDENTIDAD_GENERO_SYSTEM, code: c.code, display: c.display }],
    },
  };
}

export function extPaisOrigen(codigoISO2, display) {
  return {
    url: EXT_URLS.paisOrigenMPI,
    valueCodeableConcept: {
      coding: [{ system: PAIS_ORIGEN_SYSTEM_APROXIMADO, code: codigoISO2, display }],
    },
  };
}

export function extPueblosOriginariosPerteneciente(pertenece) {
  return {
    url: EXT_URLS.pueblosOriginariosPerteneciente,
    valueBoolean: !!pertenece,
  };
}

// Tipo Identificador — ValueSet VSTipoIdentificador (CL Core, no TEI), 14
// conceptos, verificado 2026-08-05 contra
// hl7chile.cl/fhir/ig/clcore/1.9.2/ValueSet-VSTipoIdentificador.html — no
// todos los 14 están mapeados aquí, solo los relevantes al prototipo.
export const IDENTIFIER_TYPE_SYSTEM = 'https://hl7chile.cl/fhir/ig/clcore/CodeSystem/CSTipoIdentificador';
export const IDENTIFIER_TYPE_CODES = {
  RUN: { code: '01', display: 'Rol Único Nacional' },
  runProvisorio: { code: '02', display: 'RUN Provisorio' },
  pasaporte: { code: '05', display: 'Pasaporte' },
  documentoPaisOrigen: { code: '06', display: 'Documento de identificación del país de origen' },
  otro: { code: '14', display: 'Otro tipo de identificador' },
};

// Construye un Patient con las extensiones obligatorias de PatientLE que se
// verificaron como reales (identidad de género, país de origen, pertenencia
// a pueblos originarios) + identifier con Tipo Identificador real (antes solo
// texto libre) + telecom + nombre "sliced" (NombreOficial/NombreSocial) +
// deceased[x], exigidos por el perfil. Cerrado 2026-08-05 (ver
// longevidad/checklist_fhir_pendiente.md, Prioridad 2).
// NO implementa: maritalStatus vinculado a EstadoCivil — queda fuera de
// alcance para el prototipo, documentado en propuesta_tei_referencia.md.
export function buildPatientLE({
  nombre, apellido, apellidoMaterno, nombreSocial,
  gender, birthDate,
  identidadGeneroKey = 'noRevelado',
  paisOrigenISO2 = 'CL', paisOrigenDisplay = 'Chile',
  perteneceAPueblosOriginarios = false,
  documentoTipo = 'RUN', documentoNumero,
  telecomValue,
  deceasedBoolean = false,
}) {
  const tipoIdentificador = IDENTIFIER_TYPE_CODES[documentoTipo] || IDENTIFIER_TYPE_CODES.otro;

  const nombreOficial = {
    use: 'official', // Required Pattern del perfil — no configurable
    text: nombre,
    ...(apellido ? { family: apellido } : {}),
    given: nombre ? nombre.split(' ').filter(Boolean) : [],
  };
  const nombres = [nombreOficial];
  if (nombreSocial) {
    nombres.push({
      use: 'usual', // Required Pattern del perfil para NombreSocial — no configurable
      given: nombreSocial.split(' ').filter(Boolean),
    });
  }

  return {
    name: nombres,
    gender,
    birthDate,
    deceasedBoolean,
    identifier: [{
      type: { coding: [{ system: IDENTIFIER_TYPE_SYSTEM, code: tipoIdentificador.code, display: tipoIdentificador.display }] },
      system: `urn:cl:documento:${documentoTipo.toLowerCase()}`,
      value: documentoNumero || 'sin-documento-registrado',
      // NOTA: se había agregado una extensión ad-hoc "pais-emision-documento" con
      // una URL relativa inventada, no verificada contra ningún perfil oficial.
      // Un validador FHIR real (hapi.fhir.org) la rechazó con ERROR ("Extension.url
      // must be an absolute URL") — se retira en vez de inventar una URL absoluta
      // falsa. Si se necesita país de emisión del documento, buscar primero si
      // existe una extensión oficial real antes de fabricar una.
    }],
    telecom: telecomValue ? [{ system: 'phone', value: telecomValue }] : [{ system: 'phone', value: 'sin-registrar' }],
    extension: [
      extIdentidadDeGenero(identidadGeneroKey),
      extPaisOrigen(paisOrigenISO2, paisOrigenDisplay),
      extPueblosOriginariosPerteneciente(perteneceAPueblosOriginarios),
    ],
  };
}

// PractitionerRoleLE mínimo — TEI exige que Encounter.participant.individual
// referencie un profesional real; el prototipo no tenía ningún actor
// profesional modelado antes de esta extensión.
export function buildPractitionerRoleLE({ id, nombreProfesional, especialidad }) {
  return {
    id,
    practitioner: { display: nombreProfesional },
    code: [{ text: especialidad }],
  };
}

// ── Observation LE para señales de deterioro funcional (tipo EFAM) ─────────
//
// TEI define perfiles Observation propios para esto — no hace falta un
// Observation genérico ad-hoc. Verificados 2026-08-05 contra
// interoperabilidad.minsal.cl/fhir/ig/tei/0.2.2/StructureDefinition-Observation*.html
// — ver longevidad/fuentes-verificadas/README.md para el detalle campo por
// campo y longevidad/checklist_fhir_pendiente.md (Prioridad 3).
//
// Estos builders NO están conectados a screening-agent.js ni a ningún job
// de monitoreo pasivo — eso es una decisión de producto/arquitectura aparte
// (ver conversación de origen), no algo que TEI defina o que este cierre de
// gap FHIR implique. Aquí solo se cierra el gap del MODELO DE DATOS.

export const LOINC_SYSTEM = 'http://loinc.org';
export const LOINC_DISCAPACIDAD = '101720-1';
export const LOINC_CUIDADOR = '95385-1';

// ObservationDiscapacidadLE — value[x] boolean (1..1) obligatorio: "¿Tiene
// Discapacidad? true | false". code.coding fijo LOINC 101720-1.
export function buildObservationDiscapacidadLE({
  patientId, encounterId, tieneDiscapacidad, performerRoleId,
  effectiveDateTime = new Date().toISOString(),
}) {
  return {
    status: 'final', // Required Pattern del perfil — no configurable
    code: { coding: [{ system: LOINC_SYSTEM, code: LOINC_DISCAPACIDAD }] },
    subject: { reference: `Patient/${patientId}` },
    ...(encounterId ? { encounter: { reference: `Encounter/${encounterId}` } } : {}),
    effectiveDateTime,
    ...(performerRoleId ? { performer: [{ reference: `PractitionerRole/${performerRoleId}` }] } : {}),
    valueBoolean: !!tieneDiscapacidad,
  };
}

// ObservationIndiceComorbilidadLE — value[x] CodeableConcept (1..1)
// obligatorio con binding required a un ValueSet "Indice Comorbilidad" cuyos
// códigos exactos NO se verificaron (no se descargó ese ValueSet) — se usa
// solo `text`, honesto sobre lo no verificado, mismo criterio que
// extPaisOrigen(). code.coding fijo (patrón "ECICEP", sin system fijo
// documentado en el perfil).
export function buildObservationIndiceComorbilidadLE({
  patientId, encounterId, riesgoTexto, performerRoleId,
  effectiveDateTime = new Date().toISOString(),
}) {
  return {
    status: 'final', // Required Pattern del perfil — no configurable
    code: { coding: [{ code: 'ECICEP' }], text: 'Indice Comorbilidad' }, // patrones fijos del perfil
    subject: { reference: `Patient/${patientId}` },
    ...(encounterId ? { encounter: { reference: `Encounter/${encounterId}` } } : {}),
    effectiveDateTime,
    ...(performerRoleId ? { performer: [{ reference: `PractitionerRole/${performerRoleId}` }] } : {}),
    valueCodeableConcept: { text: riesgoTexto }, // código real del ValueSet no verificado — ver nota arriba
  };
}

// ObservationIniciarCuidadorLE — value[x] boolean (1..1): "¿Es cuidador?
// true | false". code.coding fijo LOINC 95385-1.
//
// OJO — semántica inversa a la intuitiva: este perfil registra si el
// PACIENTE es cuidador de otra persona, NO si el paciente TIENE un cuidador
// a su cargo. TEI no define ese perfil complementario (¿esta persona mayor
// tiene apoyo/cuidador?) — usar este builder solo para el caso real que
// modela, no como proxy de "tiene apoyo".
export function buildObservationCuidadorLE({
  patientId, encounterId, esCuidadorDeOtraPersona, performerRoleId,
  effectiveDateTime = new Date().toISOString(),
}) {
  return {
    status: 'final', // Required Pattern del perfil — no configurable
    code: { coding: [{ system: LOINC_SYSTEM, code: LOINC_CUIDADOR }] },
    subject: { reference: `Patient/${patientId}` },
    ...(encounterId ? { encounter: { reference: `Encounter/${encounterId}` } } : {}),
    effectiveDateTime,
    ...(performerRoleId ? { performer: [{ reference: `PractitionerRole/${performerRoleId}` }] } : {}),
    valueBoolean: !!esCuidadorDeOtraPersona,
  };
}
