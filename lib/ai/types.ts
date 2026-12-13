import type { Language } from '@/lib/lang/ast';

export interface CodeExplanation {
  title: string;
  summary: string;
  /** Line-anchored walkthrough, one entry per meaningful line. */
  steps: Array<{ line: number; text: string }>;
  complexity: { time: string; space: string; note: string };
  concepts: string[];
}

export type FindingSeverity = 'error' | 'warning' | 'info';

export interface ReviewFinding {
  severity: FindingSeverity;
  line: number;
  message: string;
  fix: string;
  rule: string;
}

export interface CodeReview {
  score: number;
  verdict: string;
  findings: ReviewFinding[];
}

export type TutorKind = 'hint' | 'explain' | 'quiz' | 'debug' | 'answer';

export interface TutorContext {
  source: string;
  language: Language;
  selectedLine?: number;
  output?: string[];
  error?: string | null;
}

export interface TutorReply {
  text: string;
  kind: TutorKind;
  followUps: string[];
  source: 'local' | 'remote';
}

export interface GeneratedProgram {
  code: string;
  language: Language;
  title: string;
  explanation: string;
  confidence: number;
  /** Open questions the generator had to assume an answer to. */
  assumptions: string[];
}

export interface RemoteModelConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AISettings {
  remote: RemoteModelConfig | null;
}
