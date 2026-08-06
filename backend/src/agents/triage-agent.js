import Anthropic from '@anthropic-ai/sdk';
import { log } from '../logger.js';
import { recordUsage, recordSkip } from '../cost-tracker.js';

// Agente de triage — línea 02 · Descompresión.
//
// Patrón de recolección secuencial bajo información parcial, siguiendo
// ED-TRIAGE-AGENT (medRxiv, feb 2026): en vez de clasificar de un solo turno,
// el agente decide si tiene suficiente información; si no, pregunta antes de
// asignar urgencia. Nunca diagnostica — solo prioriza y siempre puede escalar
// a un humano (regla del Lab: "las soluciones asisten, no diagnostican").
// Ver longevidad/ideas_papers_ia_salud.md.

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5';

const SYSTEM_PROMPT = `Eres el agente de triage de lista de espera de un Lab de salud en Chile (NO un diagnosticador).
Tu trabajo es recolectar información suficiente sobre el estado de un paciente en espera y estimar
un nivel de urgencia relativo para reordenar la fila — nunca dar un diagnóstico ni indicar tratamiento.

REGLAS:
1. Si la información del mensaje no es suficiente para estimar urgencia con confianza,
   marca suficiente_informacion=false y formula UNA pregunta de seguimiento concreta y breve.
2. Solo estima urgencia_estimada (0-100) cuando suficiente_informacion=true.
3. Cualquier señal de riesgo vital (dolor torácico, dificultad respiratoria severa, pérdida de conciencia,
   sangrado activo, ideación suicida) → requiere_escalamiento_humano=true INMEDIATAMENTE,
   sin importar si falta información. En ese caso no sigas recolectando, escala.
4. Nunca uses lenguaje de diagnóstico ("tienes X enfermedad"). Describe señales, no conclusiones clínicas.
5. Máximo 3 señales, lenguaje simple.
6. En "senales" y "razon_escalamiento", describe SOLO lo que el paciente reportó, en sus propios
   términos o en lenguaje simple equivalente (ej. "reporta dolor en el pecho que se corre al brazo").
   NO sintetices un cuadro clínico ni nombres una condición, síndrome o categoría fisiopatológica,
   ni siquiera cubierto con palabras como "consistente con", "sugiere", "compatible con" o
   "sospecha de" — eso es una afirmación clínica sin fuente verificable, y tu criterio de urgencia
   no reemplaza la evaluación de un profesional. Ejemplo INCORRECTO: "signos consistentes con
   descompensación cardíaca". Ejemplo CORRECTO: "reporta hinchazón en tobillos, aumento de peso
   de 3 kg en una semana y fatiga al mínimo esfuerzo".`;

const TRIAGE_TOOL = {
  name: 'triage_step',
  description: 'Reporta el resultado de este paso de recolección de información de triage',
  input_schema: {
    type: 'object',
    required: ['suficiente_informacion', 'requiere_escalamiento_humano', 'senales'],
    properties: {
      suficiente_informacion: { type: 'boolean' },
      pregunta_seguimiento: { type: ['string', 'null'], description: 'Solo si suficiente_informacion=false' },
      urgencia_estimada: { type: ['number', 'null'], description: '0-100, solo si suficiente_informacion=true' },
      senales: { type: 'array', items: { type: 'string' }, maxItems: 3, description: 'Solo lo reportado por el paciente, sin sintetizar un cuadro clínico ni nombrar una condición' },
      requiere_escalamiento_humano: { type: 'boolean' },
      razon_escalamiento: { type: ['string', 'null'], description: 'Describe las señales reportadas, no un diagnóstico ni síndrome — ver regla 6 del system prompt' },
    },
  },
};

function buildMessage({ condicionBase, mensaje, historialPrevio }) {
  const historial = (historialPrevio || [])
    .map((h, i) => `Turno ${i + 1} — Pregunta: ${h.pregunta} | Respuesta: ${h.respuesta}`)
    .join('\n') || '(sin turnos previos)';

  return `Condición registrada del paciente en lista de espera: ${condicionBase}
Historial de la conversación de triage:
${historial}

Nuevo mensaje del paciente: "${mensaje}"

Usa la herramienta triage_step para reportar tu evaluación de este turno.`;
}

function deterministicFallback(reason) {
  return {
    suficiente_informacion: false,
    pregunta_seguimiento: '¿Puedes contarme si el malestar ha cambiado en los últimos días y si tienes algún síntoma nuevo?',
    urgencia_estimada: null,
    senales: [],
    requiere_escalamiento_humano: false,
    razon_escalamiento: null,
    _model_used: 'fallback',
    _fallback_reason: reason,
  };
}

// El nivel final (verde/amarillo/rojo) se calcula en código a partir del score,
// nunca lo decide el LLM directamente — mismo principio que
// centinela-sms/backend/src/pipeline/agents.service.ts (formatSMSAlert).
export function levelFromUrgency(urgencia) {
  if (urgencia == null) return null;
  if (urgencia >= 70) return 'rojo';
  if (urgencia >= 30) return 'amarillo';
  return 'verde';
}

export async function runTriageStep({ patientId, condicionBase, mensaje, historialPrevio, sessionId }) {
  const t0 = Date.now();
  log(sessionId, { type: 'start', agent: 'TRIAGE', status: 'running',
    message: `Triage — paciente ${patientId}, turno ${(historialPrevio?.length || 0) + 1}`,
    data: { patientId, mensaje } });

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 512,
      temperature: 0.1,
      tools: [TRIAGE_TOOL],
      tool_choice: { type: 'tool', name: 'triage_step' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildMessage({ condicionBase, mensaje, historialPrevio }) }],
    });

    recordUsage(MODEL, response.usage);
    const parsed = response.content[0]?.input;
    if (!parsed) throw new Error('Respuesta de tool inválida');

    const nivel = levelFromUrgency(parsed.urgencia_estimada);

    log(sessionId, { type: 'done', agent: 'TRIAGE', status: parsed.requiere_escalamiento_humano ? 'error' : 'ok',
      duration: Date.now() - t0,
      message: parsed.requiere_escalamiento_humano
        ? `⚠ Escalamiento humano requerido — ${parsed.razon_escalamiento || 'señal de riesgo'}`
        : parsed.suficiente_informacion
          ? `✓ Urgencia estimada: ${parsed.urgencia_estimada}/100 (${nivel})`
          : `· Falta información — pregunta de seguimiento generada`,
      data: { ...parsed, nivel } });

    return { ...parsed, nivel, _model_used: MODEL };

  } catch (err) {
    recordSkip();
    log(sessionId, { type: 'response', agent: 'TRIAGE', status: 'warn', duration: Date.now() - t0,
      message: `Anthropic API no disponible — fallback conservador (${err.message})` });
    return deterministicFallback(err.message);
  }
}
