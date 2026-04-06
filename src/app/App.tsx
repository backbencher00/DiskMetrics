import { useState, useEffect, useRef } from 'react';
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { DiskChart } from './components/DiskChart';
import { useAuth } from './context/AuthContext';
import { VmMetricsPanel } from './components/VmMetricsPanel';

// ─── IMPORTANT: Import your mock data ─────────────────────────────────────────
import { dummyVmList, dummySurgeResult } from './utils/mockData';

// ─── Types ────────────────────────────────────────────────────────────────────

type VmSummary = {
  vmName:      string;
  mountPoints: string[];
};

type VmListResponse = {
  vms:      VmSummary[];
  page:     number;
  size:     number;
  totalVms: number;
  hasMore:  boolean;
};

type TimeRange =
  | "LAST_8_HOUR"
  | "LAST_12_HOUR" | "LAST_24_HOUR" | "LAST_48_HOUR"
  | "LAST_SEVEN_DAYS" | "LAST_THIRTY_DAYS"
  | "LAST_THREE_MONTHS" | "LAST_SIX_MONTHS";

const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  LAST_8_HOUR:       "8 Hours",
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
  timestampMs:     number;
};

type SurgeResult = {
  surgeRateGBPerMin:     number;
  surgeRatePctPerMin:    number;
  severity:              "STABLE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "RECOVERING";
  estimatedMinsToFull:   number | null;
  currentUtilizationPct: number;
  windowMinutes:         number;
};

// ─── Tab type ─────────────────────────────────────────────────────────────────

type DashTab = "allocation" | "health";

// ─── Constants ────────────────────────────────────────────────────────────────

const SURGE_COLOR: Record<string, string> = {
  STABLE:     "#94a3b8",
  LOW:        "#22c55e",
  MEDIUM:     "#f59e0b",
  HIGH:       "#f97316",
  CRITICAL:   "#ef4444",
  RECOVERING: "#3b82f6",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const parsePercent = (val?: string) => val ? parseFloat(val.replace("%", "")) || 0 : 0;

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

  // ── STEP 1: INITIALIZE WITH MOCK DATA ──────────────────────────────────────
  const [vmList,          setVmList]          = useState<VmSummary[]>(dummyVmList);
  const [hasMore,         setHasMore]         = useState(false);
  const [page,            setPage]            = useState(0);

  // Selection state - Default to the first mock VM
  const [selectedVMId,    setSelectedVMId]    = useState<string>("PROD-DB-NODE-01");
  const [selectedMountId, setSelectedMountId] = useState<string>("/data");
  const [timeRange,       setTimeRange]       = useState<TimeRange>("LAST_8_HOUR");

  // Default tab is "health" so we land on VmMetricsPanel
  const [activeTab,       setActiveTab]       = useState<DashTab>("health");

  // Chart + metrics state
  const [chartData,       setChartData]       = useState<ChartPoint[]>([]);
  const [metrics,         setMetrics]         = useState<DiskMetrics | null>(null);
  const [surgeResult,     setSurgeResult]     = useState<SurgeResult | null>(dummySurgeResult);

  // UI state
  const [connected,       setConnected]       = useState(false);
  const [sidebarOpen,     setSidebarOpen]     = useState(true);
  const [loading,         setLoading]         = useState(false);

  // Dedup ref
  const latestTimestampRef = useRef<number>(0);

  // ── STEP 2: Logic (Keep as is, but it will fall back to mocks if server is down) ─
  useEffect(() => {
    authFetch(`http://localhost:3117/api/dashboard/vms?page=0&size=20`)
      .then((res) => res.json())
      .then((data: VmListResponse) => {
        setVmList(data.vms);
        setHasMore(data.hasMore);
        if (data.vms.length > 0) {
          const firstVm    = data.vms[0];
          const firstMount = firstVm.mountPoints[0] ?? "";
          setSelectedVMId(firstVm.vmName);
          setSelectedMountId(firstMount);
        }
      })
      .catch(console.error);
  }, []);

  const loadMoreVms = () => {
    const nextPage = page + 1;
    authFetch(`http://localhost:3117/api/dashboard/vms?page=${nextPage}&size=20`)
      .then((res) => res.json())
      .then((data: VmListResponse) => {
        setVmList((prev) => [...prev, ...data.vms]);
        setHasMore(data.hasMore);
        setPage(nextPage);
      })
      .catch(console.error);
  };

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
          timestampMs:     p.timestampMs,
        }));
        setChartData(points);
        setSurgeResult(data.surgeResult);
        latestTimestampRef.current = points.length > 0
          ? Math.max(...points.map((p) => p.timestampMs))
          : 0;
      })
      .catch(console.error)
      .finally(() => setLoading(false));

  }, [selectedVMId, selectedMountId, timeRange]);

  useEffect(() => {
    if (!token) return;

    const socket      = new SockJS("http://localhost:3117/ws");
    const stompClient = new Client({
      webSocketFactory: () => socket,
      connectHeaders:   { Authorization: `Bearer ${token}` },

      onConnect: () => {
        setConnected(true);

        const metricsTopic = `/topic/metrics/${localStorage.getItem("clientId")}/${selectedVMId}/${selectedMountId}`;
        stompClient.subscribe(metricsTopic, (message) => {
          const data: DiskMetrics = JSON.parse(message.body);
          if (data.vm_name !== selectedVMId || data.mount_point !== selectedMountId) return;
          const incomingMs = data.date_time ? new Date(data.date_time).getTime() : Date.now();
          if (incomingMs > latestTimestampRef.current) {
            latestTimestampRef.current = incomingMs;
            setMetrics(data);
            setChartData((prev) => [...prev, {
              rawTime:         new Date(incomingMs).toISOString(),
              provisionedDisk: parseFloat(data.current_provisioned_disc || "0"),
              diskUtilization: parsePercent(data.current_disc_utilization),
              timestampMs:     incomingMs,
            }]);
          }
        });

        const surgeTopic = `/topic/surge/${localStorage.getItem("clientId")}/${selectedVMId}`;
        stompClient.subscribe(surgeTopic, (message) => {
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
    return () => { stompClient.deactivate(); };

  }, [token, logout, selectedVMId, selectedMountId]);

  const handleVmClick = (vm: VmSummary) => {
    if (selectedVMId === vm.vmName) return;
    setSelectedVMId(vm.vmName);
    setSelectedMountId(vm.mountPoints[0] ?? "");
  };

  const handleMountClick = (mountPoint: string) => {
    if (selectedMountId === mountPoint) return;
    setSelectedMountId(mountPoint);
  };

  const tickFormatter      = buildTickFormatter(chartData.length);
  const tickInterval       = buildTickInterval(chartData.length);
  const formattedChartData = chartData.map((p) => ({
    time:            p.rawTime,
    provisionedDisk: p.provisionedDisk,
    diskUtilization: p.diskUtilization,
  }));

  // ── Render (rest of component stays exactly the same) ──────────────────────

  return (
    <div className="min-h-screen bg-background flex overflow-hidden">
      {/* ... (All your existing JSX code for sidebar and main area) ... */}
      <aside className={`flex-shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-300 overflow-hidden ${sidebarOpen ? "w-64" : "w-0"}`}>
        <div className="w-64 h-full flex flex-col">
          <div className="px-4 pt-5 pb-3 border-b border-sidebar-border">
            <p className="text-[10px] uppercase tracking-widest opacity-50 mb-0.5">Client</p>
            <p className="font-semibold text-base">{localStorage.getItem("clientId")}</p>
          </div>
          <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
            {vmList.map((vm) => (
              <div key={vm.vmName}>
                <button
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors
                    hover:bg-sidebar-accent hover:text-sidebar-accent-foreground
                    ${selectedVMId === vm.vmName ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium" : ""}`}
                  onClick={() => handleVmClick(vm)}
                >
                  <span className="flex-1 truncate">{vm.vmName}</span>
                </button>
                {selectedVMId === vm.vmName && (
                  <div className="ml-5 mt-0.5 space-y-0.5 pb-1">
                    {vm.mountPoints.map((mp) => (
                      <button key={mp}
                        className={`w-full flex items-center px-3 py-1.5 rounded-md text-xs transition-colors
                          hover:bg-sidebar-accent hover:text-sidebar-accent-foreground
                          ${selectedMountId === mp && activeTab === "allocation"
                            ? "bg-sidebar-primary text-sidebar-primary-foreground"
                            : "opacity-80"}`}
                        onClick={() => {
                          handleMountClick(mp);
                          setActiveTab("allocation");
                        }}
                      >
                        <span className="font-mono">{mp}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {hasMore && (
              <button onClick={loadMoreVms}
                className="w-full px-3 py-2 text-xs text-muted-foreground hover:bg-sidebar-accent rounded-lg transition-colors">
                Load more VMs…
              </button>
            )}
          </nav>
        </div>
      </aside>

      <div className="flex-1 min-w-0 p-8 space-y-6 overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <button onClick={() => setSidebarOpen((o) => !o)} className="mt-1 flex flex-col gap-[5px] p-2 rounded-md hover:bg-muted transition-colors">
              <span className="w-5 h-[2px] bg-foreground rounded block" />
              <span className="w-5 h-[2px] bg-foreground rounded block" />
              <span className="w-5 h-[2px] bg-foreground rounded block" />
            </button>
            <div>
              <h1 className="text-3xl">Disk Allocation Dashboard</h1>
              <p className="text-muted-foreground text-sm">Monitor disk provisioning and utilisation over time</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 text-sm font-medium">
          <span>{connected ? "🟢 Live — receiving data" : "🟡 Waiting for backend…"}</span>
        </div>

        <div className="flex items-center gap-1 border-b border-border">
          {([
            { id: "allocation", label: "Disk Allocation" },
            { id: "health",     label: "VM Storage Health" },
          ] as { id: DashTab; label: string }[]).map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                activeTab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "allocation" && (
          <div className="space-y-6">
            {surgeResult && (
              <Card className="border-l-4" style={{ borderLeftColor: SURGE_COLOR[surgeResult.severity] }}>
                <CardContent className="pt-5 flex flex-wrap gap-8 items-center">
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Surge Rate</p>
                    <p className="text-2xl font-semibold">{surgeResult.surgeRateGBPerMin.toFixed(3)} GB/min</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Severity</p>
                    <span className="px-2 py-1 rounded text-white text-xs font-bold" style={{ backgroundColor: SURGE_COLOR[surgeResult.severity] }}>
                      {surgeResult.severity}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader><CardTitle>Disk Allocation vs Time</CardTitle></CardHeader>
              <CardContent>
                <div className="h-[400px]">
                  <DiskChart data={formattedChartData} title="Current Disk Allocation" tickFormatter={tickFormatter} tickInterval={tickInterval} />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === "health" && selectedVMId && (
          <VmMetricsPanel vmName={selectedVMId} />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return <Dashboard />;
}