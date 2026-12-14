'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, Lightbulb, Loader2, ScanSearch, Send, Sparkles, Wand2 } from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import type { GeneratedProgram, TutorReply } from '@/lib/ai/types';
import { explainProgram, generateProgram, reviewProgram, tutorReply } from '@/lib/ai/engine';
import { askRemote } from '@/lib/ai/remote';
import { chatOnServer } from '@/lib/cloud/client';
import { useCloud } from '@/lib/cloud/store';
import { useAppData } from '@/lib/data/store';
import { useToast } from '@/components/ui/Toast';

interface TutorProps {
  code: string;
  language: Language;
  selectedLine?: number | null;
  output?: string[];
  error?: string | null;
  onUseCode?: (code: string, language: Language) => void;
}

interface Message {
  id: number;
  role: 'user' | 'bot';
  text: string;
  source?: 'local' | 'remote' | 'cloud';
  followUps?: string[];
}

const PRESETS = [
  { label: 'Explain', icon: Sparkles, prompt: 'Explain this program' },
  { label: 'Review', icon: ScanSearch, prompt: 'Review my code' },
  { label: 'Hint', icon: Lightbulb, prompt: 'Give me a hint' },
  { label: 'Quiz', icon: Wand2, prompt: 'Quiz me on this code' },
];

export function Tutor({ code, language, selectedLine, output, error, onUseCode }: TutorProps) {
  const data = useAppData();
  const cloud = useCloud();
  const toast = useToast();
  const remote = data.ai.remote;
  const cloudSession = cloud.status === 'connected' ? cloud.session : null;
  const classroomAI = Boolean(cloudSession && cloud.useServerAI);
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
  const [prompt, setPrompt] = useState('');
  const [generated, setGenerated] = useState<GeneratedProgram | null>(null);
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

  const buildFromPrompt = () => {
    const description = prompt.trim();
    if (!description) {
      toast({ title: 'Describe the program first', tone: 'info' });
      return;
    }
    try {
      setGenerated(generateProgram(description));
    } catch (error) {
      toast({
        title: 'Could not generate that program',
        message: error instanceof Error ? error.message : 'Try a different description.',
        tone: 'error',
      });
    }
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

    if (cloudSession && cloud.useServerAI) {
      try {
        const answer = await chatOnServer(cloudSession, [
          {
            role: 'system',
            content:
              'You are Lowe CodeLab Tutor, a patient secondary-school programming teacher. Be concise (under 180 words), use plain language, never do the whole homework for the learner, and ask one guiding question. The learner is working in ' +
              language +
              '.',
          },
          {
            role: 'user',
            content: `Question: ${text}\n${contextLine}\n${errorLine}\n${outputLine}\n\nCode:\n\`\`\`\n${code}\n\`\`\``,
          },
        ]);
        push({
          role: 'bot',
          text: answer.content,
          source: 'cloud',
          followUps: ['Explain this line', 'What should I try next?'],
        });
      } catch (cloudError) {
        const fallback = localReply(text);
        push({
          role: 'bot',
          text: `${fallback.text}\n\n(The classroom AI was unavailable — ${cloudError instanceof Error ? cloudError.message : 'connection failed'}. This answer came from the on-device tutor.)`,
          source: 'local',
          followUps: fallback.followUps,
        });
        toast({ title: 'Classroom AI unavailable', message: 'Answered with the on-device tutor.', tone: 'info' });
      } finally {
        setBusy(false);
      }
      return;
    }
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
          <span>
            {classroomAI
              ? 'Classroom AI · server-managed'
              : remote
                ? `Remote · ${remote.model}`
                : 'On-device · works offline'}
          </span>
        </div>
        <span className={`badge ${classroomAI || remote ? 'cyan' : 'violet'}`}>
          {classroomAI ? 'SERVER' : remote ? 'MODEL' : 'LOCAL'}
        </span>
      </div>

      <div className="ai-messages">
        {messages.map((message) => (
          <div key={message.id} className={`ai-msg ${message.role}`}>
            {message.text}
            {message.role === 'bot' && message.source ? (
              <span className="meta">
                {message.source === 'cloud'
                  ? 'Classroom AI'
                  : message.source === 'remote'
                    ? 'Remote model'
                    : 'On-device tutor'}
              </span>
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

      <div className="ai-generate">
        <div className="ai-generate-head">
          <Wand2 size={12} /> Build a program from a prompt
        </div>
        <div className="ai-generate-row">
          <input
            data-testid="ai-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                buildFromPrompt();
              }
            }}
            placeholder="e.g. factorial of a number"
            aria-label="Describe a program"
          />
          <button
            type="button"
            className="btn btn-soft btn-sm"
            data-testid="ai-generate"
            onClick={buildFromPrompt}
          >
            <Wand2 size={13} /> Generate
          </button>
        </div>
        {generated ? (
          <div className="ai-generate-result">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b>{generated.title}</b>
              <span className="badge violet">{Math.round(generated.confidence * 100)}%</span>
            </div>
            <p className="tiny" style={{ marginTop: 4 }}>
              {generated.explanation}
            </p>
            {generated.assumptions.length > 0 ? (
              <ul className="tiny">
                {generated.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            ) : null}
            <pre className="ai-generate-code">{generated.code}</pre>
            <div className="row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="ai-generate-use"
                onClick={() => {
                  onUseCode?.(generated.code, 'pseudocode');
                  toast({
                    title: 'Program loaded into the editor',
                    message: 'Review it, run it and convert it to any target.',
                    tone: 'success',
                  });
                }}
              >
                <ArrowRight size={13} /> Load into editor
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGenerated(null)}>
                Dismiss
              </button>
            </div>
          </div>
        ) : null}
      </div>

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




