// ============================================================
// TxRelay Pro – Prometheus 监控指标
// ============================================================

import type { Request, Response, NextFunction } from 'express';

// In-memory metrics (use prom-client in production)
class MetricsRegistry {
  private counters: Map<string, number> = new Map();
  private histograms: Map<string, number[]> = new Map();
  private gauges: Map<string, number> = new Map();

  // Counters
  counterInc(name: string, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + 1);
  }

  // Histogram (track distribution)
  histogramObserve(name: string, value: number, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels);
    const values = this.histograms.get(key) || [];
    values.push(value);
    this.histograms.set(key, values.slice(-1000)); // Keep last 1000
  }

  // Gauge
  gaugeSet(name: string, value: number, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels);
    this.gauges.set(key, value);
  }

  // Export Prometheus format
  export(): string {
    const lines: string[] = [];

    // Counters
    for (const [key, value] of this.counters) {
      lines.push(`# TYPE ${this.baseName(key)} counter`);
      lines.push(`${key} ${value}`);
    }

    // Histograms
    for (const [key, values] of this.histograms) {
      const name = this.baseName(key);
      lines.push(`# TYPE ${name} histogram`);
      if (values.length > 0) {
        const sorted = [...values].sort((a, b) => a - b);
        lines.push(`${name}_count{quantile="0.5"} ${this.quantile(sorted, 0.5)}`);
        lines.push(`${name}_count{quantile="0.95"} ${this.quantile(sorted, 0.95)}`);
        lines.push(`${name}_count{quantile="0.99"} ${this.quantile(sorted, 0.99)}`);
        lines.push(`${name}_sum ${values.reduce((a, b) => a + b, 0)}`);
        lines.push(`${name}_count ${values.length}`);
      }
    }

    // Gauges
    for (const [key, value] of this.gauges) {
      lines.push(`# TYPE ${this.baseName(key)} gauge`);
      lines.push(`${key} ${value}`);
    }

    return lines.join('\n') + '\n';
  }

  private makeKey(name: string, labels: Record<string, string>): string {
    const labelStr = Object.entries(labels)
      .map(([k, v]) => `${k}="${v}"`)
      .join(',');
    return labelStr ? `${name}{${labelStr}}` : name;
  }

  private baseName(key: string): string {
    return key.split('{')[0];
  }

  private quantile(sorted: number[], q: number): number {
    if (sorted.length === 0) return 0;
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  }
}

export const metrics = new MetricsRegistry();

/** Express middleware to track requests */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  metrics.counterInc('txrelay_http_requests_total', {
    method: req.method,
    path: req.path,
  });

  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    metrics.histogramObserve('txrelay_http_request_duration_seconds', duration, {
      method: req.method,
      path: req.path,
      status: String(res.statusCode),
    });
    metrics.counterInc('txrelay_http_responses_total', {
      method: req.method,
      path: req.path,
      status: String(res.statusCode),
    });
  });

  next();
}

/** Track relay metrics */
export function trackRelay(chain: string, tier: string, success: boolean, mevProtected: boolean): void {
  metrics.counterInc('txrelay_transactions_total', { chain, tier, status: success ? 'success' : 'failed' });
  if (mevProtected) {
    metrics.counterInc('txrelay_mev_protected_total', { chain });
  }
}

/** Track active connections */
export function setActiveConnections(count: number): void {
  metrics.gaugeSet('txrelay_active_connections', count);
}

/** Metrics endpoint handler */
export async function metricsHandler(_req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4');
  res.send(metrics.export());
}
