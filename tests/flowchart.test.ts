import { describe, expect, it } from 'vitest';

import type {
  AssignOp,
  BinaryOp,
  Expr,
  FunctionDef,
  Param,
  Program,
  Statement,
  ValueType,
} from '@/lib/lang/ast';
import { buildFlowchart } from '@/lib/flowchart/build';
import type { Flowchart } from '@/lib/flowchart/types';

/* ------------------------------------------------------------------ */
/* AST builders                                                        */
/* ------------------------------------------------------------------ */

const num = (value: number, line = 1): Expr => ({ kind: 'number', value, line });
const str = (value: string, line = 1): Expr => ({ kind: 'string', value, line });
const variable = (name: string, line = 1): Expr => ({ kind: 'var', name, line });

const binary = (op: BinaryOp, left: Expr, right: Expr, line = 1): Expr => ({
  kind: 'binary',
  op,
  left,
  right,
  line,
});

const callExpr = (name: string, args: Expr[], line = 1): Expr => ({
  kind: 'call',
  name,
  args,
  line,
});

const declareStmt = (
  name: string,
  varType: ValueType,
  init: Expr | null,
  line = 1,
): Statement => ({ kind: 'declare', name, varType, init, line });

const assignStmt = (
  name: string,
  op: AssignOp,
  value: Expr,
  line = 1,
): Statement => ({
  kind: 'assign',
  target: { kind: 'variable', name },
  op,
  value,
  line,
});

const inputStmt = (name: string, line = 1): Statement => ({
  kind: 'input',
  name,
  prompt: null,
  inputType: 'number',
  line,
});

const outputStmt = (values: Expr[], line = 1): Statement => ({
  kind: 'output',
  values,
  line,
});

const ifStmt = (
  branches: Array<{ condition: Expr; body: Statement[] }>,
  elseBody: Statement[] | null = null,
  line = 1,
): Statement => ({ kind: 'if', branches, elseBody, line });

const whileStmt = (
  condition: Expr,
  body: Statement[],
  line = 1,
): Statement => ({ kind: 'while', condition, body, line });

const forRangeStmt = (
  loopVariable: string,
  start: Expr,
  end: Expr,
  inclusive: boolean,
  body: Statement[],
  line = 1,
): Statement => ({
  kind: 'forRange',
  variable: loopVariable,
  start,
  end,
  step: null,
  inclusive,
  body,
  line,
});

const returnStmt = (value: Expr | null, line = 1): Statement => ({
  kind: 'return',
  value,
  line,
});

const param = (name: string): Param => ({ name, type: 'number' });

const func = (
  name: string,
  params: Param[],
  body: Statement[],
  line = 1,
): FunctionDef => ({
  kind: 'function',
  name,
  params,
  returns: null,
  body,
  line,
});

const program = (
  body: Statement[],
  functions: FunctionDef[] = [],
): Program => ({ language: 'pseudocode', body, functions });

const sumProgram = program([
  inputStmt('a', 1),
  inputStmt('b', 2),
  declareStmt('sum', 'number', num(0), 3),
  assignStmt('sum', '=', binary('+', variable('a'), variable('b')), 4),
  outputStmt([variable('sum')], 5),
]);

/* ------------------------------------------------------------------ */
/* Invariants                                                          */
/* ------------------------------------------------------------------ */

function checkChart(chart: Flowchart): void {
  expect(chart.nodes.length).toBeGreaterThan(0);
  expect(chart.width).toBeGreaterThan(0);
  expect(chart.height).toBeGreaterThan(0);

  const ids = new Set<string>();
  for (const node of chart.nodes) {
    expect(ids.has(node.id)).toBe(false);
    ids.add(node.id);
    expect(typeof node.x).toBe('number');
    expect(typeof node.y).toBe('number');
    expect(node.width).toBeGreaterThan(0);
    expect(node.height).toBeGreaterThan(0);
    expect(node.x).toBeGreaterThanOrEqual(0);
    expect(node.y).toBeGreaterThanOrEqual(0);
    expect(node.x + node.width).toBeLessThanOrEqual(chart.width);
    expect(node.y + node.height).toBeLessThanOrEqual(chart.height);
    expect(node.label.length).toBeLessThanOrEqual(48);
    expect(node.line === null || node.line >= 1).toBe(true);
  }

  const edgeIds = new Set<string>();
  for (const edge of chart.edges) {
    expect(edgeIds.has(edge.id)).toBe(false);
    edgeIds.add(edge.id);
    expect(edge.id).toMatch(/^e\d+$/);
    expect(ids.has(edge.from)).toBe(true);
    expect(ids.has(edge.to)).toBe(true);
    expect(edge.label === null || edge.label.length <= 48).toBe(true);
  }

  expect(chart.nodes.filter((node) => node.kind === 'start')).toHaveLength(1);
  expect(chart.nodes.filter((node) => node.kind === 'end')).toHaveLength(1);
}

function nodeByKind(chart: Flowchart, kind: string) {
  return chart.nodes.filter((node) => node.kind === kind);
}

/* ------------------------------------------------------------------ */
/* Basics and layout determinism                                       */
/* ------------------------------------------------------------------ */

describe('buildFlowchart — layout', () => {
  it('lays out start, statements and end on the main spine', () => {
    const chart = buildFlowchart(sumProgram);
    checkChart(chart);

    const start = chart.nodes.find((node) => node.kind === 'start');
    const end = chart.nodes.find((node) => node.kind === 'end');
    expect(start?.y).toBe(40);
    expect(start?.x).toBe(250); // 140-wide node centred on x = 320
    expect(start!.x + start!.width / 2).toBe(320);
    expect(end?.y).toBeGreaterThan(start!.y);

    expect(chart.edges.some((edge) => edge.from === 'start')).toBe(true);
    expect(chart.edges.some((edge) => edge.to === 'end')).toBe(true);

    // Every statement produced a node.
    expect(nodeByKind(chart, 'io')).toHaveLength(3); // 2 inputs + 1 output
    expect(nodeByKind(chart, 'process')).toHaveLength(2); // declare + assign
    expect(chart.nodes.some((node) => node.label === 'sum = a + b')).toBe(true);
    expect(chart.nodes.some((node) => node.label === 'INPUT a')).toBe(true);
    expect(chart.nodes.some((node) => node.label === 'PRINT sum')).toBe(true);
  });

  it('is deterministic and gives every node an id, size and position', () => {
    const first = buildFlowchart(sumProgram);
    const second = buildFlowchart(sumProgram);

    expect(second).toEqual(first);
    checkChart(first);
    for (const node of first.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.width)).toBe(true);
      expect(Number.isFinite(node.height)).toBe(true);
    }
  });

  it('handles an empty program with start -> end', () => {
    const chart = buildFlowchart(program([]));
    checkChart(chart);

    expect(chart.nodes).toHaveLength(2);
    expect(chart.edges).toHaveLength(1);
    expect(chart.edges[0]).toMatchObject({
      from: 'start',
      to: 'end',
      label: null,
    });
  });

  it('keeps deeply nested branches inside the widened canvas', () => {
    const nested = program([
      ifStmt(
        [
          {
            condition: binary('>', variable('a'), num(0)),
            body: [
              ifStmt(
                [
                  {
                    condition: binary('>', variable('b'), num(0)),
                    body: [
                      ifStmt(
                        [
                          {
                            condition: binary('>', variable('c'), num(0)),
                            body: [outputStmt([str('deep')])],
                          },
                        ],
                        [outputStmt([str('other')])],
                      ),
                    ],
                  },
                ],
                [outputStmt([str('mid')])],
              ),
            ],
          },
        ],
        [outputStmt([str('none')])],
      ),
    ]);

    const chart = buildFlowchart(nested);
    checkChart(chart);
    expect(chart.width).toBeGreaterThan(0);
    expect(chart.edges.some((edge) => edge.back === true)).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Decisions                                                           */
/* ------------------------------------------------------------------ */

describe('buildFlowchart — if statements', () => {
  const conditional = program([
    inputStmt('x', 1),
    ifStmt(
      [
        {
          condition: binary('>', variable('x'), num(0)),
          body: [outputStmt([str('positive')], 3)],
        },
      ],
      [outputStmt([str('negative')], 5)],
      2,
    ),
  ]);

  it('creates a decision with Yes/No edges and a merge join', () => {
    const chart = buildFlowchart(conditional);
    checkChart(chart);

    const decisions = nodeByKind(chart, 'decision');
    expect(decisions).toHaveLength(1);
    expect(decisions[0].label).toBe('x > 0 ?');
    expect(decisions[0].line).toBe(2);

    const yes = chart.edges.find(
      (edge) => edge.from === decisions[0].id && edge.label === 'Yes',
    );
    const no = chart.edges.find(
      (edge) => edge.from === decisions[0].id && edge.label === 'No',
    );
    expect(yes).toBeDefined();
    expect(no).toBeDefined();

    const merge = nodeByKind(chart, 'merge');
    expect(merge).toHaveLength(1);
    expect(chart.edges.some((edge) => edge.to === merge[0].id)).toBe(true);

    const mergeIncoming = chart.edges.filter((edge) => edge.to === merge[0].id);
    expect(mergeIncoming).toHaveLength(2);
  });

  it('turns else-if chains into chained decisions sharing a merge', () => {
    const chained = program([
      inputStmt('x', 1),
      ifStmt(
        [
          {
            condition: binary('>', variable('x'), num(10)),
            body: [outputStmt([str('A')], 3)],
          },
          {
            condition: binary('>', variable('x'), num(5)),
            body: [outputStmt([str('B')], 5)],
          },
        ],
        [outputStmt([str('C')], 7)],
        2,
      ),
    ]);

    const chart = buildFlowchart(chained);
    checkChart(chart);

    const decisions = nodeByKind(chart, 'decision');
    expect(decisions.map((node) => node.label)).toEqual(['x > 10 ?', 'x > 5 ?']);

    const merges = nodeByKind(chart, 'merge');
    expect(merges).toHaveLength(1);
    expect(chart.edges.filter((edge) => edge.to === merges[0].id)).toHaveLength(3);
  });
});

/* ------------------------------------------------------------------ */
/* Loops                                                               */
/* ------------------------------------------------------------------ */

describe('buildFlowchart — loops', () => {
  it('draws a while condition with a back edge labelled loop and an exit', () => {
    const p = program([
      declareStmt('i', 'number', num(0), 1),
      whileStmt(
        binary('<', variable('i'), num(5)),
        [assignStmt('i', '=', binary('+', variable('i'), num(1)), 3)],
        2,
      ),
      outputStmt([variable('i')], 5),
    ]);

    const chart = buildFlowchart(p);
    checkChart(chart);

    const decision = nodeByKind(chart, 'decision')[0];
    expect(decision.label).toBe('i < 5 ?');

    const back = chart.edges.find(
      (edge) => edge.back === true && edge.to === decision.id,
    );
    expect(back).toBeDefined();
    expect(back?.label).toBe('loop');
    expect(back?.from).not.toBe(decision.id);

    const exit = chart.edges.find(
      (edge) => edge.from === decision.id && edge.label === 'No',
    );
    expect(exit).toBeDefined();
    expect(exit?.to).not.toBe(decision.id);
  });

  it('draws a forRange condition and loops back to it', () => {
    const p = program([
      forRangeStmt(
        'i',
        num(1),
        num(3),
        true,
        [outputStmt([variable('i')], 2)],
        1,
      ),
    ]);

    const chart = buildFlowchart(p);
    checkChart(chart);

    const decision = nodeByKind(chart, 'decision')[0];
    expect(decision.label).toBe('i <= 3 ?');
    expect(
      chart.edges.some(
        (edge) => edge.back === true && edge.to === decision.id && edge.label === 'loop',
      ),
    ).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Functions                                                           */
/* ------------------------------------------------------------------ */

describe('buildFlowchart — functions', () => {
  it('appends labelled function bodies after the main program', () => {
    const p = program(
      [outputStmt([callExpr('fact', [num(3)])], 1)],
      [
        func(
          'fact',
          [param('n')],
          [
            ifStmt(
              [
                {
                  condition: binary('<=', variable('n'), num(1)),
                  body: [returnStmt(num(1), 11)],
                },
              ],
              null,
              10,
            ),
            returnStmt(
              binary('*', variable('n'), callExpr('fact', [binary('-', variable('n'), num(1))])),
              12,
            ),
          ],
          9,
        ),
      ],
    );

    const chart = buildFlowchart(p);
    checkChart(chart);

    const functionNodes = nodeByKind(chart, 'function');
    expect(functionNodes).toHaveLength(1);
    expect(functionNodes[0].label).toBe('FUNCTION fact(n)');

    const endNode = chart.nodes.find((node) => node.kind === 'end');
    expect(
      chart.nodes.some((node) => node.kind === 'merge' && node.label === 'END fact'),
    ).toBe(true);
    expect(chart.edges.some((edge) => edge.to === endNode?.id)).toBe(true);
  });
});
