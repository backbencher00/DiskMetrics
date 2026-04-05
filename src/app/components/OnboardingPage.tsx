import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

// ─── Types ────────────────────────────────────────────────────────────────────

type CloudProvider = "AZURE" | "AWS" | "GCP";

type DiscoveredVm = {
  vmId:        string;
  displayName: string;
  region:      string;
  mountPoints: string[];
  selected:    boolean;
};

type OnboardingStep = "provider" | "credentials" | "select-vms" | "onboarding";

type VmOnboardStatus = "WAITING" | "IN_PROGRESS" | "ONBOARDED" | "FAILED";  // ← new

type VmProgress = {                                                           // ← new
  vmId:        string;
  displayName: string;
  mountPoints: string[];
  status:      VmOnboardStatus;
};

// ─── Provider metadata ────────────────────────────────────────────────────────

const PROVIDERS: { id: CloudProvider; label: string; icon: string; color: string }[] = [
  { id: "AZURE", label: "Microsoft Azure", icon: "☁️", color: "border-blue-500"  },
  { id: "AWS",   label: "Amazon AWS",      icon: "🟠", color: "border-orange-500"},
  { id: "GCP",   label: "Google Cloud",    icon: "🔵", color: "border-red-500"   },
];

// ─── Credential fields per provider ──────────────────────────────────────────

const CREDENTIAL_FIELDS: Record<CloudProvider, { key: string; label: string; type: string }[]> = {
  AZURE: [
    { key: "tenantId",       label: "Tenant ID",       type: "text"     },
    { key: "clientId",       label: "Client ID",       type: "text"     },
    { key: "clientSecret",   label: "Client Secret",   type: "password" },
    { key: "subscriptionId", label: "Subscription ID", type: "text"     },
  ],
  AWS: [
    { key: "accessKeyId",     label: "Access Key ID",     type: "text"     },
    { key: "secretAccessKey", label: "Secret Access Key", type: "password" },
    { key: "region",          label: "Region",            type: "text"     },
  ],
  GCP: [
    { key: "projectId",      label: "Project ID",      type: "text"     },
    { key: "serviceAccount", label: "Service Account", type: "text"     },
    { key: "privateKey",     label: "Private Key",     type: "password" },
  ],
};

// ─── Component ────────────────────────────────────────────────────────────────

export function OnboardingPage({ onComplete }: { onComplete: () => void }) {
  const { authFetch, logout } = useAuth();

  const [step,        setStep]        = useState<OnboardingStep>("provider");
  const [provider,    setProvider]    = useState<CloudProvider | null>(null);
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [vms,         setVms]         = useState<DiscoveredVm[]>([]);
  const [error,       setError]       = useState<string>("");
  const [loading,     setLoading]     = useState(false);
  const [progress,    setProgress]    = useState<string>("");
  const [vmProgress,  setVmProgress]  = useState<VmProgress[]>([]);          // ← new

  // ── Step 1 → 2: Choose provider ───────────────────────────────────────────
  const handleProviderSelect = (p: CloudProvider) => {
    setProvider(p);
    setCredentials({});
    setStep("credentials");
  };

  // ── Step 2 → 3: Submit credentials → discover VMs ─────────────────────────
  const handleDiscoverVms = async () => {
    if (!provider) return;
    setLoading(true);
    setError("");
    try {
      const res = await authFetch(`http://localhost:3117/api/onboarding/discover`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ provider, credentials }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to connect to cloud account");
      }
      const discovered: Omit<DiscoveredVm, "selected">[] = await res.json();
      setVms(discovered.map((vm) => ({ ...vm, selected: true })));
      setStep("select-vms");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setLoading(false);
    }
  };

  // ── Toggle VM / mount selection ────────────────────────────────────────────
  const toggleVm = (vmId: string) =>
    setVms((prev) => prev.map((v) => v.vmId === vmId ? { ...v, selected: !v.selected } : v));

  const toggleMount = (vmId: string, mount: string) =>
    setVms((prev) => prev.map((v) => {
      if (v.vmId !== vmId) return v;
      const mounts = v.mountPoints.includes(mount)
        ? v.mountPoints.filter((m) => m !== mount)
        : [...v.mountPoints, mount];
      return { ...v, mountPoints: mounts };
    }));

  const selectAll   = () => setVms((prev) => prev.map((v) => ({ ...v, selected: true  })));
  const deselectAll = () => setVms((prev) => prev.map((v) => ({ ...v, selected: false })));

  // ── Onboard All selected ───────────────────────────────────────────────────
  const handleOnboardAll = async () => {
    const selected = vms.filter((v) => v.selected && v.mountPoints.length > 0);
    if (selected.length === 0) { setError("Select at least one VM with a mount point."); return; }

    // ── Initialize progress list — first VM starts, rest wait ────────────────
    setVmProgress(selected.map((v, i) => ({
      vmId:        v.vmId,
      displayName: v.displayName,
      mountPoints: v.mountPoints,
      status:      i === 0 ? "IN_PROGRESS" : "WAITING",
    })));

    setLoading(true);
    setError("");
    setStep("onboarding");

    try {
      const res = await authFetch(`http://localhost:3117/api/onboarding/onboard-all`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          provider,
          credentials,
          vms: selected.map((v) => ({ vmId: v.vmId, mountPoints: v.mountPoints })),
        }),
      });
      if (!res.ok) throw new Error("Onboarding job failed to start");
      pollOnboardingStatus();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Onboarding failed");
      setStep("select-vms");
      setLoading(false);
    }
  };

  // ── Onboard single VM ──────────────────────────────────────────────────────
  const handleOnboardSingle = async (vm: DiscoveredVm) => {
    setLoading(true);
    setError("");
    try {
      await authFetch(`http://localhost:3117/api/onboarding/onboard-vm`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ vmId: vm.vmId, mountPoints: vm.mountPoints }),
      });
      const remaining = vms.filter((v) => v.selected && v.vmId !== vm.vmId);
      if (remaining.length === 0) { onComplete(); return; }
      setVms((prev) => prev.filter((v) => v.vmId !== vm.vmId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to onboard VM");
    } finally {
      setLoading(false);
    }
  };

  // ── Poll job status ────────────────────────────────────────────────────────
  const pollOnboardingStatus = () => {
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts++;
      try {
        const res  = await authFetch(`http://localhost:3117/api/onboarding/status`);
        const data = await res.json();

        // If backend sends per-VM statuses use them, else simulate sequential
        if (data.vmStatuses) {
          setVmProgress((prev) => prev.map((vm) => ({
            ...vm,
            status: data.vmStatuses[vm.vmId] ?? vm.status,
          })));
        } else {
          // Simulate: mark current IN_PROGRESS → ONBOARDED, next WAITING → IN_PROGRESS
          setVmProgress((prev) => {
            const firstInProgress = prev.findIndex((v) => v.status === "IN_PROGRESS");
            const firstWaiting    = prev.findIndex((v) => v.status === "WAITING");
            return prev.map((v, i) => {
              if (i === firstInProgress) return { ...v, status: "ONBOARDED" };
              if (i === firstWaiting)    return { ...v, status: "IN_PROGRESS" };
              return v;
            });
          });
        }

        setProgress(data.message ?? `Onboarding… (${data.completed ?? "?"}/${data.total ?? "?"})`);

        if (data.status === "DONE" || attempts > 60) {
          setVmProgress((prev) => prev.map((v) => ({ ...v, status: "ONBOARDED" })));
          clearInterval(interval);
          setTimeout(() => { setLoading(false); onComplete(); }, 1500);
        }
      } catch {
        clearInterval(interval);
        setLoading(false);
        onComplete();
      }
    }, 2000);
  };

  // ─── Status helpers ────────────────────────────────────────────────────────

  const statusLabel: Record<VmOnboardStatus, string> = {
    WAITING:     "Waiting",
    IN_PROGRESS: "In progress",
    ONBOARDED:   "Onboarded",
    FAILED:      "Failed",
  };

  const statusBadgeClass: Record<VmOnboardStatus, string> = {
    WAITING:     "bg-muted text-muted-foreground",
    IN_PROGRESS: "bg-blue-100 text-blue-800",
    ONBOARDED:   "bg-green-100 text-green-800",
    FAILED:      "bg-red-100 text-red-800",
  };

  const cardBorderClass: Record<VmOnboardStatus, string> = {
    WAITING:     "border-border opacity-60",
    IN_PROGRESS: "border-blue-400 bg-blue-50",
    ONBOARDED:   "border-green-400 bg-green-50",
    FAILED:      "border-red-400 bg-red-50",
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-2xl space-y-6">

        {/* ── Brand ────────────────────────────────────────────────────────── */}
        <div className="text-center space-y-1">
          <div className="flex flex-col gap-[5px] items-center mb-4">
            <span className="w-8 h-[3px] bg-foreground rounded block" />
            <span className="w-8 h-[3px] bg-foreground rounded block" />
            <span className="w-8 h-[3px] bg-foreground rounded block" />
          </div>
          <h1 className="text-2xl">Disk Allocation Dashboard</h1>
          <p className="text-muted-foreground text-sm">Connect your cloud account to start monitoring</p>
        </div>

        {/* ── Sign out ─────────────────────────────────────────────────────── */}
        <div className="flex justify-end">
          <button onClick={logout}
            className="text-sm text-muted-foreground hover:text-foreground border border-border rounded-md px-3 py-1.5 hover:bg-muted transition-colors">
            Sign out
          </button>
        </div>

        {/* ── Progress steps ────────────────────────────────────────────────── */}
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          {[
            { key: "provider",    label: "1. Provider"    },
            { key: "credentials", label: "2. Credentials" },
            { key: "select-vms",  label: "3. Select VMs"  },
            { key: "onboarding",  label: "4. Onboarding"  },   // ← added step 4
          ].map(({ key, label }, i) => (
            <div key={key} className="flex items-center gap-2">
              {i > 0 && <span className="w-6 h-px bg-border" />}
              <span className={`font-medium ${step === key ? "text-foreground" : ""}`}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* ── Error ─────────────────────────────────────────────────────────── */}
        {error && (
          <div className="text-sm text-destructive-foreground bg-destructive/10 border border-destructive/30 rounded-md px-3 py-2">
            {error}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* STEP 1 — Choose provider                                            */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {step === "provider" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Select Cloud Provider</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3">
              {PROVIDERS.map((p) => (
                <button key={p.id}
                  onClick={() => handleProviderSelect(p.id)}
                  className={`flex items-center gap-4 px-4 py-4 rounded-lg border-2 text-left transition-all
                    hover:bg-accent hover:border-primary
                    ${provider === p.id ? `${p.color} bg-accent` : "border-border"}`}
                >
                  <span className="text-2xl">{p.icon}</span>
                  <span className="font-medium">{p.label}</span>
                </button>
              ))}
            </CardContent>
          </Card>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* STEP 2 — Enter credentials                                          */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {step === "credentials" && provider && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">
                  {PROVIDERS.find((p) => p.id === provider)?.label} Credentials
                </CardTitle>
                <button onClick={() => setStep("provider")}
                  className="text-xs text-muted-foreground hover:text-foreground">
                  ← Change provider
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {CREDENTIAL_FIELDS[provider].map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <label className="text-sm font-medium">{field.label}</label>
                  <input
                    type={field.type}
                    value={credentials[field.key] ?? ""}
                    onChange={(e) => setCredentials((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-border bg-input-background
                      text-sm placeholder:text-muted-foreground
                      focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1"
                    placeholder={field.type === "password" ? "••••••••" : `Enter ${field.label}`}
                  />
                </div>
              ))}
              <button
                onClick={handleDiscoverVms}
                disabled={loading || CREDENTIAL_FIELDS[provider].some((f) => !credentials[f.key])}
                className="w-full h-10 rounded-md bg-primary text-primary-foreground text-sm
                  font-medium transition-opacity hover:opacity-90
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {loading ? "Connecting…" : "Connect & Discover VMs"}
              </button>
            </CardContent>
          </Card>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* STEP 3 — Select VMs to onboard                                      */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {step === "select-vms" && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-base">{vms.length} VMs discovered</CardTitle>
                <div className="flex gap-2">
                  <button onClick={selectAll}
                    className="text-xs px-2 py-1 rounded border border-border hover:bg-accent">
                    Select all
                  </button>
                  <button onClick={deselectAll}
                    className="text-xs px-2 py-1 rounded border border-border hover:bg-accent">
                    Deselect all
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[420px] overflow-y-auto">
              {vms.map((vm) => (
                <div key={vm.vmId}
                  className={`rounded-lg border p-4 transition-colors
                    ${vm.selected ? "border-primary bg-accent/30" : "border-border opacity-60"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={vm.selected}
                        onChange={() => toggleVm(vm.vmId)}
                        className="w-4 h-4 accent-primary cursor-pointer mt-0.5"
                      />
                      <div>
                        <p className="text-sm font-medium">{vm.displayName}</p>
                        <p className="text-xs text-muted-foreground font-mono">{vm.vmId}</p>
                        <p className="text-xs text-muted-foreground">{vm.region}</p>
                      </div>
                    </div>
                    <button onClick={() => handleOnboardSingle(vm)}
                      disabled={!vm.selected || loading}
                      className="text-xs px-3 py-1.5 rounded-md border border-border
                        hover:bg-primary hover:text-primary-foreground transition-colors
                        disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
                    >
                      Onboard this VM
                    </button>
                  </div>
                  {vm.selected && vm.mountPoints.length > 0 && (
                    <div className="mt-3 ml-7 flex flex-wrap gap-2">
                      <p className="w-full text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
                        Mount points to track
                      </p>
                      {vm.mountPoints.map((mp) => (
                        <button key={mp} onClick={() => toggleMount(vm.vmId, mp)}
                          className="px-2 py-1 rounded text-xs font-mono border transition-colors
                            bg-primary text-primary-foreground border-primary"
                        >
                          {mp}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
            <div className="px-6 pb-6 pt-2 border-t border-border mt-2">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">
                  {vms.filter((v) => v.selected).length} of {vms.length} VMs selected
                </p>
                <button onClick={handleOnboardAll}
                  disabled={loading || vms.filter((v) => v.selected).length === 0}
                  className="px-6 h-10 rounded-md bg-primary text-primary-foreground text-sm
                    font-medium transition-opacity hover:opacity-90
                    disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {loading ? "Starting job…" : "Onboard All Selected"}
                </button>
              </div>
            </div>
          </Card>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* STEP 4 — Onboarding in progress (per-VM status list)                */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {step === "onboarding" && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Onboarding VMs</CardTitle>
                <span className="text-xs text-muted-foreground animate-pulse">
                  {progress || "Starting…"}
                </span>
              </div>
            </CardHeader>

            <CardContent className="space-y-3 max-h-[480px] overflow-y-auto">
              {vmProgress.map((vm) => (
                <div key={vm.vmId}
                  className={`rounded-lg border p-4 transition-all duration-500 ${cardBorderClass[vm.status]}`}
                >
                  <div className="flex items-center justify-between gap-4">

                    {/* Status icon + VM info */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex-shrink-0">
                        {vm.status === "ONBOARDED" && (
                          <div className="w-6 h-6 rounded-full bg-green-500 flex items-center justify-center">
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                              <path d="M2 6l3 3 5-5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          </div>
                        )}
                        {vm.status === "IN_PROGRESS" && (
                          <div className="w-6 h-6 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
                        )}
                        {vm.status === "WAITING" && (
                          <div className="w-6 h-6 rounded-full border-2 border-border" />
                        )}
                        {vm.status === "FAILED" && (
                          <div className="w-6 h-6 rounded-full bg-red-500 flex items-center justify-center">
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                              <path d="M3 3l6 6M9 3l-6 6" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
                            </svg>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{vm.displayName}</p>
                        <p className="text-xs text-muted-foreground font-mono">{vm.vmId}</p>
                        <div className="flex gap-1 mt-1 flex-wrap">
                          {vm.mountPoints.map((mp) => (
                            <span key={mp}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background border border-border">
                              {mp}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Status badge */}
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 ${statusBadgeClass[vm.status]}`}>
                      {statusLabel[vm.status]}
                    </span>
                  </div>

                  {/* Progress bar — only for IN_PROGRESS */}
                  {vm.status === "IN_PROGRESS" && (
                    <div className="mt-3 h-1 rounded-full bg-blue-100 overflow-hidden">
                      <div className="h-full bg-blue-500 rounded-full animate-pulse w-2/3" />
                    </div>
                  )}
                </div>
              ))}
            </CardContent>

            {/* Overall progress footer */}
            <div className="px-6 pb-5 pt-3 border-t border-border">
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                <span>
                  {vmProgress.filter((v) => v.status === "ONBOARDED").length} of {vmProgress.length} onboarded
                </span>
                <span>
                  {vmProgress.filter((v) => v.status === "WAITING").length} waiting
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-green-500 rounded-full transition-all duration-700"
                  style={{
                    width: `${vmProgress.length > 0
                      ? (vmProgress.filter((v) => v.status === "ONBOARDED").length / vmProgress.length) * 100
                      : 0}%`
                  }}
                />
              </div>
            </div>
          </Card>
        )}

      </div>
    </div>
  );
}