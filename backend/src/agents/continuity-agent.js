import Anthropic from '@anthropic-ai/sdk';
import { log } from '../logger.js';
import { recordUsage, recordSkip } from '../cost-tracker.js';
import { getResource, searchResources } from '../fhir/store.js';

// Agente de seguimiento post-alta — línea 03 · Continuidad y medicina de precisión.
//
// Patrón Healink (arXiv 2606.25334): cada respuesta debe estar anclada y
// trazable a una indicación médica real (MedicationRequest) del paciente,
// nunca ser generativa libre. El modelo recibe el recurso literal como
// contexto (no se le pide que lo "recuerde"), y el código VERIFICA
// programáticamente que el id citado (`anclado_a`) exista realmente en el
// store antes de confiar en la respuesta — la trazabilidad no es solo una
// instrucción de prompt, es una garantía verificada.
// Ver longevidad/prompt_maestro_fhir_zero_shot.md, Módulo B.

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5';

const SYSTEM_PROMPT = `Eres el agente de seguimiento post-alta de un Lab de salud en Chile.
Tu única fuente de verdad sobre medicamentos/indicaciones es la lista de MedicationRequest
que se te entrega explícitamente en cada mensaje — NUNCA la inventes ni la infieras.

REGLAS:
1. Toda respuesta sobre un medicamento o indicación debe citar el id exacto del
   MedicationRequest del que la sacaste, en el campo anclado_a.
2. Si el paciente pregunta por algo que NO está en la lista de MedicationRequest entregada,
   responde que no tienes esa información registrada y que vas a derivar a un profesional —
   NUNCA improvises una respuesta plausible. anclado_a debe ser null en ese caso.
3. Cualquier señal de descompensación (dolor nuevo, fiebre, sangrado, confusión, empeoramiento)
   → requiere_escalamiento_humano=true.
4. No uses lenguaje de diagnóstico. Describe, no concluyas.
5. Lenguaje simple, respuestas breves (máximo 3 oraciones).`;

const CONTINUITY_TOOL = {
  name: 'continuity_step',
  description: 'Reporta la respuesta de seguimiento post-alta, anclada a un recurso real',
  input_schema: {
    type: 'object',
    required: ['respuesta', 'senales_alarma', 'requiere_escalamiento_humano'],
    properties: {
      respuesta: { type: 'string' },
      anclado_a: { type: ['string', 'null'], description: 'id del MedicationRequest citado, o null si no aplica' },
      senales_alarma: { type: 'array', items: { type: 'string' } },
      requiere_escalamiento_humano: { type: 'boolean' },
    },
  },
};

function buildMessage({ medicationRequests, mensaje }) {
  const lista = medicationRequests.length
    ? medicationRequests.map(m =>
        `id=${m.id} | ${m.medicationCodeableConcept?.text || 'sin descripción'} | ${m.dosageInstruction?.[0]?.text || ''}`
      ).join('\n')
    : '(el paciente no tiene MedicationRequest activos registrados)';

  return `MedicationRequest activos del paciente (única fuente de verdad permitida):
${lista}

Mensaje del paciente: "${mensaje}"

Usa la herramienta continuity_step. Si citas un medicamento, anclado_a DEBE ser exactamente
uno de los id de la lista de arriba.`;
}

function deterministicFallback(reason) {
  return {
    respuesta: 'No puedo confirmar esa información en este momento. Voy a derivar tu consulta a un profesional de salud para que te responda directamente.',
    anclado_a: null,
    senales_alarma: [],
    requiere_escalamiento_humano: true,
    _model_used: 'fallback',
    _fallback_reason: reason,
  };
}

export async function runContinuityStep({ patientId, mensaje, sessionId }) {
  const t0 = Date.now();

  const medicationRequests = searchResources('MedicationRequest',
    r => r.subject?.reference === `Patient/${patientId}`);

  log(sessionId, { type: 'start', agent: 'CONTINUIDAD', status: 'running',
    message: `Seguimiento post-alta — paciente ${patientId}`,
    data: { patientId, mensaje, medicationRequestsDisponibles: medicationRequests.map(m => m.id) } });

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 512,
      temperature: 0.1,
      tools: [CONTINUITY_TOOL],
      tool_choice: { type: 'tool', name: 'continuity_step' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildMessage({ medicationRequests, mensaje }) }],
    });

    recordUsage(MODEL, response.usage);
    const parsed = response.content[0]?.input;
    if (!parsed) throw new Error('Respuesta de tool inválida');

    // Verificación programática de trazabilidad — no solo confiamos en el prompt.
    let anclado_a = parsed.anclado_a;
    let recursoCitado = null;
    if (anclado_a) {
      recursoCitado = getResource('MedicationRequest', anclado_a);
      if (!recursoCitado || recursoCitado.subject?.reference !== `Patient/${patientId}`) {
        log(sessionId, { type: 'response', agent: 'CONTINUIDAD', status: 'warn',
          message: `⚠ El modelo citó un id no verificable (${anclado_a}) — descartando anclaje, usando fallback` });
        recordSkip();
        const fb = deterministicFallback('anclado_a no verificable en el store');
        log(sessionId, { type: 'done', agent: 'CONTINUIDAD', status: 'warn', duration: Date.now() - t0,
          message: '✓ Fallback aplicado por falla de verificación de trazabilidad' });
        return fb;
      }
    }

    log(sessionId, { type: 'done', agent: 'CONTINUIDAD',
      status: parsed.requiere_escalamiento_humano ? 'error' : 'ok',
      duration: Date.now() - t0,
      message: anclado_a
        ? `✓ Respuesta anclada a ${anclado_a}`
        : `· Respuesta sin anclaje — información no registrada`,
      data: { ...parsed, recursoCitado } });

    return { ...parsed, recursoCitado, _model_used: MODEL };

  } catch (err) {
    recordSkip();
    log(sessionId, { type: 'response', agent: 'CONTINUIDAD', status: 'warn', duration: Date.now() - t0,
      message: `Anthropic API no disponible — fallback conservador (${err.message})` });
    return deterministicFallback(err.message);
  }
}
