import { describe, expect, it } from 'vitest';

import { tutorReply } from '@/lib/ai/engine';
import type { TutorContext } from '@/lib/ai/types';

const FACTORIAL: TutorContext = {
  language: 'pseudocode',
  source: [
    'START',
    '  INPUT n',
    '  result = 1',
    '  FOR i = 1 TO n',
    '    result = result * i',
    '  ENDFOR',
    '  PRINT result',
    'STOP',
  ].join('\n'),
};

describe('tutorReply', () => {
  it('gives a hint without handing over the factorial solution', () => {
    const reply = tutorReply('Can you give me a hint?', FACTORIAL);

    expect(reply.kind).toBe('hint');
    expect(reply.source).toBe('local');
    expect(reply.text.length).toBeGreaterThan(40);
    expect(reply.text).not.toContain('result = result * i');
    expect(reply.text).not.toMatch(/result\s*=\s*result\s*\*/);
    expect(reply.text).not.toMatch(/FOR\s+i\s*=\s*1\s+TO\s+n/i);
    expect(reply.followUps.length).toBeGreaterThanOrEqual(2);
    expect(reply.followUps.length).toBeLessThanOrEqual(4);
  });

  it('point at the reported line when there is an error', () => {
    const context: TutorContext = {
      ...FACTORIAL,
      error: 'Line 5: division by zero while evaluating result',
    };
    const reply = tutorReply('Why is this failing?', context);

    expect(reply.kind).toBe('debug');
    expect(reply.source).toBe('local');
    expect(reply.text).toMatch(/line\s*5/i);
    expect(reply.text.toLowerCase()).toMatch(/division|zero/);
    expect(reply.text).not.toMatch(/\bI (ran|executed)\b/i);
    expect(reply.followUps.length).toBeGreaterThanOrEqual(2);
  });

  it('explains a selected line and its role', () => {
    const context: TutorContext = {
      language: 'pseudocode',
      source: 'START\nINPUT n\nPRINT n\nSTOP',
      selectedLine: 3,
    };
    const reply = tutorReply('What does this line do?', context);

    expect(reply.kind).toBe('explain');
    expect(reply.text).toMatch(/line\s*3/i);
    expect(reply.text).toMatch(/displays/i);
    expect(reply.source).toBe('local');
  });

  it('turns quiz intent into a predict-the-output question', () => {
    const context: TutorContext = {
      language: 'python',
      source: 'x = 3 + 4\nprint(x)',
    };
    const reply = tutorReply('Quiz me on this code', context);

    expect(reply.kind).toBe('quiz');
    expect(reply.text).toContain('?');
    expect(reply.source).toBe('local');
    expect(reply.followUps.length).toBeGreaterThanOrEqual(2);
  });

  it('returns a helpful greeting when the question is empty', () => {
    const reply = tutorReply('', { language: 'pseudocode', source: '' });

    expect(reply.kind).toBe('answer');
    expect(reply.text.length).toBeGreaterThan(40);
    expect(reply.followUps.length).toBeGreaterThanOrEqual(2);
    expect(reply.source).toBe('local');
  });

  it('reasons about the code when asked why an output appeared', () => {
    const context: TutorContext = {
      language: 'python',
      source: 'a = 2\nb = 3\nprint(a + b)',
      output: ['5'],
    };
    const reply = tutorReply('Why does it print 5?', context);

    expect(reply.kind).toBe('debug');
    expect(reply.text).toContain('5');
    expect(reply.text.toLowerCase()).toMatch(/printed/);
    expect(reply.text).not.toMatch(/\bI (ran|executed)\b/i);
  });

  it('surfaces an error even when the question is a general request for help', () => {
    const reply = tutorReply('help', {
      ...FACTORIAL,
      error: 'Line 4: undefined variable total',
    });

    expect(reply.kind).toBe('debug');
    expect(reply.text).toMatch(/line\s*4/i);
    expect(reply.text.toLowerCase()).toMatch(/variable|value/);
  });

  it('answers a concept question when the editor is empty', () => {
    const reply = tutorReply('What is a loop?', { language: 'pseudocode', source: '' });

    expect(reply.kind).toBe('answer');
    expect(reply.text.toLowerCase()).toMatch(/repeat/);
    expect(reply.followUps.length).toBeGreaterThanOrEqual(2);
  });

  it('never claims to have executed the code', () => {
    const questions = ['explain this', 'give me a hint', 'quiz me', 'why is the output wrong?'];
    for (const question of questions) {
      const reply = tutorReply(question, FACTORIAL);
      expect(reply.text).not.toMatch(/\bI (ran|executed|compiled)\b/i);
      expect(reply.source).toBe('local');
    }
  });

  it('handles an empty editor gracefully', () => {
    const reply = tutorReply('Give me a hint', { language: 'python', source: '' });
    expect(reply.kind).toBe('hint');
    expect(reply.text.toLowerCase()).toMatch(/empty|first step/);
    expect(reply.source).toBe('local');
  });
});
