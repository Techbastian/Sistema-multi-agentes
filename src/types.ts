export type AgentType = 'ORQUESTADOR' | 'AGENTE_REGISTRO' | 'AGENTE_FORMADOR' | 'AGENTE_SEGUIMIENTO' | 'AGENTE_COLOCACION';

export interface Message {
  id: string;
  sender: 'user' | 'agent';
  agent: AgentType;
  text: string;
  timestamp: Date;
}

export interface Participant {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  status: 'registered' | 'training' | 'ready_for_work' | 'placed';
  progress: number;
  createdAt: string;
  updatedAt: string;
  numero_identificacion?: string;
  tipo_identificacion?: string;
  fecha_nacimiento?: string;
  genero?: string;
  ciudad_residencia?: string;
  direccion?: string;
  nivel_educativo?: string;
  institucion_educativa?: string;
  titulo_obtenido?: string;
  certificaciones_adicionales?: string[];
  tiene_experiencia_laboral?: boolean;
  años_experiencia?: number;
  ultimo_cargo?: string;
  ultima_empresa?: string;
  sector_experiencia?: string;
  habilidades_tecnicas?: string[];
  habilidades_blandas?: string[];
  idiomas?: string[];
  canal_entrada?: string;
  id_asesor_responsable?: string;
}
