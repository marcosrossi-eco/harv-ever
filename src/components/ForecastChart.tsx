"use client";

import React from "react";
import { TimeSeriesPoint } from "@/types/harv-ever";

interface ForecastChartProps {
  series: TimeSeriesPoint[];
}

export function ForecastChart({ series }: ForecastChartProps) {
  if (series.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-sm text-slate-500 p-4 text-center">
        Sem série histórica suficiente para plotar o gráfico no filtro selecionado.
      </div>
    );
  }

  const width = 880;
  const height = 270;
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allValues = series.flatMap((pt) =>
    [pt.actualQty, pt.forecastQty].filter((v): v is number => v !== null)
  );
  const maxY = Math.max(10, ...allValues) * 1.15;

  const xPos = (idx: number) =>
    padL + (series.length <= 1 ? plotW / 2 : (idx / (series.length - 1)) * plotW);
  const yPos = (val: number) => padT + plotH - (val / maxY) * plotH;

  const actualPoints = series
    .map((pt, i) =>
      pt.actualQty !== null ? `${xPos(i).toFixed(1)},${yPos(pt.actualQty).toFixed(1)}` : null
    )
    .filter((v): v is string => v !== null);

  // Connect forecast line from last actual point for visual continuity
  const lastActualIdx = series.reduce(
    (acc, pt, idx) => (pt.actualQty !== null ? idx : acc),
    -1
  );
  const forecastCoords: string[] = [];
  if (lastActualIdx >= 0 && series[lastActualIdx].actualQty !== null) {
    forecastCoords.push(
      `${xPos(lastActualIdx).toFixed(1)},${yPos(series[lastActualIdx].actualQty!).toFixed(1)}`
    );
  }
  series.forEach((pt, i) => {
    if (pt.forecastQty !== null) {
      forecastCoords.push(`${xPos(i).toFixed(1)},${yPos(pt.forecastQty).toFixed(1)}`);
    }
  });

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxY * r));
  const labelIndices = [
    0,
    Math.floor(series.length / 3),
    Math.floor((series.length * 2) / 3),
    series.length - 1,
  ].filter((v, idx, arr) => arr.indexOf(v) === idx && series[v]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-blue-700 inline-block" />
          Vendas Históricas (pares/dia)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block" />
          Demanda Prevista (pares/dia)
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[520px] h-auto"
          role="img"
          aria-label="Gráfico de vendas históricas e demanda prevista"
        >
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {lastActualIdx >= 0 && (
            <line
              x1={xPos(lastActualIdx)}
              y1={padT}
              x2={xPos(lastActualIdx)}
              y2={padT + plotH}
              stroke="#94a3b8"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {actualPoints.length > 1 && (
            <polyline
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="2.4"
              points={actualPoints.join(" ")}
            />
          )}

          {forecastCoords.length > 1 && (
            <polyline
              fill="none"
              stroke="#059669"
              strokeWidth="2.4"
              strokeDasharray="6 4"
              points={forecastCoords.join(" ")}
            />
          )}

          {labelIndices.map((idx) => (
            <text
              key={idx}
              x={xPos(idx)}
              y={height - 10}
              textAnchor="middle"
              fontSize="11"
              fill="#475569"
            >
              {series[idx].date}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
