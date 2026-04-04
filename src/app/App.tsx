import { useState, useEffect, useRef} from 'react';
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { DiskChart } from './components/DiskChart';
import { LoginPage } from './components/LoginPage';
import { useAuth } from './context/AuthContext';

// ─── Types ────────────────────────────────────────────────────────────────────

type TimeRange =
  | "LAST_12_HOUR" | "LAST_24_HOUR" | "LAST_48_HOUR"
  | "LAST_SEVEN_DAYS" | "LAST_THIRTY_DAYS"
  | "LAST_THREE_MONTHS" | "LAST_SIX_MONTHS";

const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  LAST_12_HOUR:      "12 Hours",
  LAST_24_HOUR:      "24 Hours",
  LAST_48_HOUR:      "48 Hours",
  LAST_SEVEN_DAYS:   "7 Days",
  LAST_THIRTY_DAYS:  "30 Days",
  LAST_THREE_MONTHS: "3 Months",
  LAST_SIX_MONTHS:   "6 Months",
};

type DiskMetrics = {
  current_disc_utilization?: string;
  current_provisioned_disc?: string;
  average_utilization?: string;
  date_time?: string;
  vm_name?: string;
  mount_point?: string;
};

type ChartPoint = {
    rawTime:         string;
    provisionedDisk: number;
    diskUtilization: number;
    timestampMs:     number;   // ← add this for dedup
};

type SurgeResult = {
  surgeRateGBPerMin:     number;
  surgeRatePctPerMin:    number;
  severity:              "STABLE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "RECOVERING";
  estimatedMinsToFull:   number | null;
  currentUtilizationPct: number;
  windowMinutes:         number;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const CLIENT_DATA = {
  name: "Acme Corp",
  vms: [
    { id: "vm-laptop-01", name: "Laptop1", surgeRate: 58, mountPoints: [{ id: "C", label: "C Drive", utilization: 72 }, { id: "D", label: "D Drive", utilization: 45 }, { id: "E", label: "E Drive", utilization: 88 }] },
    { id: "vm-laptop-02", name: "Laptop2", surgeRate: 30, mountPoints: [{ id: "C", label: "C Drive", utilization: 35 }, { id: "D", label: "D Drive", utilization: 20 }] },
    { id: "vm-laptop-03", name: "Laptop3", surgeRate: 91, mountPoints: [{ id: "C", label: "C Drive", utilization: 90 }, { id: "E", label: "E Drive", utilization: 95 }] },
  ],
};

const SURGE_COLOR: Record<string, string> = {
  STABLE:     "#94a3b8",
  LOW:        "#22c55e",
  MEDIUM:     "#f59e0b",
  HIGH:       "#f97316",
  CRITICAL:   "#ef4444",
  RECOVERING: "#3b82f6",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getSurgeColor    = (rate: number) => rate >= 80 ? "#ef4444" : rate >= 60 ? "#f59e0b" : "#22c55e";
const getUtilBadgeClass = (pct: number) => pct >= 80 ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-green-500";
const parsePercent      = (val?: string) => val ? parseFloat(val.replace("%", "")) || 0 : 0;

const buildTickFormatter = (totalPoints: number) => (rawTime: string): string => {
  const d = new Date(rawTime);
  if (isNaN(d.getTime())) return rawTime;
  if (totalPoints <= 60)  return d.toLocaleTimeString();
  if (totalPoints <= 300) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
};

const buildTickInterval = (n: number) =>
  n <= 20 ? 0 : n <= 60 ? Math.ceil(n / 10) : n <= 300 ? Math.ceil(n / 8) : Math.ceil(n / 6);

// ─── Dashboard ────────────────────────────────────────────────────────────────

function Dashboard() {
  const { token, logout, authFetch } = useAuth();

  const [timeRange,       setTimeRange]       = useState<TimeRange>("LAST_48_HOUR");
  const [chartData,       setChartData]       = useState<ChartPoint[]>([]);
  const [metrics,         setMetrics]         = useState<DiskMetrics | null>(null);
  const [surgeResult,     setSurgeResult]     = useState<SurgeResult | null>(null);
  const [connected,       setConnected]       = useState(false);
  const [sidebarOpen,     setSidebarOpen]     = useState(false);
  const [selectedVMId,    setSelectedVMId]    = useState<string>("vm-laptop-01");
  const [selectedMountId, setSelectedMountId] = useState<string>("C");
  const [loading,         setLoading]         = useState(false);

    //── 0. Ref to track the latest timestamp already in the chart ───────────────────
    const latestTimestampRef = useRef<number>(0);

// ── 1. Historical fetch — sets baseline, tracks latest timestamp ──────────────
useEffect(() => {
  if (!selectedVMId || !selectedMountId) return;
  setLoading(true);

  authFetch(
    `http://localhost:3117/api/dashboard/metrics` +
    `?vmName=${selectedVMId}&mountPoint=${selectedMountId}&timeRange=${timeRange}`
  )
    .then((res) => res.json())
    .then((data) => {
      const points: ChartPoint[] = (data.historicalPoints ?? []).map((p: any) => ({
        rawTime:         new Date(p.timestampMs).toISOString(),
        provisionedDisk: p.totalCapacityGb,
        diskUtilization: p.utilizationPct,
        timestampMs:     p.timestampMs,         // ← keep raw ms for dedup
      }));

      setChartData(points);
      setSurgeResult(data.surgeResult);

      // Track the latest point we already have so WebSocket doesn't duplicate it
      if (points.length > 0) {
        latestTimestampRef.current = Math.max(...points.map((p) => p.timestampMs));
      } else {
        latestTimestampRef.current = 0;
      }
    })
    .catch(console.error)
    .finally(() => setLoading(false));

}, [selectedVMId, selectedMountId, timeRange]);



// ── 2. WebSocket — appends ONLY new points that are after historical data ──────
useEffect(() => {
  const socket      = new SockJS("http://localhost:3117/ws");
  const stompClient = new Client({
    webSocketFactory: () => socket,
    connectHeaders:   { Authorization: `Bearer ${token}` },

    onConnect: () => {
      setConnected(true);

      stompClient.subscribe("/topic/metrics", (message) => {
        const data: DiskMetrics = JSON.parse(message.body);
        const incomingMs = data.date_time
          ? new Date(data.date_time).getTime()
          : Date.now();

        // ✅ Only append if this point is NEWER than what we loaded from Redis
        if (incomingMs > latestTimestampRef.current) {
          latestTimestampRef.current = incomingMs;

          setChartData((prev) => [...prev, {
            rawTime:         new Date(incomingMs).toISOString(),
            provisionedDisk: parseFloat(data.current_provisioned_disc || "0"),
            diskUtilization: parsePercent(data.current_disc_utilization),
            timestampMs:     incomingMs,
          }]);
          setMetrics(data);
        }
      });

      stompClient.subscribe("/topic/surge", (message) => {
        setSurgeResult(JSON.parse(message.body));
      });
    },

    onStompError: (frame) => {
      setConnected(false);
      const msg = frame.headers?.message ?? '';
      if (msg.includes('401') || msg.includes('Unauthorized')) logout();
    },
    onDisconnect: () => setConnected(false),
  });

  stompClient.activate();
  return () => stompClient.deactivate();
}, [token, logout])

  const tickFormatter      = buildTickFormatter(chartData.length);
  const tickInterval       = buildTickInterval(chartData.length);
  const formattedChartData = chartData.map((p) => ({
    time:            p.rawTime,
    provisionedDisk: p.provisionedDisk,
    diskUtilization: p.diskUtilization,
  }));

  const selectedVM    = CLIENT_DATA.vms.find((v) => v.id === selectedVMId) ?? null;
  const selectedMount = selectedVM?.mountPoints.find((m) => m.id === selectedMountId) ?? null;

  return (
    <div className="min-h-screen bg-background flex overflow-hidden">

      {/* ── Sidebar ──────────────────────────────────────────────────────────── */}
      <aside className={`flex-shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-300 overflow-hidden ${sidebarOpen ? "w-64" : "w-0"}`}>
        <div className="w-64 h-full flex flex-col">
          <div className="px-4 pt-5 pb-3 border-b border-sidebar-border">
            <p className="text-[10px] uppercase tracking-widest opacity-50 mb-0.5">Client</p>
            <p className="font-semibold text-base">{CLIENT_DATA.name}</p>
          </div>

          <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
            {CLIENT_DATA.vms.map((vm) => (
              <div key={vm.id}>
                <button
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${selectedVMId === vm.id ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" : ""}`}
                  onClick={() => {
                    if (selectedVMId === vm.id) { setSelectedVMId(""); setSelectedMountId(""); }
                    else { setSelectedVMId(vm.id); setSelectedMountId(""); }
                  }}
                >
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: getSurgeColor(vm.surgeRate) }} />
                  <span className="flex-1 truncate">{vm.name}</span>
                  <span className="text-[10px] font-mono opacity-40">{vm.id.split("-").slice(-1)[0]}</span>
                </button>

                {selectedVMId === vm.id && (
                  <div className="ml-5 mt-0.5 space-y-0.5 pb-1">
                    {vm.mountPoints.map((mp) => (
                      <button key={mp.id}
                        className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md text-xs transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${selectedMountId === mp.id ? "bg-sidebar-primary text-sidebar-primary-foreground" : "opacity-80"}`}
                        onClick={() => setSelectedMountId(mp.id)}
                      >
                        <span className="font-mono">{mp.label}</span>
                        <span className={`px-1.5 py-0.5 rounded text-white text-[10px] font-semibold ${getUtilBadgeClass(mp.utilization)}`}>{mp.utilization}%</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>

          <div className="px-4 py-3 border-t border-sidebar-border text-[10px] space-y-1.5 opacity-70">
            <p className="uppercase tracking-widest font-semibold mb-1">Surge rate</p>
            {[{ color: "#22c55e", label: "Healthy  < 60%" }, { color: "#f59e0b", label: "Warning  60–79%" }, { color: "#ef4444", label: "Critical ≥ 80%" }].map(({ color, label }) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />{label}
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Main ─────────────────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 p-8 space-y-8 overflow-y-auto">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <button onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle sidebar"
              className="mt-1 flex flex-col gap-[5px] p-2 rounded-md hover:bg-muted transition-colors flex-shrink-0">
              <span className="w-5 h-[2px] bg-foreground rounded block" />
              <span className="w-5 h-[2px] bg-foreground rounded block" />
              <span className="w-5 h-[2px] bg-foreground rounded block" />
            </button>
            <div>
              <h1 className="text-3xl">Disk Allocation Dashboard</h1>
              <p className="text-muted-foreground text-sm">Monitor disk provisioning and utilisation over time</p>
            </div>
          </div>
          <button onClick={logout}
            className="mt-1 text-sm text-muted-foreground hover:text-foreground border border-border rounded-md px-3 py-1.5 hover:bg-muted transition-colors flex-shrink-0">
            Sign out
          </button>
        </div>

        {/* Connection status */}
        <div className="flex items-center gap-4 text-sm font-medium">
          <span>{connected ? "🟢 Live — receiving data" : "🟡 Waiting for backend…"}</span>
          {chartData.length > 0 && <span className="text-muted-foreground">{chartData.length.toLocaleString()} data points</span>}
          {loading && <span className="text-muted-foreground animate-pulse">Loading history…</span>}
        </div>

        {/* ── Time range tag bar ────────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TIME_RANGE_LABELS) as TimeRange[]).map((range) => (
            <button
              key={range}
              onClick={() => setTimeRange(range)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors
                ${timeRange === range
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:bg-muted"}`}
            >
              {TIME_RANGE_LABELS[range]}
            </button>
          ))}
        </div>

        {/* ── Surge card (real-time, independent of chart) ──────────────────── */}
        {surgeResult && (
          <Card className="border-l-4" style={{ borderLeftColor: SURGE_COLOR[surgeResult.severity] }}>
            <CardContent className="pt-5 flex flex-wrap gap-8 items-center">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Surge Rate</p>
                <p className="text-2xl font-semibold">
                  {surgeResult.surgeRateGBPerMin > 0 ? "+" : ""}
                  {surgeResult.surgeRateGBPerMin.toFixed(3)} GB/min
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">% / min</p>
                <p className="text-2xl font-semibold">{surgeResult.surgeRatePctPerMin.toFixed(2)}%</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Severity</p>
                <span className="px-2 py-1 rounded text-white text-xs font-bold"
                  style={{ backgroundColor: SURGE_COLOR[surgeResult.severity] }}>
                  {surgeResult.severity}
                </span>
              </div>
              {surgeResult.estimatedMinsToFull && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Disk Full In</p>
                  <p className="text-2xl font-semibold">
                    {surgeResult.estimatedMinsToFull < 60
                      ? `${surgeResult.estimatedMinsToFull.toFixed(0)} min`
                      : `${(surgeResult.estimatedMinsToFull / 60).toFixed(1)} hrs`}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Chart ────────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap justify-between items-center gap-4">
              <CardTitle>Disk Allocation vs Time</CardTitle>
              <div className="flex items-center gap-6 text-sm border rounded-lg px-4 py-2">
                <div>
                  <p className="text-muted-foreground text-xs">Virtual Machine</p>
                  <p className="font-medium">{selectedVM?.name || metrics?.vm_name || "prod-vm-01"}</p>
                </div>
                <div className="w-px h-8 bg-border" />
                <div>
                  <p className="text-muted-foreground text-xs">Mount Point</p>
                  <p className="font-medium font-mono">
                    {selectedMount ? `${selectedMount.label} (${selectedMount.id}:)` : metrics?.mount_point || "/dev/sda1"}
                  </p>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="h-[400px] flex items-center justify-center text-muted-foreground">
                {loading ? "Loading historical data…" : "Waiting for data from backend…"}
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

        {/* ── Metric cards ─────────────────────────────────────────────────── */}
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

// ─── Root — auth gate ─────────────────────────────────────────────────────────

export default function App() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Dashboard /> : <LoginPage />;
}