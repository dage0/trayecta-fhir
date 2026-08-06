// Conformidad real con SNRE (Sistema Nacional de Receta Electrónica, Minsal)
// para el módulo de Continuidad — mismo patrón que fhir/tei-extensions.js
// para el módulo de Prevención/Descompresión.
//
// URL canónica y campos verificados directamente contra la guía oficial
// (WebFetch, 2026-07-17):
// interoperabilidad.minsal.cl/fhir/ig/snre/0.9.6/StructureDefinition-RecetaPrescripcionCl.html
// — versión 0.9.6, draft desde 2024-01-03. Depende de CL Core, misma base
// canónica que TEI. Ver longevidad/explicacion_fhir_tei_capas.md,
// sección "Quinta capa encontrada: SNRE".

export const RECETA_PRESCRIPCION_CL_URL =
  'https://interoperabilidad.minsal.cl/fhir/ig/snre/StructureDefinition/RecetaPrescripcionCl';

// Construye un MedicationRequest con conformidad a RecetaPrescripcionCl:
// intent con patrón fijo "order" (1..1), requester obligatorio (1..1 —
// el prescriptor, referencia a PractitionerRole), dispenseRequest
// obligatorio (1..1, con período de validez).
//
// NO implementa: extensión ProdComercial (identificación de marca
// comercial), groupIdentifier (NanoId de RequestGroup), priorPrescription,
// ni los 8 CodeSystems/ValueSets de terminología propia de SNRE (categoría
// de receta, vías de administración SNOMED-CT, etc.) — quedan fuera de
// alcance del prototipo. Documentado como riesgo, mismo criterio que TEI.
export function buildRecetaPrescripcionCl({
  patientId, medicamentoTexto, dosageText,
  prescriptorRoleId, // referencia a PractitionerRole del prescriptor
  status = 'active',
  validezDias = 30,
}) {
  const now = new Date();
  const validoHasta = new Date(now.getTime() + validezDias * 24 * 60 * 60 * 1000);

  return {
    status,
    intent: 'order', // patrón fijo exigido por el perfil (1..1)
    subject: { reference: `Patient/${patientId}` },
    medicationCodeableConcept: { text: medicamentoTexto },
    authoredOn: now.toISOString(),
    requester: prescriptorRoleId
      ? { reference: `PractitionerRole/${prescriptorRoleId}` }
      : { display: 'Prescriptor pendiente de registro (placeholder — ver Riesgos)' },
    dosageInstruction: [{ text: dosageText }],
    dispenseRequest: {
      validityPeriod: { start: now.toISOString(), end: validoHasta.toISOString() },
    },
  };
}
