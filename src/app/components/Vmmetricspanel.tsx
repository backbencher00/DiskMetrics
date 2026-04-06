import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { useAuth } from '../context/AuthContext';
import { dummyEnrichedSnapshot } from '../utils/mockData';

// ─── Types ────────────────────────────────────────────────────────────────────

interface BlockDeviceRecord {
  name:        string;
  devicePath:  string;
  sizeBytes:   number;
  rotational:  boolean;
  deviceType:  string;
  blockType:   string;
  mountPoint:  string;
  unmounted:   boolean;
}

interface MountRecord {
  mountPoint:    string;
  device:        string;
  fsType:        string;
  mountMode:     string;
  collectedAt:   number;

  totalSizeBytes:  number;
  usedBytes:       number;
  availableBytes:  number;
  usagePct:        number;
  totalSizeHuman:  string;
  usedHuman:       string;
  availableHuman:  string;

  totalInodes:    number;
  usedInodes:     number;
  freeInodes:     number;
  inodeUsagePct:  number;

  readIops:                    number;
  writeIops:                   number;
  totalIops:                   number;
  readLatencyMs:               number;
  writeLatencyMs:              number;
  queueDepth:                  number;
  ioUtilisationPct:            number;
  readThroughputBytesPerSec:   number;
  writeThroughputBytesPerSec:  number;

  isSurge:           boolean;
  surgeRate:         number;
  surgeThreshold:    number;
}

interface EnrichedSnapshot {
  clientId:    string;
  agentId:     string;
  vmName:      string;
  hostname:    string;
  collectedAt: number;
  agentVersion: string;

  totalAttachedDisks:              number;
  totalAttachedStorageBytes:       number;
  totalUsedBytes:                  number;
  totalAvailableBytes:             number;
  avgUsagePct:                     number;
  totalMounts:                     number;
  readOnlyMountCount:              number;
  criticalInodeMountCount:         number;
  totalReadIops:                   number;
  totalWriteIops:                  number;
  surgingMountCount:               number;
  totalReadThroughputBytesPerSec:  number;
  totalWriteThroughputBytesPerSec: number;

  mounts:       MountRecord[];
  blockDevices: BlockDeviceRecord[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}

/** Composite health score 0-100 for a mount */
function scoreMountHealth(m: MountRecord): number {
  const usage   = m.usagePct < 70 ? 100 : m.usagePct < 85 ? Math.round(100 - (m.usagePct - 70) * 3) : Math.round(55 - (m.usagePct - 85) * 3);
  const iops    = m.totalIops < 500 ? 100 : m.totalIops < 1000 ? Math.round(100 - (m.totalIops - 500) / 10) : Math.round(50 - (m.totalIops - 1000) / 30);
  const lat     = m.readLatencyMs < 4 ? 100 : m.readLatencyMs < 10 ? Math.round(100 - (m.readLatencyMs - 4) * 8) : Math.round(52 - (m.readLatencyMs - 10) * 5);
  const queue   = m.queueDepth < 2 ? 100 : m.queueDepth < 5 ? Math.round(100 - (m.queueDepth - 2) * 12) : Math.round(64 - (m.queueDepth - 5) * 10);
  const surge   = m.isSurge ? 60 : 100;
  return Math.max(0, Math.round(usage * 0.3 + iops * 0.2 + lat * 0.2 + queue * 0.15 + surge * 0.15));
}

/** Derive VM-wide overall score */
function scoreOverall(snap: EnrichedSnapshot): number {
  if (!snap.mounts?.length) return 0;
  return Math.round(snap.mounts.reduce((acc, m) => acc + scoreMountHealth(m), 0) / snap.mounts.length);
}

function scoreColor(s: number) {
  if (s >= 80) return '#3B7D11';
  if (s >= 60) return '#854F0B';
  return '#A32D2D';
}

function scoreRing(s: number) {
  if (s >= 80) return '#639922';
  if (s >= 60) return '#BA7517';
  return '#E24B4A';
}

function usageColor(u: number) {
  if (u < 70) return '#639922';
  if (u < 85) return '#BA7517';
  return '#E24B4A';
}

function badgeStyle(s: number): React.CSSProperties {
  if (s >= 80) return { background: '#EAF3DE', color: '#3B6D11' };
  if (s >= 60) return { background: '#FAEEDA', color: '#854F0B' };
  return { background: '#FCEBEB', color: '#A32D2D' };
}

function badgeLabel(s: number) {
  if (s >= 80) return 'healthy';
  if (s >= 60) return 'watch';
  return 'critical';
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
      {children}
    </p>
  );
}

function Badge({ score }: { score: number }) {
  return (
    <span
      className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full"
      style={badgeStyle(score)}
    >
      {badgeLabel(score)}
    </span>
  );
}

function ScoreRing({ score, label, sub }: { score: number; label: string; sub: string }) {
  const r   = 28;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const c    = scoreRing(score);

  return (
    <Card className="flex flex-col items-center py-4 px-3 text-center">
      <p className="text-sm font-medium text-foreground mb-3 truncate w-full">{label}</p>
      <svg width="72" height="72" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--border)" strokeWidth="7" />
        <circle
          cx="36" cy="36" r={r} fill="none"
          stroke={c} strokeWidth="7"
          strokeDasharray={`${fill} ${circ - fill}`}
          strokeDashoffset={circ * 0.25}
          strokeLinecap="round"
          style={{ transition: 'stroke-dasharray .5s' }}
        />
        <text x="36" y="41" textAnchor="middle" fontSize="16" fontWeight="500" fill={c}>{score}</text>
      </svg>
      <div className="mt-2 mb-1"><Badge score={score} /></div>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </Card>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface VmMetricsPanelProps {
  vmName: string;
}

export function VmMetricsPanel({ vmName }: VmMetricsPanelProps) {
  const { authFetch } = useAuth();
  const [snap, setSnap]       = useState<EnrichedSnapshot | null>(dummyEnrichedSnapshot as any);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(new Date());

  const fetchMetrics = useCallback(() => {
    if (!vmName) return;

    // Using mock data directly for demo purposes
    setSnap(dummyEnrichedSnapshot as any);
    setLastRefresh(new Date());
    setLoading(false);

    /* Original fetch logic preserved for future backend connection:
    setError(null);
    authFetch(`http://localhost:3117/api/dashboard/vms/over-all-metrics?vmName=${vmName}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: EnrichedSnapshot) => {
        setSnap(data);
        setLastRefresh(new Date());
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    */
  }, [vmName]);

  // Initial fetch + 15-second polling
  useEffect(() => {
    fetchMetrics();
    const timer = setInterval(fetchMetrics, 15_000);
    return () => clearInterval(timer);
  }, [fetchMetrics]);

  // ── Render: loading / error ────────────────────────────────────────────────

  if (loading && !snap) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground animate-pulse">
        Loading VM metrics…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <p className="text-destructive text-sm">Failed to load metrics: {error}</p>
        <button
          onClick={fetchMetrics}
          className="text-xs px-3 py-1.5 border border-border rounded-md hover:bg-muted transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!snap) return null;

  const overall   = scoreOverall(snap);
  const overallC  = scoreColor(overall);
  const maxIops   = Math.max(...(snap.mounts?.map(m => m.totalIops) ?? [1]), 1);

  // ── Render: full panel ─────────────────────────────────────────────────────

  return (
    <div className="space-y-8">

      {/* ── Header row ─────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Storage Health</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {snap.vmName} &nbsp;·&nbsp; {snap.hostname} &nbsp;·&nbsp;{' '}
            {lastRefresh
              ? `refreshed ${lastRefresh.toLocaleTimeString()}`
              : 'refreshing…'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-muted-foreground mb-1">overall health score</p>
          <span className="text-4xl font-semibold" style={{ color: overallC }}>{overall}</span>
          <span className="text-xs text-muted-foreground">/100</span>
        </div>
      </div>

      {/* ── VM-wide stat pills ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Attached Disks',    value: snap.totalAttachedDisks },
          { label: 'Total Storage',     value: formatBytes(snap.totalAttachedStorageBytes) },
          { label: 'Total Used',        value: formatBytes(snap.totalUsedBytes) },
          { label: 'Avg Usage',         value: `${snap.avgUsagePct?.toFixed(1) ?? '—'}%` },
          { label: 'Total Mounts',      value: snap.totalMounts },
          { label: 'Read-Only Mounts',  value: snap.readOnlyMountCount },
          { label: 'Surging Mounts',    value: snap.surgingMountCount,
            warn: snap.surgingMountCount > 0 },
          { label: 'Critical Inodes',   value: snap.criticalInodeMountCount,
            warn: snap.criticalInodeMountCount > 0 },
        ].map(({ label, value, warn }) => (
          <Card key={label} className="px-4 py-3">
            <p className="text-[11px] text-muted-foreground mb-1">{label}</p>
            <p
              className="text-xl font-semibold leading-none"
              style={warn ? { color: '#E24B4A' } : undefined}
            >
              {String(value)}
            </p>
          </Card>
        ))}
      </div>

      {/* ── Block devices (lsblk) ──────────────────────────────────────────── */}
      {snap.blockDevices?.length > 0 && (
        <div>
          <SectionLabel>vm storage — block devices</SectionLabel>
          <Card>
            <CardContent className="pt-4 p-0 overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border">
                    {['Device', 'Path', 'Size', 'Type', 'Block Type', 'Mount', 'Status'].map(h => (
                      <th key={h} className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {snap.blockDevices.map((bd, i) => (
                    <tr key={i} className="border-b border-border last:border-0 hover:bg-muted/40 transition-colors">
                      <td className="px-4 py-2.5 font-medium font-mono text-foreground">{bd.name}</td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground text-xs">{bd.devicePath}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{formatBytes(bd.sizeBytes)}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{bd.deviceType}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{bd.blockType}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{bd.mountPoint || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                          style={bd.unmounted
                            ? { background: '#FAEEDA', color: '#854F0B' }
                            : { background: '#EAF3DE', color: '#3B6D11' }}
                        >
                          {bd.unmounted ? 'unmounted' : 'healthy'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Mount health score rings ─────────────────────────────────────────── */}
      {snap.mounts?.length > 0 && (
        <div>
          <SectionLabel>mount health scores</SectionLabel>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {snap.mounts.map((m) => (
              <ScoreRing
                key={m.mountPoint}
                score={scoreMountHealth(m)}
                label={m.mountPoint}
                sub={`${m.device} · ${m.totalSizeHuman ?? formatBytes(m.totalSizeBytes)}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Usage bars + IO surge ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* Disk usage */}
        <div>
          <SectionLabel>disk usage — df</SectionLabel>
          <Card>
            <CardContent className="pt-4 space-y-3">
              {snap.mounts?.map((m) => (
                <div key={m.mountPoint} className="flex items-center gap-3">
                  <span className="text-sm font-medium text-foreground min-w-[80px] truncate">{m.mountPoint}</span>
                  <div className="flex-1 h-2 bg-border rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${m.usagePct}%`, background: usageColor(m.usagePct) }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground min-w-[36px] text-right">
                    {m.usagePct?.toFixed(0)}%
                  </span>
                  <span className="text-xs text-muted-foreground hidden sm:block">
                    {m.usedHuman ?? formatBytes(m.usedBytes)} / {m.totalSizeHuman ?? formatBytes(m.totalSizeBytes)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* IO surge */}
        <div>
          <SectionLabel>io surge — /proc/diskstats</SectionLabel>
          <Card>
            <CardContent className="pt-4 space-y-2">
              {snap.mounts?.map((m) => {
                const pct      = Math.round((m.totalIops / maxIops) * 100);
                const barColor = m.isSurge ? '#E24B4A' : pct > 60 ? '#BA7517' : '#1D9E75';
                const dotColor = m.isSurge ? '#E24B4A' : pct > 60 ? '#BA7517' : '#639922';
                return (
                  <div key={m.mountPoint} className="flex items-center gap-2 py-1.5 border-b border-border last:border-0">
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ background: dotColor }}
                    />
                    <span className="text-sm font-medium text-foreground min-w-[80px] truncate">{m.mountPoint}</span>
                    <div className="flex-1 h-1.5 bg-border rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, background: barColor }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground min-w-[60px] text-right">
                      {m.totalIops?.toLocaleString()} iops
                    </span>
                    <span
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0"
                      style={m.isSurge
                        ? { background: '#FCEBEB', color: '#A32D2D' }
                        : { background: '#EAF3DE', color: '#3B6D11' }}
                    >
                      {m.isSurge ? 'surge' : 'normal'}
                    </span>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── IO load breakdown ─────────────────────────────────────────────────── */}
      <div>
        <SectionLabel>io load breakdown</SectionLabel>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Total Read IOPS',
              value: snap.totalReadIops?.toLocaleString() ?? '—',
              sub: 'across all mounts',
            },
            {
              label: 'Total Write IOPS',
              value: snap.totalWriteIops?.toLocaleString() ?? '—',
              sub: 'across all mounts',
            },
            {
              label: 'Read Throughput',
              value: formatBytes(snap.totalReadThroughputBytesPerSec) + '/s',
              sub: 'aggregate',
            },
            {
              label: 'Write Throughput',
              value: formatBytes(snap.totalWriteThroughputBytesPerSec) + '/s',
              sub: 'aggregate',
            },
            {
              label: 'Peak Read Latency',
              value: snap.mounts?.length
                ? `${Math.max(...snap.mounts.map(m => m.readLatencyMs)).toFixed(1)} ms`
                : '—',
              sub: 'worst mount',
            },
            {
              label: 'Peak Write Latency',
              value: snap.mounts?.length
                ? `${Math.max(...snap.mounts.map(m => m.writeLatencyMs)).toFixed(1)} ms`
                : '—',
              sub: 'worst mount',
            },
            {
              label: 'Max Queue Depth',
              value: snap.mounts?.length
                ? String(Math.max(...snap.mounts.map(m => m.queueDepth)))
                : '—',
              sub: 'worst mount',
            },
            {
              label: 'Surging Mounts',
              value: String(snap.surgingMountCount ?? 0),
              sub: 'currently',
              warn: (snap.surgingMountCount ?? 0) > 0,
            },
          ].map(({ label, value, sub, warn }) => (
            <Card key={label} className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground mb-1">{label}</p>
              <p
                className="text-xl font-semibold leading-none"
                style={warn ? { color: '#E24B4A' } : undefined}
              >
                {value}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1">{sub}</p>
            </Card>
          ))}
        </div>
      </div>

      {/* ── Per-mount detail table ────────────────────────────────────────────── */}
      {snap.mounts?.length > 0 && (
        <div>
          <SectionLabel>mount detail — all metrics</SectionLabel>
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {[
                      'Mount', 'Device', 'FS', 'Mode',
                      'Used', 'Available', 'Usage%',
                      'Inode%', 'R-IOPS', 'W-IOPS',
                      'R-Lat', 'W-Lat', 'Queue', 'IO Util%', 'Surge',
                    ].map(h => (
                      <th key={h} className="text-left px-3 py-2 font-semibold uppercase tracking-wider text-[10px] text-muted-foreground whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {snap.mounts.map((m, i) => {
                    return (
                      <tr key={i} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-2 font-medium font-mono text-foreground whitespace-nowrap">{m.mountPoint}</td>
                        <td className="px-3 py-2 font-mono text-muted-foreground">{m.device}</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.fsType}</td>
                        <td className="px-3 py-2">
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
                            m.mountMode === 'READ_ONLY'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-green-50 text-green-700'
                          }`}>
                            {m.mountMode === 'READ_ONLY' ? 'RO' : 'RW'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{m.usedHuman ?? formatBytes(m.usedBytes)}</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.availableHuman ?? formatBytes(m.availableBytes)}</td>
                        <td className="px-3 py-2 font-medium" style={{ color: usageColor(m.usagePct) }}>
                          {m.usagePct?.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2" style={{ color: m.inodeUsagePct > 80 ? '#E24B4A' : undefined }}>
                          {m.inodeUsagePct?.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{m.readIops?.toLocaleString()}</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.writeIops?.toLocaleString()}</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.readLatencyMs?.toFixed(1)} ms</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.writeLatencyMs?.toFixed(1)} ms</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.queueDepth}</td>
                        <td className="px-3 py-2 text-muted-foreground">{m.ioUtilisationPct?.toFixed(1)}%</td>
                        <td className="px-3 py-2">
                          {m.isSurge ? (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700">surge</span>
                          ) : (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-50 text-green-700">ok</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

    </div>
  );
}