/**
 * Lowe CodeLab — deterministic flowchart construction.
 *
 * The builder walks `Program.body` and the function bodies, producing an
 * abstract control-flow graph first, then a layered top-down layout. Layout is
 * fully deterministic: the same program always yields the same chart.
 */

import type {
  BinaryOp,
  Expr,
  Program,
  Statement,
} from '@/lib/lang/ast';
import type {
  Flowchart,
  FlowEdge,
  FlowNode,
  FlowNodeKind,
} from './types';

/* ------------------------------------------------------------------ */
/* Layout constants                                                    */
/* ------------------------------------------------------------------ */

const SPINE_X = 320;
const BRANCH_OFFSET = 170;
/** Nominal column width; branch offsets stay within one column on each side. */
const COLUMN_WIDTH = 260;
const VERTICAL_GAP = 48;
const START_Y = 40;
const PADDING = 60;
const MAX_LABEL = 48;
const MIN_LEFT = 30;

const NODE_WIDTH: Record<FlowNodeKind, number> = {
  start: 140,
  end: 140,
  process: 180,
  io: 180,
  decision: 200,
  merge: 140,
  function: 200,
};

const NODE_HEIGHT: Record<FlowNodeKind, number> = {
  start: 48,
  end: 48,
  process: 56,
  io: 56,
  decision: 88,
  merge: 56,
  function: 56,
};

/* ------------------------------------------------------------------ */
/* Expression rendering                                                */
/* ------------------------------------------------------------------ */

const BINARY_PRECEDENCE: Record<BinaryOp, number> = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};

function renderExpr(expr: Expr, parentPrecedence = 0): string {
  switch (expr.kind) {
    case 'number':
      return String(expr.value);
    case 'string':
      return JSON.stringify(expr.value);
    case 'bool':
      return expr.value ? 'true' : 'false';
    case 'var':
      return expr.name;
    case 'binary': {
      const precedence = BINARY_PRECEDENCE[expr.op];
      const left = renderExpr(expr.left, precedence);
      const right = renderExpr(expr.right, precedence + 1);
      const text = `${left} ${expr.op} ${right}`;
      return precedence < parentPrecedence ? `(${text})` : text;
    }
    case 'unary': {
      const text = `${expr.op}${renderExpr(expr.operand, 7)}`;
      return parentPrecedence > 7 ? `(${text})` : text;
    }
    case 'call':
      return `${expr.name}(${expr.args.map((arg) => renderExpr(arg)).join(', ')})`;
    case 'index':
      return `${expr.name}[${renderExpr(expr.index)}]`;
    case 'array':
      return `[${expr.elements.map((element) => renderExpr(element)).join(', ')}]`;
  }
}

function renderTarget(
  target:
    | { kind: 'variable'; name: string }
    | { kind: 'index'; name: string; index: Expr },
): string {
  if (target.kind === 'variable') return target.name;
  return `${target.name}[${renderExpr(target.index)}]`;
}

function clip(text: string): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= MAX_LABEL) return singleLine;
  return `${singleLine.slice(0, MAX_LABEL - 1)}…`;
}

function literalNumber(expr: Expr | null): number | null {
  if (expr === null) return null;
  if (expr.kind === 'number') return expr.value;
  if (expr.kind === 'unary' && expr.op === '-' && expr.operand.kind === 'number') {
    return -expr.operand.value;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Labels                                                              */
/* ------------------------------------------------------------------ */

function labelForStatement(statement: Statement): string {
  switch (statement.kind) {
    case 'declare':
      return statement.init
        ? `${statement.name} = ${renderExpr(statement.init)}`
        : `DECLARE ${statement.name}`;
    case 'assign':
      return `${renderTarget(statement.target)} ${statement.op} ${renderExpr(statement.value)}`;
    case 'input':
      return `INPUT ${statement.name}`;
    case 'output':
      return statement.values.length > 0
        ? `PRINT ${statement.values.map((value) => renderExpr(value)).join(', ')}`
        : 'PRINT';
    case 'return':
      return statement.value
        ? `RETURN ${renderExpr(statement.value)}`
        : 'RETURN';
    case 'break':
      return 'BREAK';
    case 'continue':
      return 'CONTINUE';
    case 'expr':
      return renderExpr(statement.expr);
    case 'if':
      return 'IF';
    case 'while':
      return 'WHILE';
    case 'forRange':
      return 'FOR';
    case 'forC':
      return 'FOR';
  }
}

function forRangeConditionLabel(statement: Statement & { kind: 'forRange' }): string {
  const step = literalNumber(statement.step);
  const descending = step !== null && step < 0;
  const operator = descending
    ? statement.inclusive
      ? '>='
      : '>'
    : statement.inclusive
      ? '<='
      : '<';
  return clip(`${statement.variable} ${operator} ${renderExpr(statement.end)} ?`);
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

interface RawNode {
  id: string;
  kind: FlowNodeKind;
  label: string;
  line: number | null;
  centerX: number;
  statement?: Statement;
}

interface RawEdge {
  from: string;
  to: string;
  label: string | null;
  back?: boolean;
}

interface Connector {
  from: string | null;
  label: string | null;
}

export function buildFlowchart(program: Program): Flowchart {
  const rawNodes: RawNode[] = [];
  const rawEdges: RawEdge[] = [];
  let nodeCounter = 0;

  function addNode(
    kind: FlowNodeKind,
    label: string,
    line: number | null,
    centerX: number,
    statement?: Statement,
  ): string {
    const id =
      kind === 'start'
        ? 'start'
        : kind === 'end'
          ? 'end'
          : `n${(nodeCounter += 1)}`;
    const node: RawNode = {
      id,
      kind,
      label: clip(label),
      line,
      centerX,
    };
    if (statement) node.statement = statement;
    rawNodes.push(node);
    return id;
  }

  function attach(connectors: Connector[], target: string): void {
    for (const connector of connectors) {
      if (connector.from === null) continue;
      rawEdges.push({
        from: connector.from,
        to: target,
        label: connector.label,
      });
    }
  }

  function buildSequence(
    statements: Statement[],
    incoming: Connector[],
    centerX: number,
  ): Connector[] {
    let pending = incoming;
    for (const statement of statements) {
      pending = buildStatement(statement, pending, centerX);
    }
    return pending;
  }

  function simpleNode(
    kind: FlowNodeKind,
    statement: Statement,
    incoming: Connector[],
    centerX: number,
  ): Connector[] {
    const id = addNode(kind, labelForStatement(statement), statement.line, centerX, statement);
    attach(incoming, id);
    return [{ from: id, label: null }];
  }

  function buildStatement(
    statement: Statement,
    incoming: Connector[],
    centerX: number,
  ): Connector[] {
    switch (statement.kind) {
      case 'declare':
      case 'assign':
      case 'return':
      case 'break':
      case 'continue':
      case 'expr':
        return simpleNode('process', statement, incoming, centerX);
      case 'input':
      case 'output':
        return simpleNode('io', statement, incoming, centerX);
      case 'if': {
        if (statement.branches.length === 0) {
          return statement.elseBody
            ? buildSequence(statement.elseBody, incoming, centerX)
            : incoming;
        }

        let pending = incoming;
        const exits: Connector[] = [];

        for (const branch of statement.branches) {
          const decision = addNode(
            'decision',
            `${renderExpr(branch.condition)} ?`,
            statement.line,
            centerX,
            statement,
          );
          attach(pending, decision);
          exits.push(
            ...buildSequence(
              branch.body,
              [{ from: decision, label: 'Yes' }],
              centerX - BRANCH_OFFSET,
            ),
          );
          pending = [{ from: decision, label: 'No' }];
        }

        if (statement.elseBody) {
          exits.push(
            ...buildSequence(
              statement.elseBody,
              pending,
              centerX + BRANCH_OFFSET,
            ),
          );
        } else {
          exits.push(...pending);
        }

        const merge = addNode('merge', 'merge', statement.line, centerX);
        attach(exits, merge);
        return [{ from: merge, label: null }];
      }
      case 'while': {
        const decision = addNode(
          'decision',
          `${renderExpr(statement.condition)} ?`,
          statement.line,
          centerX,
          statement,
        );
        attach(incoming, decision);

        const bodyExits = buildSequence(
          statement.body,
          [{ from: decision, label: 'Yes' }],
          centerX + BRANCH_OFFSET,
        );
        if (bodyExits.length === 0) {
          rawEdges.push({ from: decision, to: decision, label: 'loop', back: true });
        } else {
          for (const exit of bodyExits) {
            if (exit.from === null) continue;
            rawEdges.push({ from: exit.from, to: decision, label: 'loop', back: true });
          }
        }

        return [{ from: decision, label: 'No' }];
      }
      case 'forRange': {
        const decision = addNode(
          'decision',
          forRangeConditionLabel(statement),
          statement.line,
          centerX,
          statement,
        );
        attach(incoming, decision);

        const bodyExits = buildSequence(
          statement.body,
          [{ from: decision, label: 'Yes' }],
          centerX + BRANCH_OFFSET,
        );
        if (bodyExits.length === 0) {
          rawEdges.push({ from: decision, to: decision, label: 'loop', back: true });
        } else {
          for (const exit of bodyExits) {
            if (exit.from === null) continue;
            rawEdges.push({ from: exit.from, to: decision, label: 'loop', back: true });
          }
        }

        return [{ from: decision, label: 'No' }];
      }
      case 'forC': {
        let pending = incoming;
        if (statement.init) {
          pending = buildSequence([statement.init], pending, centerX);
        }

        const decision = addNode(
          'decision',
          statement.condition ? `${renderExpr(statement.condition)} ?` : 'loop ?',
          statement.line,
          centerX,
          statement,
        );
        attach(pending, decision);

        const bodyCenter = centerX + BRANCH_OFFSET;
        let tails = buildSequence(
          statement.body,
          [{ from: decision, label: 'Yes' }],
          bodyCenter,
        );
        if (statement.update) {
          tails = buildSequence([statement.update], tails, bodyCenter);
        }

        if (tails.length === 0) {
          rawEdges.push({ from: decision, to: decision, label: 'loop', back: true });
        } else {
          for (const tail of tails) {
            if (tail.from === null) continue;
            rawEdges.push({ from: tail.from, to: decision, label: 'loop', back: true });
          }
        }

        return [{ from: decision, label: 'No' }];
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Abstract graph                                                    */
  /* ---------------------------------------------------------------- */

  const start = addNode('start', 'START', null, SPINE_X);
  let pending: Connector[] = [{ from: start, label: null }];

  pending = buildSequence(program.body, pending, SPINE_X);

  for (const definition of program.functions) {
    const params = definition.params.map((param) => param.name).join(', ');
    const entry = addNode(
      'function',
      `FUNCTION ${definition.name}(${params})`,
      definition.line,
      SPINE_X,
    );
    attach(pending, entry);

    const bodyExits = buildSequence(
      definition.body,
      [{ from: entry, label: null }],
      SPINE_X,
    );
    const exit = addNode(
      'merge',
      `END ${definition.name}`,
      null,
      SPINE_X,
    );
    attach(bodyExits, exit);
    pending = [{ from: exit, label: null }];
  }

  const end = addNode('end', 'END', null, SPINE_X);
  attach(pending, end);

  /* ---------------------------------------------------------------- */
  /* Layered layout                                                    */
  /* ---------------------------------------------------------------- */

  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of rawNodes) {
    adjacency.set(node.id, []);
    indegree.set(node.id, 0);
  }
  for (const edge of rawEdges) {
    if (edge.back) continue;
    const outgoing = adjacency.get(edge.from);
    if (!outgoing || !indegree.has(edge.to)) continue;
    outgoing.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const node of rawNodes) {
    if ((indegree.get(node.id) ?? 0) === 0) queue.push(node.id);
  }

  const layer = new Map<string, number>();
  for (const id of queue) layer.set(id, 0);

  let head = 0;
  while (head < queue.length) {
    const id = queue[head];
    head += 1;
    const currentLayer = layer.get(id) ?? 0;
    for (const next of adjacency.get(id) ?? []) {
      layer.set(next, Math.max(layer.get(next) ?? 0, currentLayer + 1));
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  let highestLayer = 0;
  layer.forEach((value) => {
    highestLayer = Math.max(highestLayer, value);
  });
  for (const node of rawNodes) {
    if (!layer.has(node.id)) {
      highestLayer += 1;
      layer.set(node.id, highestLayer);
    }
  }

  const maxLayer = highestLayer;
  const layerNodes: string[][] = Array.from(
    { length: maxLayer + 1 },
    () => [],
  );
  for (const node of rawNodes) {
    const index = layer.get(node.id) ?? 0;
    (layerNodes[index] ??= []).push(node.id);
  }

  const layerHeights: number[] = Array.from({ length: maxLayer + 1 }, () => 0);
  for (const node of rawNodes) {
    const index = layer.get(node.id) ?? 0;
    layerHeights[index] = Math.max(
      layerHeights[index] ?? 0,
      NODE_HEIGHT[node.kind],
    );
  }

  const layerTop: number[] = [];
  let cursor = START_Y;
  for (let index = 0; index <= maxLayer; index += 1) {
    layerTop[index] = cursor;
    cursor += (layerHeights[index] ?? 0) + VERTICAL_GAP;
  }

  const positioned = rawNodes.map((node) => {
    const width = NODE_WIDTH[node.kind];
    const height = NODE_HEIGHT[node.kind];
    const index = layer.get(node.id) ?? 0;
    const tallest = layerHeights[index] ?? height;
    const top = layerTop[index] + (tallest - height) / 2;
    return {
      node,
      width,
      height,
      x: node.centerX - width / 2,
      y: top,
    };
  });

  let minLeft = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;
  let maxBottom = Number.NEGATIVE_INFINITY;
  for (const item of positioned) {
    minLeft = Math.min(minLeft, item.x);
    maxRight = Math.max(maxRight, item.x + item.width);
    maxBottom = Math.max(maxBottom, item.y + item.height);
  }

  const shiftX = minLeft < MIN_LEFT ? MIN_LEFT - minLeft : 0;

  const nodes: FlowNode[] = positioned.map((item) => {
    const flowNode: FlowNode = {
      id: item.node.id,
      kind: item.node.kind,
      label: item.node.label,
      line: item.node.line,
      x: item.x + shiftX,
      y: item.y,
      width: item.width,
      height: item.height,
    };
    if (item.node.statement) flowNode.statement = item.node.statement;
    return flowNode;
  });

  const edges: FlowEdge[] = rawEdges.map((edge, index) => {
    const flowEdge: FlowEdge = {
      id: `e${index + 1}`,
      from: edge.from,
      to: edge.to,
      label: edge.label,
    };
    if (edge.back) flowEdge.back = true;
    return flowEdge;
  });

  return {
    nodes,
    edges,
    width: Math.ceil(maxRight + shiftX + PADDING),
    height: Math.ceil(maxBottom + PADDING),
  };
}
