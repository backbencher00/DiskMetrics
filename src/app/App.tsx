import { useState, useEffect } from 'react';
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { DiskChart } from './components/DiskChart';
import { TimePeriod } from './utils/mockData';

// ✅ FORMATTER
const formatTime = (dateStr: string, period: TimePeriod): string => {
  const date = new Date(dateStr);

  if (isNaN(date.getTime())) return dateStr;

  switch (period) {
    case "minutes":
      return date.toLocaleTimeString();
    case "hours":
      return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    case "days":
      return date.toLocaleDateString();
    case "months":
      return date.toLocaleDateString([], { month: "short", year: "numeric" });
    default:
      return dateStr;
  }
};

// ✅ Backend type
type DiskMetrics = {
  current_disc_utilization?: string;
  current_provisioned_disc?: string;
  average_utilization?: string;
  date_time?: string;
  vm_name?: string;
  mount_point?: string;
};

// ✅ STORE RAW TIME
type ChartPoint = {
  rawTime: string;
  provisionedDisk: number;
  diskUtilization: number;
};

// ✅ SAFE parser
const parsePercent = (val?: string): number => {
  if (!val) return 0;
  return parseFloat(val.replace('%', '')) || 0;
};

export default function App() {
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('hours');
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [metrics, setMetrics] = useState<DiskMetrics | null>(null);
  const [connected, setConnected] = useState(false);

  // 🚀 WebSocket
  useEffect(() => {
    const socket = new SockJS("http://localhost:3117/ws");

    const stompClient = new Client({
      webSocketFactory: () => socket,

      onConnect: () => {
        setConnected(true);
        console.log("✅ Connected to backend");

        stompClient.subscribe("/topic/metrics", (message) => {
          const data: DiskMetrics = JSON.parse(message.body);
          console.log("📊 DATA:", data);

          setMetrics(data);

          const newPoint: ChartPoint = {
            rawTime: data.date_time || new Date().toISOString(),
            provisionedDisk: parseFloat(data.current_provisioned_disc || "0"),
            diskUtilization: parsePercent(data.current_disc_utilization),
          };

          setChartData((prev) => [...prev.slice(-30), newPoint]);
        });
      },

      onDisconnect: () => setConnected(false),
      onStompError: () => setConnected(false),
    });

    stompClient.activate();
    return () => stompClient.deactivate();
  }, []);

  // ✅ FORMAT DATA BASED ON TAB
  const formattedChartData = chartData.map(point => ({
    time: formatTime(point.rawTime, timePeriod),
    provisionedDisk: point.provisionedDisk,
    diskUtilization: point.diskUtilization
  }));

  // ✅ DISPLAY VALUES
  const displayProvisioned = metrics?.current_provisioned_disc
    ? `${metrics.current_provisioned_disc}`
    : "--";
  const displayUtilization = metrics?.current_disc_utilization || "--";
  const displayAverage = metrics?.average_utilization || "--";
  const displayVM = metrics?.vm_name || "prod-vm-01";
  const displayMount = metrics?.mount_point || "/dev/sda1";

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto space-y-8">

        {/* Header */}
        <div className="space-y-2">
          <h1 className="text-3xl">Disk Allocation Dashboard</h1>
          <p className="text-muted-foreground">
            Monitor disk provisioning and utilization over time
          </p>
        </div>

        {/* Status */}
        <div className="text-sm font-medium">
          {connected
            ? "🟢 Live — receiving data"
            : "🟡 Waiting for backend..."}
        </div>

        {/* Tabs */}
        <Tabs
          value={timePeriod}
          onValueChange={(value) => setTimePeriod(value as TimePeriod)}
        >
          <TabsList>
            <TabsTrigger value="minutes">Minutes</TabsTrigger>
            <TabsTrigger value="hours">Hours</TabsTrigger>
            <TabsTrigger value="days">Days</TabsTrigger>
            <TabsTrigger value="months">Months</TabsTrigger>
          </TabsList>

          <TabsContent value={timePeriod} className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>Disk Allocation vs Time</CardTitle>

                  {/* VM & Mount Point — top right of chart */}
                  <div className="flex items-center gap-6 text-sm border rounded-lg px-4 py-2">
                    <div>
                      <p className="text-muted-foreground">Virtual Machine</p>
                      <p className="font-medium">{displayVM}</p>
                    </div>
                    <div className="w-px h-8 bg-border" />
                    <div>
                      <p className="text-muted-foreground">Mount Point</p>
                      <p className="font-medium font-mono">{displayMount}</p>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {chartData.length === 0 ? (
                  <div className="h-[400px] flex items-center justify-center text-muted-foreground">
                    Waiting for data from backend...
                  </div>
                ) : (
                  <div className="h-[400px]">
                    <DiskChart
                      data={formattedChartData}
                      title="Current Disk Allocation"
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Current Provisioned Disk</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl">{displayProvisioned}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Current Utilization</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl">{displayUtilization}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Available Storage</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl">{displayAverage}</div>
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
