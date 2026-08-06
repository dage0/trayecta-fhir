import Anthropic from '@anthropic-ai/sdk';
import { log } from '../logger.js';
import { recordUsage, recordSkip } from '../cost-tracker.js';

// Agente de screening — línea 01 · Prevención.
//
// Mismo patrón de recolección secuencial que triage-agent.js (línea 02), pero
// con un objetivo distinto: no reordena una fila de espera, decide si hay
// señal suficiente para DERIVAR a una persona que todavía no está en el
// sistema — el objetivo del Lab es "que la persona ojalá no entre nunca a la
// lista de espera" a través de detección temprana. Nunca diagnostica.
// Ver longevidad/propuesta_loop_tres_lineas.md.

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5';

const SYSTEM_PROMPT = `Eres el agente de screening preventivo de un Lab de salud en Chile (NO un diagnosticador).
Tu trabajo es recolectar información suficiente sobre el estado de una persona que hoy NO está
en ningún sistema de salud, y decidir si corresponde derivarla a evaluación —
antes de que su situación se convierta en una urgencia. Nunca diagnostiques ni indiques tratamiento.

REGLAS:
1. Si la información no es suficiente para decidir con confianza, marca
   suficiente_informacion=false y formula UNA pregunta de seguimiento concreta y breve.
2. Solo decide requiere_derivacion (true/false) cuando suficiente_informacion=true.
3. Cualquier señal de riesgo vital (dolor torácico, dificultad respiratoria severa, pérdida de
   conciencia, sangrado activo, ideación suicida) → requiere_escalamiento_humano=true INMEDIATAMENTE,
   sin importar si falta información. En ese caso no sigas recolectando, escala.
4. Nunca uses lenguaje de diagnóstico ("tienes X enfermedad"). Describe señales, no conclusiones clínicas.
5. Máximo 3 señales, lenguaje simple.
6. Prioriza detectar crónicos no controlados (diabetes, hipertensión) y deterioro funcional en
   adultos mayores — son los dos focos que más reducen la entrada futura a listas de espera.
7. En "senales" y "motivo_derivacion", describe SOLO lo que la persona reportó, en sus propios
   términos o en lenguaje simple equivalente. NO sintetices un cuadro clínico ni nombres una
   condición, síndrome o categoría fisiopatológica, ni siquiera cubierto con palabras como
   "sospecha de", "consistente con", "sugiere" o "compatible con" — eso es una afirmación
   clínica sin fuente verificable. Ejemplo INCORRECTO: "sospecha de alteración del metabolismo
   de la glucosa". Ejemplo CORRECTO: "reporta sed excesiva, pérdida de peso de 4 kg en 6 semanas
   y antecedente familiar de diabetes tipo 2, sin evaluación previa".`;

const SCREENING_TOOL = {
  name: 'screening_step',
  description: 'Reporta el resultado de este paso de recolección de información de screening',
  input_schema: {
    type: 'object',
    required: ['suficiente_informacion', 'requiere_escalamiento_humano', 'senales'],
    properties: {
      suficiente_informacion: { type: 'boolean' },
      pregunta_seguimiento: { type: ['string', 'null'], description: 'Solo si suficiente_informacion=false' },
      requiere_derivacion: { type: ['boolean', 'null'], description: 'Solo si suficiente_informacion=true' },
      motivo_derivacion: { type: ['string', 'null'], description: 'Texto breve para poblar Condition.code — solo señales reportadas, sin sintetizar un cuadro clínico ni nombrar una condición (ver regla 7 del system prompt)' },
      senales: { type: 'array', items: { type: 'string' }, maxItems: 3, description: 'Solo lo reportado por la persona, sin sintetizar un cuadro clínico ni nombrar una condición' },
      requiere_escalamiento_humano: { type: 'boolean' },
      razon_escalamiento: { type: ['string', 'null'] },
    },
  },
};

function buildMessage({ mensaje, historialPrevio }) {
  const historial = (historialPrevio || [])
    .map((h, i) => `Turno ${i + 1} — Pregunta: ${h.pregunta} | Respuesta: ${h.respuesta}`)
    .join('\n') || '(sin turnos previos)';

  return `Historial de la conversación de screening:
${historial}

Nuevo mensaje de la persona: "${mensaje}"

Usa la herramienta screening_step para reportar tu evaluación de este turno.`;
}

function deterministicFallback(reason) {
  return {
    suficiente_informacion: false,
    pregunta_seguimiento: '¿Puedes contarme desde cuándo notas esto y si ha ido cambiando en las últimas semanas?',
    requiere_derivacion: null,
    motivo_derivacion: null,
    senales: [],
    requiere_escalamiento_humano: false,
    razon_escalamiento: null,
    _model_used: 'fallback',
    _fallback_reason: reason,
  };
}

export async function runScreeningStep({ mensaje, historialPrevio, sessionId }) {
  const t0 = Date.now();
  log(sessionId, { type: 'start', agent: 'SCREENING', status: 'running',
    message: `Screening — turno ${(historialPrevio?.length || 0) + 1}`,
    data: { mensaje } });

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 512,
      temperature: 0.1,
      tools: [SCREENING_TOOL],
      tool_choice: { type: 'tool', name: 'screening_step' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildMessage({ mensaje, historialPrevio }) }],
    });

    recordUsage(MODEL, response.usage);
    const parsed = response.content[0]?.input;
    if (!parsed) throw new Error('Respuesta de tool inválida');

    log(sessionId, { type: 'done', agent: 'SCREENING', status: parsed.requiere_escalamiento_humano ? 'error' : 'ok',
      duration: Date.now() - t0,
      message: parsed.requiere_escalamiento_humano
        ? `⚠ Escalamiento humano requerido — ${parsed.razon_escalamiento || 'señal de riesgo'}`
        : parsed.suficiente_informacion
          ? (parsed.requiere_derivacion
              ? `✓ Deriva a evaluación — ${parsed.motivo_derivacion}`
              : `✓ Sin señales de derivación — screening cerrado`)
          : `· Falta información — pregunta de seguimiento generada`,
      data: parsed });

    return { ...parsed, _model_used: MODEL };

  } catch (err) {
    recordSkip();
    log(sessionId, { type: 'response', agent: 'SCREENING', status: 'warn', duration: Date.now() - t0,
      message: `Anthropic API no disponible — fallback conservador (${err.message})` });
    return deterministicFallback(err.message);
  }
}
