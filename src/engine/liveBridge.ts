import type { FlightMode, LiveBridgeConfig } from '../types/gcs';

export interface IncomingTelemetryPatch {
  pose?: { x?: number; y?: number; z?: number; yawRad?: number; vx?: number; vy?: number; vz?: number; rollDeg?: number; pitchDeg?: number };
  flightMode?: FlightMode;
  armed?: boolean;
  packVoltage?: number;
  packCurrent?: number;
  remainingPct?: number;
  vioActive?: boolean;
  featureCount?: number;
  tofRangeM?: number;
}

export class TelemetryBridgeClient {
  private ws: WebSocket | null = null;
  private rxWindowCount = 0;
  private rxTotal = 0;
  private rateTimer: number | null = null;
  private protocol: LiveBridgeConfig['protocol'] = 'rosbridge_v2';

  connect(
    url: string,
    protocol: LiveBridgeConfig['protocol'],
    callbacks: {
      onStatus: (status: LiveBridgeConfig['status'], error?: string | null) => void;
      onRate: (rxHz: number, rxTotal: number) => void;
      onPatch: (patch: IncomingTelemetryPatch) => void;
    }
  ) {
    this.disconnect();
    this.protocol = protocol;
    this.rxWindowCount = 0;
    callbacks.onStatus('CONNECTING', null);

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      callbacks.onStatus('ERROR', err instanceof Error ? err.message : 'Invalid WebSocket URL');
      return;
    }

    this.ws = socket;

    const timeoutId = window.setTimeout(() => {
      if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
        callbacks.onStatus('ERROR', `Connection timed out (${url})`);
      }
    }, 4500);

    socket.onopen = () => {
      window.clearTimeout(timeoutId);
      callbacks.onStatus('CONNECTED', null);

      if (protocol === 'rosbridge_v2') {
        const topics = [
          '/airmouse/gcs_telemetry',
          '/mavros/state',
          '/mavros/local_position/pose',
          '/mavros/battery',
          '/oakd/vio/status',
          '/airmouse/detections_3d',
        ];
        for (const topic of topics) {
          this.sendRaw({ op: 'subscribe', topic });
        }
      }

      this.rateTimer = window.setInterval(() => {
        callbacks.onRate(this.rxWindowCount, this.rxTotal);
        this.rxWindowCount = 0;
      }, 1000);
    };

    socket.onmessage = (evt) => {
      this.rxWindowCount += 1;
      this.rxTotal += 1;
      try {
        const parsed = JSON.parse(String(evt.data));
        const body = protocol === 'rosbridge_v2' && parsed?.msg ? parsed.msg : parsed;
        if (body && typeof body === 'object') {
          const patch: IncomingTelemetryPatch = {};
          if (body.pose?.position) {
            patch.pose = {
              x: Number(body.pose.position.x),
              y: Number(body.pose.position.y),
              z: Number(body.pose.position.z),
            };
          } else if (body.pose && typeof body.pose.x === 'number') {
            patch.pose = body.pose;
          }
          if (typeof body.mode === 'string') patch.flightMode = body.mode as FlightMode;
          if (typeof body.armed === 'boolean') patch.armed = body.armed;
          if (typeof body.voltage === 'number') patch.packVoltage = body.voltage;
          if (typeof body.current === 'number') patch.packCurrent = Math.abs(body.current);
          if (typeof body.percentage === 'number') {
            patch.remainingPct = body.percentage <= 1 ? body.percentage * 100 : body.percentage;
          }
          if (typeof body.vioActive === 'boolean') patch.vioActive = body.vioActive;
          if (typeof body.featureCount === 'number') patch.featureCount = body.featureCount;
          if (typeof body.tofRangeM === 'number') patch.tofRangeM = body.tofRangeM;
          callbacks.onPatch(patch);
        }
      } catch {
        // Ignore malformed frames cleanly during bench tests
      }
    };

    socket.onerror = () => {
      window.clearTimeout(timeoutId);
      callbacks.onStatus('ERROR', `Unable to reach ${url} — check companion network or CORS/TLS`);
    };

    socket.onclose = (evt) => {
      window.clearTimeout(timeoutId);
      if (this.rateTimer !== null) {
        window.clearInterval(this.rateTimer);
        this.rateTimer = null;
      }
      if (!evt.wasClean && this.ws === socket) {
        callbacks.onStatus('ERROR', `Bridge socket closed (code ${evt.code || 1006})`);
      } else {
        callbacks.onStatus('DISCONNECTED', null);
      }
      if (this.ws === socket) {
        this.ws = null;
      }
    };
  }

  sendCommand(command: string, params: Record<string, unknown> = {}): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    if (this.protocol === 'rosbridge_v2') {
      return this.sendRaw({
        op: 'publish',
        topic: '/airmouse/gcs_command',
        msg: { data: JSON.stringify({ command, params, ts: Date.now() }) },
      });
    }
    return this.sendRaw({ type: 'MAV_CMD', command, params, ts: Date.now() });
  }

  private sendRaw(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  disconnect() {
    if (this.rateTimer !== null) {
      window.clearInterval(this.rateTimer);
      this.rateTimer = null;
    }
    if (this.ws) {
      const s = this.ws;
      this.ws = null;
      try {
        s.close(1000, 'Operator disconnected');
      } catch {
        // Ignore close errors
      }
    }
  }
}
