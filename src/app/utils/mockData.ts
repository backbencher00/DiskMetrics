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
