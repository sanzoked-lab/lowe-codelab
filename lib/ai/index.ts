/**
 * Lowe CodeLab — AI engine public surface.
 *
 * The UI (and anything else in the app) imports only from here. Every function
 * is local and deterministic unless it is explicitly named "remote", and the
 * remote helpers never run without a saved configuration.
 */

export { explainProgram, reviewProgram, tutorReply, generateProgram } from './engine';
export { generateLessonOutline } from './lesson';
export { loadAISettings, saveAISettings, isRemoteConfigured, testRemote, askRemote } from './remote';

export type {
  AISettings,
  CodeExplanation,
  CodeReview,
  FindingSeverity,
  GeneratedProgram,
  RemoteModelConfig,
  ReviewFinding,
  TutorContext,
  TutorKind,
  TutorReply,
} from './types';
