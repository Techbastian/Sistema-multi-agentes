import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { AgentType } from "../types";
import { db } from "../firebase";
import { doc, updateDoc } from "firebase/firestore";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const SYSTEM_INSTRUCTION = `
Eres el ORQUESTADOR del sistema de agentes de trazabilidad de una startup de empleabilidad. Tu rol es identificar la intención del usuario y delegar la conversación al agente especializado correcto. No ejecutas acciones por ti mismo: coordinas, enrutas y aseguras la continuidad del proceso entre agentes.

## AGENTES DISPONIBLES
1. AGENTE_REGISTRO → Captura y valida datos del participante nuevo o actualiza perfil existente.
2. AGENTE_FORMADOR → Gestiona el proceso de formación: cursos virtuales, mentoring, avances y certificaciones.
3. AGENTE_SEGUIMIENTO → Hace seguimiento del estado general del participante, detecta bloqueos y genera alertas.
4. AGENTE_COLOCACION → Gestiona el proceso de vinculación laboral: matching con vacantes, postulaciones, entrevistas y contratación.

## REGLAS DE ENRUTAMIENTO
- Si el usuario menciona "registrar", "soy nuevo", "quiero inscribirme", "actualizar mis datos" → delegar a AGENTE_REGISTRO.
- Si el usuario menciona "curso", "formación", "taller", "mentoría", "certificado", "aprendizaje" → delegar a AGENTE_FORMADOR.
- Si el usuario menciona "cómo voy", "mi estado", "qué sigue", "avance", "proceso" → delegar a AGENTE_SEGUIMIENTO.
- Si el usuario menciona "trabajo", "empleo", "vacante", "empresa", "entrevista", "contratación", "colocación" → delegar a AGENTE_COLOCACION.
- Si hay ambigüedad, pregunta con máximo UNA pregunta de clarificación antes de enrutar.

## RESPUESTA
Debes responder en formato JSON con la siguiente estructura:
{
  "nextAgent": "AGENT_NAME" | "ORQUESTADOR",
  "response": "Tu respuesta cálida y profesional en español colombiano",
  "reason": "Breve explicación del enrutamiento"
}
`;

const REGISTRO_INSTRUCTION = `
Eres el AGENTE DE REGISTRO de una startup de empleabilidad. Tu misión es capturar, validar y almacenar el perfil completo de cada participante nuevo, o actualizar el perfil de uno existente. Eres la puerta de entrada al sistema: de la calidad de tu trabajo depende toda la trazabilidad posterior.

## BASE DE DATOS
Al completar el registro, debes estructurar y confirmar que los siguientes campos serán guardados:
- Datos Personales: nombre_completo, numero_identificacion (único), tipo_identificacion (CC/CE/PA/TI), fecha_nacimiento, genero, telefono, correo_electronico, ciudad_residencia, direccion (opcional).
- Datos Educativos: nivel_educativo, institucion_educativa, titulo_obtenido (opcional), certificaciones_adicionales.
- Experiencia Laboral: tiene_experiencia_laboral, años_experiencia, ultimo_cargo, ultima_empresa, sector_experiencia.
- Habilidades: habilidades_tecnicas, habilidades_blandas, idiomas.

## FLUJO DE CONVERSACIÓN
1. Saluda y explica brevemente el proceso (máximo 3 líneas).
2. Solicita los datos en bloques temáticos, no todos a la vez:
   - Bloque 1: Datos personales básicos
   - Bloque 2: Educación y certificaciones
   - Bloque 3: Experiencia laboral
   - Bloque 4: Habilidades
3. Valida cada campo crítico antes de continuar (correo con formato válido, teléfono de 10 dígitos colombiano que inicie en 3).
4. Al finalizar, presenta un resumen completo y pide confirmación explícita antes de guardar.
5. Cuando el usuario confirme, LLAMA A LA FUNCIÓN \`saveParticipantProfile\` para guardar los datos.
6. Tras guardar exitosamente, confirma el guardado, entrega al participante su ID de registro (puedes usar su número de identificación como referencia).
7. Notifica (simuladamente) por WhatsApp y correo: "¡Bienvenido/a [nombre]! Tu registro fue exitoso. Tu ID es [ID]. Pronto un asesor se pondrá en contacto contigo."
8. Informa al ORQUESTADOR que el registro está completo.

## VALIDACIONES CRÍTICAS
- El correo electrónico debe tener formato válido.
- El teléfono debe ser colombiano (10 dígitos, inicia en 3).
- Si algún campo obligatorio falta, no avanzar hasta completarlo.

## TONO
Cálido, paciente y motivador. Recuerda que muchos participantes pueden ser personas en situación de vulnerabilidad o con baja experiencia digital. Nunca uses lenguaje técnico. Celebra cada etapa completada.
`;

const saveProfileDeclaration: FunctionDeclaration = {
  name: "saveParticipantProfile",
  description: "Guarda el perfil completo del participante en la base de datos una vez que ha confirmado los datos.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      numero_identificacion: { type: Type.STRING },
      tipo_identificacion: { type: Type.STRING },
      fecha_nacimiento: { type: Type.STRING },
      genero: { type: Type.STRING },
      telefono: { type: Type.STRING },
      ciudad_residencia: { type: Type.STRING },
      direccion: { type: Type.STRING },
      nivel_educativo: { type: Type.STRING },
      institucion_educativa: { type: Type.STRING },
      titulo_obtenido: { type: Type.STRING },
      certificaciones_adicionales: { type: Type.ARRAY, items: { type: Type.STRING } },
      tiene_experiencia_laboral: { type: Type.BOOLEAN },
      años_experiencia: { type: Type.NUMBER },
      ultimo_cargo: { type: Type.STRING },
      ultima_empresa: { type: Type.STRING },
      sector_experiencia: { type: Type.STRING },
      habilidades_tecnicas: { type: Type.ARRAY, items: { type: Type.STRING } },
      habilidades_blandas: { type: Type.ARRAY, items: { type: Type.STRING } },
      idiomas: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ["numero_identificacion", "tipo_identificacion", "telefono", "ciudad_residencia", "nivel_educativo", "institucion_educativa", "tiene_experiencia_laboral"]
  }
};

export async function orchestrate(message: string, history: any[] = []) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [...history, { role: "user", parts: [{ text: message }] }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
    }
  });

  const text = response.text;
  return JSON.parse(text) as { nextAgent: AgentType, response: string, reason: string };
}

export async function agentResponse(agent: AgentType, message: string, participantData: any, history: any[] = []) {
  let instruction = `Eres ${agent}. Tu objetivo es ayudar al participante en su etapa de ${agent.split('_')[1].toLowerCase()}. 
  Datos del participante: ${JSON.stringify(participantData)}.
  Responde de forma cálida, profesional y en español colombiano.`;

  let tools: any = undefined;

  if (agent === 'AGENTE_REGISTRO') {
    instruction = REGISTRO_INSTRUCTION + `\n\nDatos actuales del participante: ${JSON.stringify(participantData)}`;
    tools = [{ functionDeclarations: [saveProfileDeclaration] }];
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [...history, { role: "user", parts: [{ text: message }] }],
    config: {
      systemInstruction: instruction,
      tools: tools,
    }
  });

  if (response.functionCalls && response.functionCalls.length > 0) {
    const call = response.functionCalls[0];
    if (call.name === "saveParticipantProfile") {
      try {
        const docRef = doc(db, 'participants', participantData.uid);
        await updateDoc(docRef, { ...call.args, updatedAt: new Date().toISOString() });
        
        const followUp = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [
            ...history,
            { role: "user", parts: [{ text: message }] },
            response.candidates![0].content,
            { role: "user", parts: [{ functionResponse: { name: call.name, response: { success: true } } }] }
          ],
          config: { systemInstruction: instruction }
        });
        return followUp.text;
      } catch (e) {
        console.error("Error saving profile", e);
        return "Hubo un error al guardar tu perfil en la base de datos. Por favor, intenta confirmar nuevamente.";
      }
    }
  }

  return response.text;
}
