// Mock data generator for different time periods
export type TimePeriod = 'minutes' | 'hours' | 'days' | 'months';

interface DataPoint {
  time: string;
  provisionedDisk: number;
  diskUtilization: number;
}

export function generateMockData(period: TimePeriod): DataPoint[] {
  const now = new Date();
  
  switch (period) {
    case 'minutes':
      return Array.from({ length: 30 }, (_, i) => {
        const time = new Date(now.getTime() - (29 - i) * 60 * 1000);
        return {
          time: time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          provisionedDisk: 500 + Math.random() * 100,
          diskUtilization: 60 + Math.random() * 20,
        };
      });
    
    case 'hours':
      return Array.from({ length: 24 }, (_, i) => {
        const time = new Date(now.getTime() - (23 - i) * 60 * 60 * 1000);
        return {
          time: time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          provisionedDisk: 450 + Math.random() * 150,
          diskUtilization: 55 + Math.random() * 25,
        };
      });
    
    case 'days':
      return Array.from({ length: 30 }, (_, i) => {
        const time = new Date(now.getTime() - (29 - i) * 24 * 60 * 60 * 1000);
        return {
          time: `${time.getMonth() + 1}/${time.getDate()}`,
          provisionedDisk: 400 + Math.random() * 200,
          diskUtilization: 50 + Math.random() * 30,
        };
      });
    
    case 'months':
      return Array.from({ length: 12 }, (_, i) => {
        const time = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return {
          time: monthNames[time.getMonth()],
          provisionedDisk: 300 + i * 30 + Math.random() * 100,
          diskUtilization: 40 + Math.random() * 40,
        };
      });
    
    default:
      return [];
  }
}

// --- APPEND THIS TO mockData.ts ---

export const dummyVmList = [
  { vmName: "PROD-DB-NODE-01", mountPoints: ["/", "/data", "/var/log"] },
  { vmName: "PROD-APP-01", mountPoints: ["/", "/app/storage"] },
  { vmName: "STAGING-WEB", mountPoints: ["/"] }
];

export const dummySurgeResult = {
  surgeRateGBPerMin: 2.45,
  surgeRatePctPerMin: 0.25,
  severity: "HIGH",
  estimatedMinsToFull: 42,
  currentUtilizationPct: 70.2,
  windowMinutes: 15
};

export const dummyEnrichedSnapshot = {
  clientId: "client-8821",
  agentId: "agent-v1-001",
  vmName: "PROD-DB-NODE-01",
  hostname: "db-srv-01.internal.cloud",
  collectedAt: Date.now(),
  agentVersion: "1.2.4",
  totalAttachedDisks: 4,
  totalAttachedStorageBytes: 2199023255552,
  totalUsedBytes: 1539316278886,
  totalAvailableBytes: 659706976666,
  avgUsagePct: 70.2,
  totalMounts: 3,
  readOnlyMountCount: 0,
  criticalInodeMountCount: 1,
  totalReadIops: 1250,
  totalWriteIops: 850,
  surgingMountCount: 1,
  totalReadThroughputBytesPerSec: 45000000,
  totalWriteThroughputBytesPerSec: 12000000,
  blockDevices: [
    { name: "sda", devicePath: "/dev/sda", sizeBytes: 536870912000, rotational: false, deviceType: "disk", blockType: "physical", mountPoint: "/", unmounted: false },
    { name: "sdb", devicePath: "/dev/sdb", sizeBytes: 1073741824000, rotational: false, deviceType: "disk", blockType: "physical", mountPoint: "/data", unmounted: false },
    { name: "sdc", devicePath: "/dev/sdc", sizeBytes: 536870912000, rotational: false, deviceType: "disk", blockType: "physical", mountPoint: "/logs", unmounted: true }
  ],
  mounts: [
    {
      mountPoint: "/", device: "/dev/sda1", fsType: "ext4", mountMode: "READ_WRITE",
      totalSizeBytes: 536870912000, usedBytes: 107374182400, usagePct: 20,
      totalInodes: 1000000, usedInodes: 200000, inodeUsagePct: 20,
      totalIops: 200, readLatencyMs: 0.8, writeLatencyMs: 1.2, isSurge: false
    },
    {
      mountPoint: "/data", device: "/dev/sdb1", fsType: "xfs", mountMode: "READ_WRITE",
      totalSizeBytes: 1073741824000, usedBytes: 966367641600, usagePct: 90,
      totalInodes: 5000000, usedInodes: 4800000, inodeUsagePct: 96,
      totalIops: 1700, readLatencyMs: 12.5, writeLatencyMs: 18.2, isSurge: true
    }
  ]
};