// Team payrolls as horizontal bars, each split into its players' salaries,
// against the minimum, cap, tax line and both aprons.
import { useState } from 'react';
import type { TeamRef } from '../api/types';
import type { PayrollPlayer } from '../lib/brefContracts';
import { capZone, LEVEL_LINES, money, ZONE_LABELS, type CapLevels } from '../lib/salaryCap';
import { useWidth } from './Charts';

export interface PayrollRow {
  team: TeamRef;
  /** Players with a salary this season, biggest first. */
  players: (PayrollPlayer & { salary: number })[];
  total: number;
}

/** Years left on a deal, counting this season. */
export const yearsLeft = (p: PayrollPlayer) => p.salaries.filter((v) => v != null).length;

export function payrollRows(teams: TeamRef[], payroll: Record<string, PayrollPlayer[]>): PayrollRow[] {
  return teams
    .map((team) => {
      const players = (payroll[team.id] ?? []).filter((p) => p.salaries[0]).map((p) => ({ ...p, salary: p.salaries[0]! })).sort((a, b) => b.salary - a.salary);
      return { team, players, total: players.reduce((a, p) => a + p.salary, 0) };
    })
    .sort((a, b) => b.total - a.total);
}

const ROW = 26;
const BAR = 16;
const LEFT = 52;
/** Room for the totals, in a column of their own so they never sit on a line. */
const RIGHT = 62;
const LABEL_ROW = 15;

/**
 * Which row (0 = nearest the bars) each line's label sits on, left to right.
 * A label ends at its own line, so it moves up a row past any earlier line it
 * would cover, and no label touches another label or line.
 */
export function labelRows(labels: { x: number; width: number }[]): number[] {
  const rows: number[] = [];
  labels.forEach((l, i) => {
    rows.push(Math.max(-1, ...rows.filter((_, j) => j < i && labels[j].x > l.x - l.width - 8)) + 1);
  });
  return rows;
}

export function PayrollChart({ rows, levels, onPick }: { rows: PayrollRow[]; levels: CapLevels; onPick?: (team: TeamRef) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<{ x: number; y: number; title: string; lines: string[] } | null>(null);
  const max = Math.max(levels.secondApron * 1.06, ...rows.map((r) => r.total * 1.02));
  const plotW = width - LEFT - RIGHT;
  const x = (v: number) => LEFT + (v / max) * plotW;
  const lines = LEVEL_LINES.map((l) => ({ ...l, text: `${l.label} ${money(levels[l.key], 0)}`, x: x(levels[l.key]) }));
  const at = labelRows(lines.map((l) => ({ x: l.x, width: l.text.length * 6.6 })));
  const TOP = (Math.max(...at) + 1) * LABEL_ROW + 10;
  const height = TOP + rows.length * ROW + 8;
  const show = (e: React.MouseEvent, title: string, lines: string[]) => {
    const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, title, lines });
  };

  return (
    <div className="chart payroll-chart" ref={ref} onMouseLeave={() => setTip(null)}>
      <svg width={width} height={height} role="img" aria-label={`Team payrolls against the ${levels.season - 1}-${String(levels.season).slice(2)} cap, tax line and aprons`}>
        {lines.map((l, i) => {
          const y = TOP - 8 - at[i] * LABEL_ROW;
          return (
            <g key={l.key}>
              <line x1={l.x} x2={l.x} y1={y - 9} y2={height - 6} className={l.key === 'cap' ? 'cap-line strong' : 'cap-line'} />
              <text x={l.x - 5} y={y} textAnchor="end" className="cap-label">{l.text}</text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          const y = TOP + i * ROW + (ROW - BAR) / 2;
          let acc = 0;
          return (
            <g key={r.team.id} className={onPick ? 'payroll-row clickable' : 'payroll-row'} onClick={() => onPick?.(r.team)}>
              <text x={LEFT - 8} y={y + BAR / 2 + 4} textAnchor="end" className="payroll-team">{r.team.abbr}</text>
              {r.players.map((p) => {
                const x0 = x(acc);
                acc += p.salary;
                const w = Math.max(0, x(acc) - x0 - 2);
                return (
                  <rect
                    key={p.bref}
                    x={x0}
                    y={y}
                    width={w}
                    height={BAR}
                    rx={w > 6 ? 3 : 0}
                    className="payroll-seg"
                    onMouseMove={(e) => show(e, p.name, [`${money(p.salary)}, ${((p.salary / levels.cap) * 100).toFixed(1)}% of the cap`, `${r.team.abbr}, ${yearsLeft(p)} season${yearsLeft(p) === 1 ? '' : 's'} left`])}
                  />
                );
              })}
              <text
                x={width - 2}
                y={y + BAR / 2 + 4}
                textAnchor="end"
                className="payroll-total"
                onMouseMove={(e) => show(e, r.team.name, [money(r.total), ZONE_LABELS[capZone(r.total, levels)]])}
              >
                {money(r.total)}
              </text>
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="tooltip" style={{ left: Math.min(tip.x + 12, width - 190), top: tip.y + 14 }}>
          <b>{tip.title}</b>
          {tip.lines.map((l) => (
            <div key={l} className="muted">{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}
