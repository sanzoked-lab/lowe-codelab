import type { Statement } from '@/lib/lang/ast';

export type FlowNodeKind =
  | 'start'
  | 'end'
  | 'process'
  | 'decision'
  | 'io'
  | 'function'
  | 'merge';

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  label: string;
  /** 1-based source line, when the node maps to code. */
  line: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Original statement for inspector panels. */
  statement?: Statement;
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label: string | null;
  /** True when the edge closes a loop (drawn dashed/curved). */
  back?: boolean;
}

export interface Flowchart {
  nodes: FlowNode[];
  edges: FlowEdge[];
  width: number;
  height: number;
}

export function emptyFlowchart(): Flowchart {
  return { nodes: [], edges: [], width: 0, height: 0 };
}
