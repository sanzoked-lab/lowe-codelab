'use client';

import { useMemo, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { Flowchart, FlowNode } from '@/lib/flowchart/types';

interface FlowchartViewProps {
  chart: Flowchart;
  autoFit?: boolean;
  highlightLine?: number | null;
  onSelectLine?: (line: number) => void;
  height?: number;
}

function wrapLabel(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function NodeShape({ node, active }: { node: FlowNode; active: boolean }) {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const maxChars = node.kind === 'decision' ? 18 : 24;
  const lines = wrapLabel(node.label, maxChars);
  const lineHeight = 13;
  const startY = cy - ((lines.length - 1) * lineHeight) / 2 + 4;

  return (
    <g className={`flow-node ${node.kind}${active ? ' active' : ''}`}>
      {node.kind === 'decision' ? (
        <polygon
          points={`${cx},${node.y} ${node.x + node.width},${cy} ${cx},${node.y + node.height} ${node.x},${cy}`}
        />
      ) : node.kind === 'io' ? (
        <polygon
          points={`${node.x + 14},${node.y} ${node.x + node.width},${node.y} ${node.x + node.width - 14},${
            node.y + node.height
          } ${node.x},${node.y + node.height}`}
        />
      ) : (
        <rect
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          rx={node.kind === 'start' || node.kind === 'end' ? node.height / 2 : 10}
        />
      )}
      {lines.map((line, index) => (
        <text
          key={index}
          x={cx}
          y={startY + index * lineHeight}
          textAnchor="middle"
          className="node-line"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export function FlowchartView({ chart, highlightLine, onSelectLine, height, autoFit = false }: FlowchartViewProps) {
  const [zoom, setZoom] = useState(() =>
    autoFit && height ? Math.min(1, Math.max(0.5, (height - 30) / Math.max(chart.height, 220))) : 1,
  );

  const edges = useMemo(
    () =>
      chart.edges
        .map((edge) => {
          const from = chart.nodes.find((node) => node.id === edge.from);
          const to = chart.nodes.find((node) => node.id === edge.to);
          if (!from || !to) return null;
          const sx = from.x + from.width / 2;
          const sy = from.y + from.height;
          const tx = to.x + to.width / 2;
          const ty = to.y;
          let path: string;
          if (edge.back) {
            const offset = Math.max(sx, tx) + 46;
            path = `M ${sx} ${sy} C ${offset} ${sy + 18}, ${offset} ${ty - 18}, ${tx} ${ty}`;
          } else if (ty <= sy) {
            path = `M ${sx} ${sy} C ${sx} ${sy + 26}, ${tx} ${ty - 26}, ${tx} ${ty}`;
          } else {
            const midY = sy + (ty - sy) / 2;
            path = `M ${sx} ${sy} L ${sx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
          }
          return { edge, from, to, path };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    [chart],
  );

  if (chart.nodes.length === 0) {
    return (
      <div className="empty" style={{ background: 'var(--surface-2)', borderRadius: 12 }}>
        <b>No flowchart yet</b>
        <p>Write pseudocode with IF, WHILE or FOR to see a diagram.</p>
      </div>
    );
  }

  const width = Math.max(chart.width, 320);
  const svgHeight = Math.max(chart.height, 220);

  return (
    <div>
      <div className="flow-toolbar">
        <span className="tiny">
          {chart.nodes.length} nodes · {chart.edges.length} edges
        </span>
        <div className="spacer" />
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={() => setZoom((value) => Math.max(0.5, value - 0.15))}
          aria-label="Zoom out"
        >
          <Minus size={14} />
        </button>
        <span className="tiny" style={{ width: 38, textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={() => setZoom((value) => Math.min(1.8, value + 0.15))}
          aria-label="Zoom in"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={() => setZoom(1)}
          aria-label="Reset zoom"
        >
          <Maximize2 size={14} />
        </button>
      </div>
      <div className="flow-wrap" style={height ? { maxHeight: height } : undefined}>
        <svg
          className="flow-svg"
          width={width * zoom}
          height={svgHeight * zoom}
          viewBox={`0 0 ${width} ${svgHeight}`}
          role="img"
          aria-label="Algorithm flowchart"
        >
          <defs>
            <marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="var(--faint)" />
            </marker>
          </defs>
          {edges.map(({ edge, path, to }) => (
            <g key={edge.id}>
              <path className={`flow-edge${edge.back ? ' back' : ''}`} d={path} markerEnd="url(#flow-arrow)" />
              {edge.label ? (
                <text
                  className="flow-edge-label"
                  x={to.x + to.width / 2 + 6}
                  y={to.y - 5}
                  textAnchor="start"
                >
                  {edge.label}
                </text>
              ) : null}
            </g>
          ))}
          {chart.nodes.map((node) => (
            <g
              key={node.id}
              onClick={() => {
                if (node.line && onSelectLine) onSelectLine(node.line);
              }}
              style={{ cursor: node.line && onSelectLine ? 'pointer' : 'default' }}
            >
              <NodeShape node={node} active={Boolean(highlightLine && node.line === highlightLine)} />
            </g>
          ))}
        </svg>
      </div>
      <div className="flow-legend">
        <span>
          <i className="legend-dot" style={{ background: 'var(--success)' }} /> Start / end
        </span>
        <span>
          <i className="legend-dot" style={{ background: 'var(--brand)' }} /> Input / output
        </span>
        <span>
          <i className="legend-dot" style={{ background: 'var(--brand-2)' }} /> Decision
        </span>
        <span>
          <i className="legend-dot" style={{ background: 'var(--border-strong)' }} /> Process
        </span>
      </div>
    </div>
  );
}

