import { ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area } from 'recharts';

interface DataPoint {
  time:            string;
  provisionedDisk: number;
  diskUtilization: number; // % — we convert to GB internally
}

interface DiskChartProps {
  data:          DataPoint[];
  title:         string;
  tickFormatter?: (value: string) => string;
  tickInterval?:  number;
}

export function DiskChart({ data, title, tickFormatter, tickInterval = 0 }: DiskChartProps) {

  // ── Convert % utilization → actual GB used ────────────────────────────────
  // This ensures usedGb can NEVER visually exceed provisionedDisk on the chart
  const enrichedData = data.map((p) => ({
    ...p,
    usedGb: parseFloat(((p.diskUtilization / 100) * p.provisionedDisk).toFixed(2)),
  }));

  return (
    <div className="w-full h-full">
      <h3 className="mb-4 text-center">{title}</h3>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={enrichedData}
          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
        >
          <defs>
            <linearGradient id="colorUsed" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#49BEFF" stopOpacity={0.15} />
              <stop offset="95%" stopColor="#49BEFF" stopOpacity={0}    />
            </linearGradient>
          </defs>

          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />

          <XAxis
            dataKey="time"
            className="text-sm"
            tick={{ fill: 'currentColor' }}
            tickFormatter={tickFormatter}
            interval={tickInterval}
          />

          {/* ── Single Y-axis in GB — both lines share same scale ── */}
          <YAxis
            yAxisId="gb"
            label={{ value: 'Disk (GB)', angle: -90, position: 'insideLeft' }}
            className="text-sm"
            tick={{ fill: 'currentColor' }}
            tickFormatter={(v) => `${v}G`}
          />

          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border:          '1px solid hsl(var(--border))',
              borderRadius:    '8px',
            }}
            formatter={(value: number, name: string) => {
              if (name === 'Provisioned Disk') return [`${value} GB`, name];
              if (name === 'Used Disk')        return [`${value} GB`, name];
              return [value, name];
            }}
          />

          <Legend />

          {/* ── Provisioned disk — solid line, no dots ── */}
          <Line
            yAxisId="gb"
            type="monotone"
            dataKey="provisionedDisk"
            stroke="#8B5CF6"
            strokeWidth={2}
            dot={false}
            name="Provisioned Disk"
          />


          <Area
            yAxisId="gb"
            type="monotone"
            dataKey="usedGb"
            fill="url(#colorUsed)"
            stroke="#49BEFF"
            strokeWidth={2}
            dot={false}
            name="Used Disk"
          />

        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}