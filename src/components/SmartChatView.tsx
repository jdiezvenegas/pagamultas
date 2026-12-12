import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import type { Expense, Group, Settlement } from '../types/finance';
import {
  calculateExpenseShares,
  calculateMemberBalances,
  getCurrentUserMember,
  getDirectPairwiseNet,
} from '../utils/calculations';
import { formatMoney } from '../utils/currency';
import { formatIntentFeedback, parseChatCommand } from '../utils/smartChatParser';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface SmartChatViewProps {
  group: Group;
  expenses: Expense[];
  settlements: Settlement[];
  viewerId: string;
  onAddExpense: (expense: Expense) => void;
  onAddSettlement: (settlement: Settlement) => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const SmartChatView: React.FC<SmartChatViewProps> = ({
  group,
  expenses,
  settlements,
  viewerId,
  onAddExpense,
  onAddSettlement,
}) => {
  const currentUser =
    group.members.find((m) => m.id === viewerId) ?? getCurrentUserMember(group)!;
  const friendA = group.members.find((m) => m.id !== currentUser.id)?.name ?? 'Amigo1';
  const friendB =
    group.members.filter((m) => m.id !== currentUser.id)[1]?.name ?? friendA;

  const EXAMPLE_COMMANDS = [
    `Pagué 40€ en bares con ${friendA}`,
    `Bizum recibido de ${friendA} 15€`,
    `${friendA} pagó 24€ por ${friendB} en transporte`,
    `¿Cuánto me debe ${friendA}?`,
  ];

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg-welcome',
      sender: 'assistant',
      text: `Asistente de comandos rápidos (procesamiento local sin IA) activo para "${group.name}". Puedes dictar o escribir gastos, confirmar Bizums recibidos o preguntar cuánto te deben.`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const pushMessage = (sender: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender,
        text,
        timestamp: new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);
  };

  const executeCommand = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    pushMessage('user', trimmed);
    setInput('');

    const intent = parseChatCommand(trimmed, group, currentUser);

    if (intent.kind === 'add_expense') {
      const shares = calculateExpenseShares({
        totalAmount: intent.amount,
        splitMode: intent.splitMode,
        participantIds: intent.participantIds,
        paidById: intent.paidById,
      });
      onAddExpense({
        id: `exp-chat-${Date.now()}`,
        groupId: group.id,
        title: intent.title,
        amount: intent.amount,
        currency: group.currency,
        amountInGroupCurrency: intent.amount,
        category: intent.category,
        date: new Date().toISOString().slice(0, 10),
        paidById: intent.paidById,
        splitMode: intent.splitMode,
        participantIds: intent.participantIds,
        shares,
        notes: `Añadido desde comando rápido: "${trimmed}"`,
        createdAt: new Date().toISOString(),
      });
      pushMessage('assistant', formatIntentFeedback(intent, group));
      return;
    }

    if (intent.kind === 'add_settlement') {
      onAddSettlement({
        id: `stl-chat-${Date.now()}`,
        groupId: group.id,
        fromId: intent.fromId,
        toId: intent.toId,
        amount: intent.amount,
        currency: group.currency,
        method: intent.method,
        date: new Date().toISOString().slice(0, 10),
        note: `Confirmado en chat: "${trimmed}"`,
        createdAt: new Date().toISOString(),
      });
      pushMessage('assistant', formatIntentFeedback(intent, group));
      return;
    }

    if (intent.kind === 'query_balance') {
      const groupExpenses = expenses.filter((e) => e.groupId === group.id);
      const groupSettlements = settlements.filter((s) => s.groupId === group.id);

      if (intent.targetMemberId) {
        const target = group.members.find((m) => m.id === intent.targetMemberId);
        const direct = getDirectPairwiseNet(
          currentUser.id,
          intent.targetMemberId,
          group,
          groupExpenses,
          groupSettlements
        );
        if (direct > 0.01) {
          pushMessage(
            'assistant',
            `${target?.name} te debe ${formatMoney(direct, group.currency)} en "${group.name}".`
          );
        } else if (direct < -0.01) {
          pushMessage(
            'assistant',
            `Debes ${formatMoney(Math.abs(direct), group.currency)} a ${target?.name} en "${group.name}".`
          );
        } else {
          pushMessage(
            'assistant',
            `Tú y ${target?.name} estáis en paz (0,00 €) en "${group.name}".`
          );
        }
      } else {
        const balances = calculateMemberBalances(group, groupExpenses, groupSettlements);
        const mine = balances.find((b) => b.memberId === currentUser.id)?.net ?? 0;
        pushMessage(
          'assistant',
          `Tu saldo neto en "${group.name}" es ${mine >= 0 ? '+' : ''}${formatMoney(mine, group.currency)}.`
        );
      }
      return;
    }

    if (intent.kind === 'help') {
      pushMessage(
        'assistant',
        `Ejemplos válidos: "Pagué 35€ en bares con ${friendA}", "Bizum recibido de ${friendA} 15€", "${friendA} pagó 20€ por ${friendB}" o "¿Cuánto me debe ${friendA}?".`
      );
      return;
    }

    pushMessage(
      'assistant',
      `No reconocí el importe o comando. Prueba con algo como: "Pagué 30€ en bares con ${friendA}" o "Bizum recibido de ${friendA} 15€".`
    );
  };

  const handleToggleVoice = () => {
    setVoiceError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError('El dictado por voz no está disponible en este navegador. Puedes escribir texto natural.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'es-ES';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          executeCommand(transcript);
        }
      };
      rec.onerror = () => {
        setVoiceError('No se pudo captar el audio del micrófono.');
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setVoiceError('No fue posible iniciar el micrófono.');
      setListening(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Chat Rápido por Voz y Texto
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Interpreta órdenes en español al instante (100% local sin IA) para añadir gastos o confirmar Bizums en {group.name}.
        </p>
      </div>

      {/* Quick Suggestions */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Pruebas rápidas:</span>
        {EXAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => executeCommand(cmd)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 hover:border-teal-600 transition-colors"
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Chat Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[460px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${
                  msg.sender === 'user'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                <p>{msg.text}</p>
                <p
                  className={`text-[11px] mt-1 font-mono ${
                    msg.sender === 'user'
                      ? 'text-teal-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {msg.timestamp}
                </p>
              </div>
            </div>
          ))}
        </div>

        {voiceError && (
          <p role="alert" className="px-5 pb-2 text-xs text-rose-600 dark:text-rose-400">
            {voiceError}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeCommand(input);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
        >
          <button
            type="button"
            onClick={handleToggleVoice}
            aria-label={listening ? 'Detener dictado de voz' : 'Dictar comando por voz'}
            className={`p-2.5 rounded-lg border transition-colors ${
              listening
                ? 'bg-rose-600 border-rose-600 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            aria-label="Comando de gasto o Bizum"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Ej. "Pagué 36€ en supermercado con Laura" o "Bizum recibido de Ana 15€"'
            className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
          />

          <button
            type="submit"
            aria-label="Enviar comando"
            className="py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
};
