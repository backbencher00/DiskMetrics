import { ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area } from 'recharts';

interface DataPoint {
  time: string;
  provisionedDisk: number;
  diskUtilization: number;
}

interface DiskChartProps {
  data: DataPoint[];
  title: string;
  tickFormatter?: (value: string) => string; // ← NEW
  tickInterval?: number;                      // ← NEW
}

export function DiskChart({ data, title, tickFormatter, tickInterval = 0 }: DiskChartProps) {
  return (
    <div className="w-full h-full">
      <h3 className="mb-4 text-center">{title}</h3>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <defs>
            <linearGradient id="colorUtilization" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#49BEFF" stopOpacity={0.12} />
              <stop offset="95%" stopColor="#49BEFF" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis
            dataKey="time"
            className="text-sm"
            tick={{ fill: 'currentColor' }}
            tickFormatter={tickFormatter}  // ← NEW: dynamic label format
            interval={tickInterval}         // ← NEW: smart tick spacing
          />
          <YAxis
            yAxisId="left"
            label={{ value: 'Provisioned Disk (GB)', angle: -90, position: 'insideLeft' }}
            className="text-sm"
            tick={{ fill: 'currentColor' }}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            label={{ value: 'Disk Utilization (%)', angle: 90, position: 'insideRight' }}
            className="text-sm"
            tick={{ fill: 'currentColor' }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              borderRadius: '8px'
            }}
            formatter={(value: number, name: string) => {
              if (name === 'Provisioned Disk') {
                return [`${value} GB`, name];
              }
              return [`${value}%`, name];
            }}
          />
          <Legend />
          <Area
            yAxisId="right"
            type="monotone"
            dataKey="diskUtilization"
            fill="url(#colorUtilization)"
            stroke="#49BEFF"
            strokeWidth={2}
            name="Disk Utilization"
          />
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="provisionedDisk"
            stroke="#8B5CF6"
            strokeWidth={2}
            dot={{ r: 3 }}
            name="Provisioned Disk"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}