import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function TrendChart({ data, names }: { data: { date: string; received: number; dispatched: number; produced: number }[]; names: [string, string, string] }) {
  const tick = { fill: 'currentColor', fontSize: 12 };
  return (
    <div className="h-64 w-full min-w-0 text-muted-foreground">
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.2} />
          <XAxis dataKey="date" tick={tick} tickFormatter={(d: string) => d.slice(5)} />
          <YAxis tick={tick} width={40} />
          <Tooltip contentStyle={{ color: '#111' }} />
          <Legend />
          <Bar dataKey="received" name={names[0]} fill="#2563eb" />
          <Bar dataKey="dispatched" name={names[1]} fill="#d97706" />
          <Bar dataKey="produced" name={names[2]} fill="#059669" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
