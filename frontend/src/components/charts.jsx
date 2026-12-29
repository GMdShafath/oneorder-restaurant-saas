// Single-series charts: one validated hue, thin rounded bars, recessive grid,
// hover tooltip, and a table view for every chart.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Empty, Table } from './ui';

const BLUE = '#257de0'; // validated categorical slot 1

export default function ChartCard({ title, data, x, y, yLabel, format = (v) => v, tickFormat = (v) => v, height = 260, controls }) {
  const [table, setTable] = useState(false);
  return (
    <Card title={title} actions={<>{controls}{data.length > 0 && <button className="text-xs font-medium text-brand-700" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button>}</>}>
      {!data.length ? <Empty title="No data for this period" /> : table ? (
        <div className="max-h-72 overflow-y-auto">
          <Table rows={data} keyOf={(r) => r[x]} columns={[[title.split(' by ')[1] || 'Label', (r) => tickFormat(r[x])], [yLabel, (r) => format(r[y]), 'tabular-nums']]} />
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#eef0f4" strokeDasharray="3 3" />
            <XAxis dataKey={x} tickFormatter={tickFormat} tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} minTickGap={12} />
            <YAxis width={52} tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} formatter={(v) => [format(v), yLabel]} labelFormatter={tickFormat} contentStyle={{ borderRadius: 8, borderColor: '#e2e8f0', fontSize: 13 }} />
            <Bar dataKey={y} fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}
