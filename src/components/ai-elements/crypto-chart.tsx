"use client";

import React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

// ── Price Sparkline (mini inline chart) ───────────────────────────

export function PriceSparkline({
  data,
  color = "var(--primary)",
  width = 120,
  height = 32,
}: {
  data: { value: number }[];
  color?: string;
  width?: number;
  height?: number;
}) {
  if (!data.length) return null;
  const values = data.map(d => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const normalized = values.map(v => 1 - (v - min) / range);

  const strokeW = 1.5;
  const padding = 2;
  const w = width - padding * 2;
  const h = height - padding * 2;
  const stepX = w / Math.max(normalized.length - 1, 1);
  const points = normalized.map((n, i) => `${padding + i * stepX},${padding + n * h}`);
  const pathD = `M${points.join(" L")}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0">
      <path d={pathD} fill="none" stroke={color} strokeWidth={strokeW} />
    </svg>
  );
}

// ── Mini trend bar (green/red 24h change bar) ────────────────────

export function ChangeBadge({ value }: { value: number }) {
  const isUp = value >= 0;
  const color = isUp ? "text-emerald-500" : "text-red-500";
  const arrow = isUp ? "↑" : "↓";
  const bg = isUp ? "bg-emerald-500/10 border-emerald-500/20" : "bg-red-500/10 border-red-500/20";
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-semibold border ${color} ${bg}`}
    >
      {arrow} {Math.abs(value).toFixed(2)}%
    </span>
  );
}

// ── Full-size price history chart ─────────────────────────────────

export function PriceHistoryChart({
  data,
  coinName,
  color = "var(--primary)",
}: {
  data: { date: string; close: number }[];
  coinName?: string;
  color?: string;
}) {
  if (!data.length) return null;

  const formatted = data.map(d => ({
    ...d,
    label: new Date(d.date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
  }));

  return (
    <div className="w-full min-w-0 h-48">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
          <defs>
            <linearGradient id={`grad-${coinName ?? "price"}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.3} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.4} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            width={45}
            tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : v.toFixed(0))}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "var(--popover-foreground)",
            }}
            itemStyle={{
              color: "var(--popover-foreground)",
            }}
            labelStyle={{
              color: "var(--popover-foreground)",
            }}
            formatter={(value: any) => [
              `$${value?.toLocaleString?.(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) ?? value}`,
              "Price",
            ]}
          />
          <Area
            type="monotone"
            dataKey="close"
            stroke={color}
            strokeWidth={2}
            fill={`url(#grad-${coinName ?? "price"})`}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Fear & Greed chart ────────────────────────────────────────────

export function FearGreedChart({ data }: { data: { date: string; value: number }[] }) {
  if (!data.length) return null;

  const formatted = data.map(d => ({
    ...d,
    label: new Date(d.date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    fill: d.value >= 50 ? "#10b981" : "#ef4444",
  }));

  return (
    <div className="w-full min-w-0 h-40">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={formatted} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.4} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 9, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 9, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            width={25}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "var(--popover-foreground)",
            }}
            itemStyle={{
              color: "var(--popover-foreground)",
            }}
            labelStyle={{
              color: "var(--popover-foreground)",
            }}
            formatter={(value: any) => [`${value}/100`, "Fear & Greed"]}
          />
          <Bar dataKey="value" fill="var(--primary)" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
