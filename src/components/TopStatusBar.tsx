import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryWarning,
  BookOpen,
  ChevronDown,
  Compass,
  Keyboard,
  OctagonX,
  Pause,
  PlaneLanding,
  RotateCcw,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type {
  DataSourceMode,
  LiveBridgeConfig,
  RailHealth,
  SafetyActionType,
  TelemetrySnapshot,
} from '../types/gcs';

export type WorkspaceTab = 'OVERVIEW' | 'TARGETS' | 'DIAGNOSTICS' | 'LOGBOOK';

interface TopStatusBarProps {
  telemetry: TelemetrySnapshot;
  activeTab: WorkspaceTab;
  targetCount: number;
  newTargetCount: number;
  dataSource: DataSourceMode;
  liveBridge: LiveBridgeConfig;
  manualVioFault: boolean;
  onTabChange: (tab: WorkspaceTab) => void;
  onSafetyAction: (action: SafetyActionType) => void;
  onRestoreVio: () => void;
  onDismissBanner: () => void;
  onOpenBridgeModal: () => void;
  onOpenShortcuts: () => void;
}

function railColor(health: RailHealth) {
  if (health === 'CRIT') return 'text-red-400';
  if (health === 'WARN') return 'text-amber-300';
  return 'text-[#e8eaed]';
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  telemetry,
  activeTab,
  targetCount,
  newTargetCount,
  dataSource,
  liveBridge,
  manualVioFault,
  onTabChange,
  onSafetyAction,
  onRestoreVio,
  onDismissBanner,
  onOpenBridgeModal,
  onOpenShortcuts,
}) => {
  const [powerOpen, setPowerOpen] = useState(false);
  const powerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (powerRef.current && !powerRef.current.contains(e.target as Node)) {
        setPowerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const { power, perception, navSource, armState, fc } = telemetry;
  const isFallback = navSource === 'FLOW_TOF_FALLBACK';
  const isDegraded = !isFallback && perception.vioStatus === 'DEGRADED';
  const showNavBanner = isFallback || (isDegraded && !telemetry.alertBannerDismissed);
  const showThermalStrip =
    !showNavBanner && (telemetry.compute.thermalThrottling || telemetry.compute.vpuThrottling);

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode; badge?: number; alert?: boolean }> = [
    { id: 'OVERVIEW', label: 'Overview', icon: <Compass className="h-3.5 w-3.5" /> },
    {
      id: 'TARGETS',
      label: 'Targets',
      icon: <Users className="h-3.5 w-3.5" />,
      badge: targetCount,
      alert: newTargetCount > 0,
    },
    { id: 'DIAGNOSTICS', label: 'Diagnostics', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'LOGBOOK', label: 'Logbook', icon: <BookOpen className="h-3.5 w-3.5" /> },
  ];

  const sourceLabel =
    dataSource === 'LIVE'
      ? liveBridge.status === 'CONNECTED'
        ? 'Live Connected'
        : 'Bridge Offline'
      : dataSource === 'REPLAY'
        ? 'MCAP Replay'
        : 'Sim Connected';

  return (
    <header className="shrink-0 z-30 select-none">
      {/* Matte Graphite Top Nav */}
      <div className="bg-[#131417] border-b border-white/[0.07] px-3.5 h-[46px] flex items-center justify-between gap-3">
        {/* Left: Brand + Clean Nav Tabs */}
        <div className="flex items-center gap-5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-6 w-6 flex items-center justify-center">
              <svg viewBox="0 0 28 28" className="h-5 w-5" aria-hidden="true">
                <path
                  d="M6 6L22 22M22 6L6 22"
                  stroke="#8fa8e8"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="6" cy="6" r="2.7" fill="none" stroke="#a1a6b0" strokeWidth="1.5" />
                <circle cx="22" cy="6" r="2.7" fill="none" stroke="#a1a6b0" strokeWidth="1.5" />
                <circle cx="6" cy="22" r="2.7" fill="none" stroke="#a1a6b0" strokeWidth="1.5" />
                <circle cx="22" cy="22" r="2.7" fill="none" stroke="#a1a6b0" strokeWidth="1.5" />
                <rect x="11.5" y="10" width="5" height="8" rx="1.5" fill="#e8eaed" />
              </svg>
            </div>
            <span className="text-[14px] font-semibold tracking-tight text-[#f1f3f5]">
              airmouse
            </span>
          </div>

          <nav className="flex items-center gap-1" aria-label="Primary sections">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[#22252b] text-white'
                      : 'text-[#8c929c] hover:text-[#d5d8de] hover:bg-white/[0.04]'
                  }`}
                >
                  <span className={active ? 'text-[#8fa8e8]' : 'opacity-75'}>{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] tabular-nums font-semibold ${
                        item.alert
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : 'bg-white/[0.08] text-[#c2c7d0]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Vehicle Selector + Battery + Link + Safety */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Vehicle & Telemetry Link Selector */}
          <button
            type="button"
            onClick={onOpenBridgeModal}
            title="Configure MAVLink / ROS 2 WebSocket bridge"
            className="hidden sm:inline-flex items-center gap-2 rounded-lg bg-[#1d1f24] hover:bg-[#24272d] border border-white/[0.07] px-2.5 py-1 text-left transition-colors"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                armState === 'KILLED'
                  ? 'bg-red-500 animate-gcs-pulse'
                  : isFallback
                    ? 'bg-amber-400 animate-gcs-pulse'
                    : dataSource === 'LIVE' && liveBridge.status !== 'CONNECTED'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
              }`}
            />
            <div className="leading-tight">
              <div className="text-[11px] font-medium text-[#e8eaed]">AirMouse H7</div>
              <div className="text-[9.5px] text-[#8c929c]">{sourceLabel}</div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-[#7a808a] ml-1" />
          </button>

          {/* Battery Readout + 6S1P Popover */}
          <div className="relative" ref={powerRef}>
            <button
              type="button"
              onClick={() => setPowerOpen((v) => !v)}
              title="Inspect 6S1P cells and 12V/5V buck rails"
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-white/[0.05] text-[12px] font-medium tabular-nums transition-colors"
            >
              {power.cellWarning !== 'NOMINAL' ? (
                <BatteryWarning className="h-4 w-4 text-amber-400 animate-gcs-pulse" />
              ) : (
                <Battery className="h-4 w-4 text-[#9ba1ab]" />
              )}
              <span className={railColor(power.remainingPct < 20 ? 'CRIT' : power.cellWarning)}>
                {Math.round(power.remainingPct)}%
              </span>
            </button>

            {powerOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#191b1f] border border-white/[0.1] shadow-2xl p-3.5 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#e8eaed]">
                    <Zap className="h-3.5 w-3.5 text-[#e59a6e]" />
                    <span>6S1P Pack &amp; Buck Rails</span>
                  </div>
                  <span className="text-[11px] tabular-nums text-[#9ba1ab]">
                    Δ {power.cellDeltaMv} mV
                  </span>
                </div>

                <div className="grid grid-cols-6 gap-1.5 my-2.5">
                  {power.cells.map((v, i) => {
                    const pct = Math.max(5, Math.min(100, ((v - 3.0) / 1.2) * 100));
                    const health: RailHealth = v < 3.35 ? 'CRIT' : v < 3.55 ? 'WARN' : 'NOMINAL';
                    return (
                      <div key={i} className="gcs-recess rounded-md p-1.5 flex flex-col items-center">
                        <div className="w-full h-10 bg-[#121417] rounded-sm overflow-hidden flex items-end">
                          <div
                            className={`w-full ${
                              health === 'CRIT'
                                ? 'bg-red-500'
                                : health === 'WARN'
                                  ? 'bg-amber-400'
                                  : 'bg-[#8fa8e8]'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[9.5px] font-mono tabular-nums text-[#e8eaed] mt-1">
                          {v.toFixed(2)}
                        </span>
                        <span className="text-[8.5px] text-[#7a808a]">C{i + 1}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/[0.07] text-[11px] tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#8c929c]">12V/3A Radxa Buck</span>
                    <span className="text-[#e8eaed]">
                      {power.radxa12v.voltage.toFixed(2)}V · {power.radxa12v.current.toFixed(2)}A · {power.radxa12v.tempC}°C
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8c929c]">5V/3A OAK-D Buck</span>
                    <span className="text-[#e8eaed]">
                      {power.oakd5v.voltage.toFixed(2)}V · {power.oakd5v.powerW.toFixed(1)}W · {power.oakd5v.tempC}°C
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ELRS Link Quality */}
          <div
            className="hidden md:inline-flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-[#d5d8de]"
            title={`${fc.rcLink.protocol} · ${fc.rcLink.rssiDbm} dBm`}
          >
            <Wifi className="h-3.5 w-3.5 text-[#9ba1ab]" />
            <span>{fc.rcLink.linkQualityPct}%</span>
          </div>

          {/* Compact Safety Controls */}
          <div className="flex items-center gap-1 pl-2.5 border-l border-white/[0.08]">
            <button
              type="button"
              onClick={() => onSafetyAction('HOLD')}
              title="Emergency Hold / Loiter (Space)"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium bg-[#272a30] hover:bg-[#32363e] text-[#e8eaed] border border-white/[0.08] transition-colors"
            >
              <Pause className="h-3 w-3 text-[#8fa8e8]" />
              <span>Hold</span>
            </button>
            <button
              type="button"
              onClick={() => onSafetyAction('LAND')}
              title="Controlled Vertical Land (L)"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium bg-[#272a30] hover:bg-[#32363e] text-[#e8eaed] border border-white/[0.08] transition-colors"
            >
              <PlaneLanding className="h-3 w-3 text-[#e59a6e]" />
              <span>Land</span>
            </button>
            <button
              type="button"
              onClick={() => onSafetyAction('KILL')}
              title="Emergency Motor Cutoff (Shift+K)"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold bg-red-600/90 hover:bg-red-500 text-white transition-colors"
            >
              <OctagonX className="h-3 w-3" />
              <span>Kill</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenShortcuts}
            title="Keyboard shortcuts (?)"
            className="hidden sm:inline-flex items-center justify-center h-7 w-7 rounded-md text-[#8c929c] hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Conditional EKF3 VIO Dropout Banner */}
      {showNavBanner && (
        <div
          role="alert"
          className={`px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${
            isFallback
              ? 'hazard-stripe-amber bg-[#221a0e] border-amber-500/50 text-amber-100'
              : 'bg-[#1e1a12] border-amber-500/35 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 animate-gcs-pulse" />
            <span className="font-semibold text-amber-300 shrink-0">
              {isFallback ? 'EKF3 Failover Active:' : 'VIO Degradation:'}
            </span>
            <span className="text-amber-100/90 truncate">
              {perception.vioFallbackReason ?? 'OAK-D tracking degraded'} ·{' '}
              <span className="font-mono text-[11px] tabular-nums">
                FEAT {perception.featureCount} · LUX {perception.ambientLux} · FLOW Q{perception.opticalFlow.quality}/255 · TOF {perception.downwardTof.rangeM.toFixed(2)}m
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSafetyAction('HOLD')}
              className="px-2.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-medium"
            >
              Hold Hover
            </button>
            {manualVioFault && (
              <button
                type="button"
                onClick={onRestoreVio}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-[11px] font-medium"
              >
                <RotateCcw className="h-3 w-3" />
                Restore VIO
              </button>
            )}
            {!isFallback && (
              <button
                type="button"
                onClick={onDismissBanner}
                className="p-0.5 text-amber-300/70 hover:text-amber-100"
                aria-label="Dismiss warning"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Thermal Throttle Strip */}
      {showThermalStrip && (
        <div
          role="alert"
          className="px-4 py-1 border-b hazard-stripe-red bg-[#231214] border-red-500/45 text-red-200 flex items-center gap-2 text-[11px]"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-red-400 animate-gcs-pulse" />
          <span className="font-semibold text-red-300">Thermal Throttling (&gt;75°C):</span>
          <span className="tabular-nums font-mono text-[10.5px]">
            Radxa SoC {telemetry.compute.socTempC}°C · Myriad X {telemetry.compute.vpuTempC}°C · {perception.fps.toFixed(1)} FPS
          </span>
        </div>
      )}
    </header>
  );
};
