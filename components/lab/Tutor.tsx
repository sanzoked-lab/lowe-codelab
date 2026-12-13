'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot, Lightbulb, Loader2, ScanSearch, Send, Sparkles, Wand2 } from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import type { TutorReply } from '@/lib/ai/types';
import { explainProgram, reviewProgram, tutorReply } from '@/lib/ai/engine';
import { askRemote } from '@/lib/ai/remote';
import { useAppData } from '@/lib/data/store';
import { useToast } from '@/components/ui/Toast';

interface TutorProps {
  code: string;
  language: Language;
  selectedLine?: number | null;
  output?: string[];
  error?: string | null;
}

interface Message {
  id: number;
  role: 'user' | 'bot';
  text: string;
  source?: 'local' | 'remote';
  followUps?: string[];
}

const PRESETS = [
  { label: 'Explain', icon: Sparkles, prompt: 'Explain this program' },
  { label: 'Review', icon: ScanSearch, prompt: 'Review my code' },
  { label: 'Hint', icon: Lightbulb, prompt: 'Give me a hint' },
  { label: 'Quiz', icon: Wand2, prompt: 'Quiz me on this code' },
];

export function Tutor({ code, language, selectedLine, output, error }: TutorProps) {
  const data = useAppData();
  const toast = useToast();
  const remote = data.ai.remote;
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: 'bot',
      text: "I'm your CodeLab tutor. I won't hand you the answer straight away — I'll help you see what the code is doing. Ask me anything, or use a quick action below.",
      source: 'local',
      followUps: ['What does this program do?', 'Where should I start?', 'Explain the loop'],
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const counter = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [messages.length, busy]);

  const push = (message: Omit<Message, 'id'>) => {
    counter.current += 1;
    setMessages((current) => [...current, { ...message, id: counter.current }]);
  };

  const localReply = (question: string): TutorReply =>
    tutorReply(question, { source: code, language, selectedLine: selectedLine ?? undefined, output, error });

  const send = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setInput('');
    push({ role: 'user', text });
    setBusy(true);

    const contextLine = selectedLine ? `The learner selected line ${selectedLine}.` : '';
    const errorLine = error ? `The last run failed with: ${error}` : '';
    const outputLine = output && output.length > 0 ? `Output so far: ${output.join(' | ')}` : '';

    if (remote) {
      try {
        const answer = await askRemote(
          [
            {
              role: 'system',
              content:
                'You are Lowe CodeLab Tutor, a patient secondary-school programming teacher. Be concise (under 180 words), use plain language, never do the whole homework for the learner, and ask one guiding question. Use short paragraphs. The learner is working in ' +
                language +
                '.',
            },
            {
              role: 'user',
              content: `Question: ${text}\n${contextLine}\n${errorLine}\n${outputLine}\n\nCode:\n\`\`\`\n${code}\n\`\`\``,
            },
          ],
          remote,
        );
        push({
          role: 'bot',
          text: answer,
          source: 'remote',
          followUps: ['Explain this line', 'What should I try next?'],
        });
      } catch (remoteError) {
        const fallback = localReply(text);
        push({
          role: 'bot',
          text: `${fallback.text}\n\n(The remote model was unreachable — ${remoteError instanceof Error ? remoteError.message : 'connection failed'}. This answer came from the on-device tutor.)`,
          source: 'local',
          followUps: fallback.followUps,
        });
        toast({ title: 'Remote model unavailable', message: 'Answered with the on-device tutor.', tone: 'info' });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Local, deterministic tutoring.
    if (/review|check|feedback/i.test(text)) {
      const review = reviewProgram(code, language);
      const lines = review.findings.slice(0, 4).map((finding) => `• Line ${finding.line}: ${finding.message}`);
      push({
        role: 'bot',
        text: `Static review · ${review.score}/100 — ${review.verdict}\n\n${lines.join('\n') || 'No issues found.'}\n\nTry fixing the highest-severity item first.`,
        source: 'local',
        followUps: ['Explain my first bug', 'Give me a hint', 'How do I test this?'],
      });
      setBusy(false);
      return;
    }

    if (/explain|what does|how does|walk/i.test(text) && code.trim().length > 0) {
      const explanation = explainProgram(code, language);
      const steps = explanation.steps.slice(0, 6).map((step) => `${step.line}. ${step.text}`);
      push({
        role: 'bot',
        text: `${explanation.summary}\n\n${steps.join('\n')}\n\nTime: ${explanation.complexity.time} · Space: ${explanation.complexity.space}\n${explanation.complexity.note}`,
        source: 'local',
        followUps: ['Quiz me', 'What could go wrong?', 'Show a hint'],
      });
      setBusy(false);
      return;
    }

    const reply = localReply(text);
    push({ role: 'bot', text: reply.text, source: 'local', followUps: reply.followUps });
    setBusy(false);
  };

  return (
    <div className="ai-panel">
      <div className="ai-head">
        <div className="ai-orb">
          <Sparkles size={15} />
        </div>
        <div className="grow">
          <b>AI tutor</b>
          <span>{remote ? `Remote · ${remote.model}` : 'On-device · works offline'}</span>
        </div>
        <span className={`badge ${remote ? 'cyan' : 'violet'}`}>{remote ? 'MODEL' : 'LOCAL'}</span>
      </div>

      <div className="ai-messages">
        {messages.map((message) => (
          <div key={message.id} className={`ai-msg ${message.role}`}>
            {message.text}
            {message.role === 'bot' && message.source ? (
              <span className="meta">{message.source === 'remote' ? 'Remote model' : 'On-device tutor'}</span>
            ) : null}
          </div>
        ))}
        {busy ? (
          <div className="ai-msg bot" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Loader2 size={13} className="spin" /> Thinking…
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      {messages[messages.length - 1]?.followUps?.length ? (
        <div className="ai-followups">
          {messages[messages.length - 1].followUps?.map((followUp) => (
            <button key={followUp} type="button" onClick={() => void send(followUp)} disabled={busy}>
              {followUp}
            </button>
          ))}
        </div>
      ) : null}

      <div className="ai-actions">
        {PRESETS.map((preset) => {
          const Icon = preset.icon;
          return (
            <button
              key={preset.label}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void send(preset.prompt)}
              disabled={busy}
            >
              <Icon size={12} /> {preset.label}
            </button>
          );
        })}
      </div>

      <div className="ai-input">
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void send(input);
            }
          }}
          placeholder="Ask about your code…"
          aria-label="Ask the tutor"
        />
        <button
          type="button"
          className="btn btn-primary btn-icon"
          onClick={() => void send(input)}
          disabled={busy || !input.trim()}
          aria-label="Send question"
        >
          <Send size={15} />
        </button>
      </div>

      <div className="ai-disclaimer">
        <Bot size={10} style={{ display: 'inline', marginRight: 4 }} />
        AI can be wrong. Run the code and check the tests before trusting an answer.
      </div>
    </div>
  );
}
