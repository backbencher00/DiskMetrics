// UI Reference: see /docs/dashboard-preview.html for visual mockup
import { useState, useEffect } from 'react';
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { DiskChart } from './components/DiskChart';

type TimePeriod = "minutes" | "hours" | "days" | "months";

type DiskMetrics = {
  current_disc_utilization?: string;
  current_provisioned_disc?: string;
  average_utilization?: string;
  date_time?: string;
  vm_name?: string;
  mount_point?: string;
};

type ChartPoint = {
  rawTime: string;
  provisionedDisk: number;
  diskUtilization: number;
};

const CLIENT_DATA = {
  name: "Acme Corp",
  vms: [
    {
      id: "vm-laptop-01",
      name: "Laptop1",
      surgeRate: 58,
      mountPoints: [
        { id: "C", label: "C Drive", utilization: 72 },
        { id: "D", label: "D Drive", utilization: 45 },
        { id: "E", label: "E Drive", utilization: 88 },
      ],
    },
    {
      id: "vm-laptop-02",
      name: "Laptop2",
      surgeRate: 30,
      mountPoints: [
        { id: "C", label: "C Drive", utilization: 35 },
        { id: "D", label: "D Drive", utilization: 20 },
      ],
    },
    {
      id: "vm-laptop-03",
      name: "Laptop3",
      surgeRate: 91,
      mountPoints: [
        { id: "C", label: "C Drive", utilization: 90 },
        { id: "E", label: "E Drive", utilization: 95 },
      ],
    },
  ],
};

const getSurgeColor = (rate: number): string => {
  if (rate >= 80) return "#ef4444";
  if (rate >= 60) return "#f59e0b";
  return "#22c55e";
};

const getUtilBadgeClass = (pct: number): string => {
  if (pct >= 80) return "bg-red-500";
  if (pct >= 60) return "bg-amber-500";
  return "bg-green-500";
};

const parsePercent = (val?: string): number =>
  val ? parseFloat(val.replace("%", "")) || 0 : 0;

const buildTickFormatter =
  (period: TimePeriod, totalPoints: number) =>
  (rawTime: string): string => {
    const d = new Date(rawTime);
    if (isNaN(d.getTime())) return rawTime;
    switch (period) {
      case "minutes":
        if (totalPoints <= 60)  return d.toLocaleTimeString();
        if (totalPoints <= 300) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return d.toLocaleTimeString([], { hour: "2-digit" }) + ":00";
      case "hours":
        return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      case "days":
        return d.toLocaleDateString([], { month: "short", day: "numeric" });
      case "months":
        return d.toLocaleDateString([], { month: "short", year: "numeric" });
      default:
        return rawTime;
    }
  };

const buildTickInterval = (totalPoints: number): number => {
  if (totalPoints <= 20)  return 0;
  if (totalPoints <= 60)  return Math.ceil(totalPoints / 10);
  if (totalPoints <= 300) return Math.ceil(totalPoints / 8);
  return Math.ceil(totalPoints / 6);
};

export default function App() {
  const [timePeriod,       setTimePeriod]       = useState<TimePeriod>("minutes");
  const [chartData,        setChartData]        = useState<ChartPoint[]>([]);
  const [metrics,          setMetrics]          = useState<DiskMetrics | null>(null);
  const [connected,        setConnected]        = useState(false);
  const [sidebarOpen,      setSidebarOpen]      = useState(false);
  const [selectedVMId,     setSelectedVMId]     = useState<string | null>(null);
  const [selectedMountId,  setSelectedMountId]  = useState<string | null>(null);

  useEffect(() => {
    const socket      = new SockJS("http://localhost:3117/ws");
    const stompClient = new Client({
      webSocketFactory: () => socket,
      onConnect: () => {
        setConnected(true);
        stompClient.subscribe("/topic/metrics", (message) => {
          const data: DiskMetrics = JSON.parse(message.body);
          setMetrics(data);
          const newPoint: ChartPoint = {
            rawTime:         data.date_time || new Date().toISOString(),
            provisionedDisk: parseFloat(data.current_provisioned_disc || "0"),
            diskUtilization: parsePercent(data.current_disc_utilization),
          };
          setChartData((prev) => [...prev, newPoint]); // ✅ no slice — infinite
        });
      },
      onDisconnect: () => setConnected(false),
      onStompError: () => setConnected(false),
    });
    stompClient.activate();
    return () => stompClient.deactivate();
  }, []);

  const tickFormatter      = buildTickFormatter(timePeriod, chartData.length);
  const tickInterval       = buildTickInterval(chartData.length);
  const formattedChartData = chartData.map((p) => ({
    time:            p.rawTime,
    provisionedDisk: p.provisionedDisk,
    diskUtilization: p.diskUtilization,
  }));

  const selectedVM    = CLIENT_DATA.vms.find((v) => v.id === selectedVMId)            ?? null;
  const selectedMount = selectedVM?.mountPoints.find((m) => m.id === selectedMountId) ?? null;

  const displayVM    = selectedVM?.name  || metrics?.vm_name    || "prod-vm-01";
  const displayMount = selectedMount
    ? `${selectedMount.label} (${selectedMount.id}:)`
    : metrics?.mount_point || "/dev/sda1";

  return (
    <div className="min-h-screen bg-background flex overflow-hidden">

      {/* ── Sidebar — uses --sidebar* tokens from globals.css ──────────────── */}
      <aside
        className={`
          flex-shrink-0 border-r border-sidebar-border
          bg-sidebar text-sidebar-foreground
          transition-all duration-300 overflow-hidden
          ${sidebarOpen ? "w-64" : "w-0"}
        `}
      >
        <div className="w-64 h-full flex flex-col">

          {/* Client header */}
          <div className="px-4 pt-5 pb-3 border-b border-sidebar-border">
            <p className="text-[10px] uppercase tracking-widest opacity-50 mb-0.5">Client</p>
            <p className="font-semibold text-base">{CLIENT_DATA.name}</p>
          </div>

          {/* VM list */}
          <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
            {CLIENT_DATA.vms.map((vm) => (
              <div key={vm.id}>
                <button
                  className={`
                    w-full flex items-center gap-2.5 px-3 py-2 rounded-lg
                    text-sm text-left transition-colors
                    hover:bg-sidebar-accent hover:text-sidebar-accent-foreground
                    ${selectedVMId === vm.id
                      ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                      : ""}
                  `}
                  onClick={() => {
                    if (selectedVMId === vm.id) { setSelectedVMId(null); setSelectedMountId(null); }
                    else { setSelectedVMId(vm.id); setSelectedMountId(null); }
                  }}
                >
                  {/* Surge-rate status dot */}
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: getSurgeColor(vm.surgeRate) }}
                  />
                  <span className="flex-1 truncate">{vm.name}</span>
                  <span className="text-[10px] font-mono opacity-40">
                    {vm.id.split("-").slice(-1)[0]}
                  </span>
                </button>

                {/* Mount-point list */}
                {selectedVMId === vm.id && (
                  <div className="ml-5 mt-0.5 space-y-0.5 pb-1">
                    {vm.mountPoints.map((mp) => (
                      <button
                        key={mp.id}
                        className={`
                          w-full flex items-center justify-between
                          px-3 py-1.5 rounded-md text-xs transition-colors
                          hover:bg-sidebar-accent hover:text-sidebar-accent-foreground
                          ${selectedMountId === mp.id
                            ? "bg-sidebar-primary text-sidebar-primary-foreground"
                            : "opacity-80"}
                        `}
                        onClick={() => setSelectedMountId(mp.id)}
                      >
                        <span className="font-mono">{mp.label}</span>
                        <span className={`px-1.5 py-0.5 rounded text-white text-[10px] font-semibold ${getUtilBadgeClass(mp.utilization)}`}>
                          {mp.utilization}%
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>

          {/* Legend */}
          <div className="px-4 py-3 border-t border-sidebar-border text-[10px] space-y-1.5 opacity-70">
            <p className="uppercase tracking-widest font-semibold mb-1">Surge rate</p>
            {[
              { color: "#22c55e", label: "Healthy  < 60%" },
              { color: "#f59e0b", label: "Warning  60–79%" },
              { color: "#ef4444", label: "Critical ≥ 80%" },
            ].map(({ color, label }) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                {label}
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 p-8 space-y-8 overflow-y-auto">

        {/* Header + hamburger */}
        <div className="flex items-start gap-4">
          <button
            onClick={() => setSidebarOpen((o) => !o)}
            aria-label="Toggle client sidebar"
            className="mt-1 flex flex-col gap-[5px] p-2 rounded-md hover:bg-muted transition-colors flex-shrink-0"
          >
            <span className="w-5 h-[2px] bg-foreground rounded block" />
            <span className="w-5 h-[2px] bg-foreground rounded block" />
            <span className="w-5 h-[2px] bg-foreground rounded block" />
          </button>
          <div>
            <h1 className="text-3xl">Disk Allocation Dashboard</h1>
            <p className="text-muted-foreground text-sm">Monitor disk provisioning and utilisation over time</p>
          </div>
        </div>

        {/* Live status */}
        <div className="flex items-center gap-4 text-sm font-medium">
          <span>{connected ? "🟢 Live — receiving data" : "🟡 Waiting for backend…"}</span>
          {chartData.length > 0 && (
            <span className="text-muted-foreground">{chartData.length.toLocaleString()} data points</span>
          )}
        </div>

        {/* Tabs */}
        <Tabs value={timePeriod} onValueChange={(v) => setTimePeriod(v as TimePeriod)}>
          <TabsList>
            <TabsTrigger value="minutes">Minutes</TabsTrigger>
            <TabsTrigger value="hours">Hours</TabsTrigger>
            <TabsTrigger value="days">Days</TabsTrigger>
            <TabsTrigger value="months">Months</TabsTrigger>
          </TabsList>

          <TabsContent value={timePeriod} className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap justify-between items-center gap-4">
                  <CardTitle>Disk Allocation vs Time</CardTitle>
                  <div className="flex items-center gap-6 text-sm border rounded-lg px-4 py-2">
                    <div>
                      <p className="text-muted-foreground text-xs">Virtual Machine</p>
                      <p className="font-medium">{displayVM}</p>
                    </div>
                    <div className="w-px h-8 bg-border" />
                    <div>
                      <p className="text-muted-foreground text-xs">Mount Point</p>
                      <p className="font-medium font-mono">{displayMount}</p>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {chartData.length === 0 ? (
                  <div className="h-[400px] flex items-center justify-center text-muted-foreground">
                    Waiting for data from backend…
                  </div>
                ) : (
                  <div className="h-[400px]">
                    <DiskChart
                      data={formattedChartData}
                      title="Current Disk Allocation"
                      tickFormatter={tickFormatter}
                      tickInterval={tickInterval}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Stat cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Current Provisioned Disk</CardTitle></CardHeader>
            <CardContent><div className="text-2xl font-semibold">{metrics?.current_provisioned_disc || "--"}</div></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Current Utilisation</CardTitle></CardHeader>
            <CardContent><div className="text-2xl font-semibold">{metrics?.current_disc_utilization || "--"}</div></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium text-muted-foreground">Available Storage</CardTitle></CardHeader>
            <CardContent><div className="text-2xl font-semibold">{metrics?.average_utilization || "--"}</div></CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}