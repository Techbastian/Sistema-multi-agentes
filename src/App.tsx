import React, { useState, useEffect, useRef } from 'react';
import { Send, User, Bot, Loader2, LogOut, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Message, AgentType, Participant } from './types';
import { orchestrate, agentResponse } from './services/gemini';
import { auth, db } from './firebase';
import { doc, getDoc, setDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';

const AGENT_COLORS: Record<AgentType, string> = {
  ORQUESTADOR: 'bg-indigo-600',
  AGENTE_REGISTRO: 'bg-emerald-600',
  AGENTE_FORMADOR: 'bg-amber-600',
  AGENTE_SEGUIMIENTO: 'bg-rose-600',
  AGENTE_COLOCACION: 'bg-cyan-600',
};

const AGENT_LABELS: Record<AgentType, string> = {
  ORQUESTADOR: 'Orquestador',
  AGENTE_REGISTRO: 'Registro',
  AGENTE_FORMADOR: 'Formación',
  AGENTE_SEGUIMIENTO: 'Seguimiento',
  AGENTE_COLOCACION: 'Colocación',
};

export default function App() {
  const [user, setUser] = useState(auth.currentUser);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentAgent, setCurrentAgent] = useState<AgentType>('ORQUESTADOR');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (u) => {
      setUser(u);
      if (u) {
        const docRef = doc(db, 'participants', u.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setParticipant(docSnap.data() as Participant);
        } else {
          // New participant
          const newParticipant: Participant = {
            uid: u.uid,
            name: u.displayName || 'Participante',
            email: u.email || '',
            status: 'registered',
            progress: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          await setDoc(docRef, newParticipant);
          setParticipant(newParticipant);
        }
      } else {
        setParticipant(null);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login error:', error);
    }
  };

  const handleLogout = () => signOut(auth);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !user || loading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      sender: 'user',
      agent: currentAgent,
      text: input,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      let responseText = '';
      let nextAgent = currentAgent;

      const history = messages.slice(-10).map(m => ({
        role: m.sender === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }]
      }));

      if (currentAgent === 'ORQUESTADOR') {
        const result = await orchestrate(input, history);
        responseText = result.response;
        nextAgent = result.nextAgent;
      } else {
        responseText = await agentResponse(currentAgent, input, participant, history) || '';
        // Logic to return to orchestrator if needed could go here
        // For now, stay in agent unless user asks to change or agent finishes
      }

      const agentMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'agent',
        agent: nextAgent,
        text: responseText,
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, agentMsg]);
      setCurrentAgent(nextAgent);

      // Persist interaction
      await addDoc(collection(db, 'interactions'), {
        participantId: user.uid,
        agent: nextAgent,
        message: input,
        response: responseText,
        timestamp: serverTimestamp(),
      });

    } catch (error) {
      console.error('Chat error:', error);
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'agent',
        agent: 'ORQUESTADOR',
        text: 'Lo siento, tuve un problema técnico. ¿Podemos intentar de nuevo?',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white rounded-3xl shadow-xl p-8 text-center border border-slate-100"
        >
          <div className="w-20 h-20 bg-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-indigo-200">
            <Bot className="text-white w-10 h-10" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2 tracking-tight">Trazabilidad AI</h1>
          <p className="text-slate-500 mb-8 leading-relaxed">
            Bienvenido al sistema de acompañamiento para tu crecimiento profesional. Inicia sesión para comenzar tu ruta.
          </p>
          <button
            onClick={handleLogin}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-4 px-6 rounded-2xl transition-all flex items-center justify-center gap-3 shadow-lg shadow-indigo-100 active:scale-95"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
            Ingresar con Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-80 bg-white border-r border-slate-200 flex flex-col">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-md">
              <Bot className="text-white w-6 h-6" />
            </div>
            <span className="font-bold text-slate-900 text-lg tracking-tight">Trazabilidad</span>
          </div>
          <button onClick={handleLogout} className="text-slate-400 hover:text-rose-500 transition-colors">
            <LogOut size={20} />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto">
          <div className="mb-8">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Tu Perfil</h3>
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
              <p className="font-semibold text-slate-900 truncate">{participant?.name}</p>
              <p className="text-sm text-slate-500 truncate">{participant?.email}</p>
              <div className="mt-4">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-500">Progreso</span>
                  <span className="font-bold text-indigo-600">{participant?.progress}%</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-1.5">
                  <div 
                    className="bg-indigo-600 h-1.5 rounded-full transition-all duration-500" 
                    style={{ width: `${participant?.progress}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Agentes Activos</h3>
            <div className="space-y-2">
              {(Object.keys(AGENT_LABELS) as AgentType[]).map((key) => (
                <div 
                  key={key}
                  className={`flex items-center gap-3 p-3 rounded-xl transition-all ${
                    currentAgent === key ? 'bg-indigo-50 border border-indigo-100' : 'opacity-50'
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${AGENT_COLORS[key]}`} />
                  <span className={`text-sm font-medium ${currentAgent === key ? 'text-indigo-900' : 'text-slate-600'}`}>
                    {AGENT_LABELS[key]}
                  </span>
                  {currentAgent === key && <ChevronRight size={14} className="ml-auto text-indigo-400" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col h-screen max-h-screen overflow-hidden">
        {/* Header */}
        <header className="bg-white border-b border-slate-100 p-4 flex items-center gap-4">
          <div className={`w-10 h-10 ${AGENT_COLORS[currentAgent]} rounded-full flex items-center justify-center shadow-lg shadow-indigo-100`}>
            <Bot className="text-white w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 leading-none">{AGENT_LABELS[currentAgent]}</h2>
            <p className="text-xs text-slate-500 mt-1">En línea • Responde al instante</p>
          </div>
        </header>

        {/* Messages */}
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6 scroll-smooth"
        >
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto opacity-40">
              <Bot size={48} className="mb-4 text-slate-300" />
              <p className="text-slate-500">
                ¡Hola! Soy tu Orquestador. ¿En qué etapa de tu proceso de empleabilidad te encuentras hoy?
              </p>
            </div>
          )}
          
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`flex gap-3 max-w-[85%] md:max-w-[70%] ${msg.sender === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center ${
                    msg.sender === 'user' ? 'bg-slate-200' : AGENT_COLORS[msg.agent]
                  }`}>
                    {msg.sender === 'user' ? <User size={16} className="text-slate-600" /> : <Bot size={16} className="text-white" />}
                  </div>
                  <div className={`p-4 rounded-2xl shadow-sm ${
                    msg.sender === 'user' 
                      ? 'bg-indigo-600 text-white rounded-tr-none' 
                      : 'bg-white border border-slate-100 text-slate-800 rounded-tl-none'
                  }`}>
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    <span className={`text-[10px] mt-2 block opacity-50 ${msg.sender === 'user' ? 'text-right' : ''}`}>
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {loading && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-100 p-4 rounded-2xl rounded-tl-none flex items-center gap-2">
                <Loader2 size={16} className="animate-spin text-indigo-600" />
                <span className="text-xs text-slate-400 font-medium">Escribiendo...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="p-4 md:p-6 bg-white border-t border-slate-100">
          <form 
            onSubmit={sendMessage}
            className="max-w-4xl mx-auto relative"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe tu mensaje aquí..."
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-4 pl-6 pr-16 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-slate-900 placeholder:text-slate-400"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="absolute right-2 top-2 bottom-2 w-12 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 text-white rounded-xl flex items-center justify-center transition-all active:scale-90"
            >
              <Send size={20} />
            </button>
          </form>
          <p className="text-[10px] text-center text-slate-400 mt-4 uppercase tracking-widest font-bold">
            Sistema de Trazabilidad • Startup de Empleabilidad
          </p>
        </div>
      </main>
    </div>
  );
}
