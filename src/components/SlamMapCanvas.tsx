import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Crosshair,
  Grid2x2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import {
  ARENA_DEPTH,
  ARENA_OBSTACLES,
  ARENA_WIDTH,
  CAMERA_HFOV_RAD,
  CAMERA_MAX_RANGE_M,
  COSTMAP_INFLATION,
  DEDUP_RADIUS_M,
  HOME_POSITION,
  LOW_TEXTURE_ZONES,
  ROOM_LABELS,
  STATIC_POINT_CLOUD,
  SURVIVOR_ROOMS,
  castArenaRay,
  clamp,
  formatMissionTime,
  headingDegFromYaw,
  isPointBlocked,
} from '../data/arena';
import type {
  DetectedTarget,
  MapViewMode,
  TelemetrySnapshot,
  TrajectoryPoint,
  Waypoint,
} from '../types/gcs';
import { CompassDial } from './CompassDial';

interface SlamMapCanvasProps {
  telemetry: TelemetrySnapshot;
  trajectory: TrajectoryPoint[];
  waypoints: Waypoint[];
  targets: DetectedTarget[];
  viewMode: MapViewMode;
  selectedTargetId: string | null;
  showCostmap: boolean;
  showWaypoints: boolean;
  showFov: boolean;
  onViewModeChange: (mode: MapViewMode) => void;
  onSelectTarget: (id: string | null) => void;
  onAcknowledgeTarget: (id: string) => void;
  onSetGuidedGoal: (x: number, y: number, z: number) => void;
}

interface ScreenMarkerHit {
  id: string;
  sx: number;
  sy: number;
}

export const SlamMapCanvas: React.FC<SlamMapCanvasProps> = ({
  telemetry,
  trajectory,
  waypoints,
  targets,
  viewMode,
  selectedTargetId,
  showCostmap,
  showWaypoints,
  showFov,
  onViewModeChange,
  onSelectTarget,
  onAcknowledgeTarget,
  onSetGuidedGoal,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const markerHitsRef = useRef<ScreenMarkerHit[]>([]);
  const transform2DRef = useRef<{ scale: number; ox: number; oy: number }>({ scale: 36, ox: 40, oy: 40 });

  const [followDrone, setFollowDrone] = useState(false);

  const pan2DRef = useRef({ x: 0, y: 0 });
  const zoom2DRef = useRef(1.0);
  const orbit3DRef = useRef({ yaw: -0.68, pitch: 0.62, zoom: 1.04 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    initA: number;
    initB: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, initA: 0, initB: 0 });
  const hoverCoordRef = useRef<{ x: number; y: number } | null>(null);

  const latestRef = useRef({
    telemetry,
    trajectory,
    waypoints,
    targets,
    viewMode,
    selectedTargetId,
    showCostmap,
    showWaypoints,
    showFov,
    followDrone,
  });
  latestRef.current = {
    telemetry,
    trajectory,
    waypoints,
    targets,
    viewMode,
    selectedTargetId,
    showCostmap,
    showWaypoints,
    showFov,
    followDrone,
  };

  const handleRecenter = useCallback(() => {
    pan2DRef.current = { x: 0, y: 0 };
    zoom2DRef.current = 1.0;
    orbit3DRef.current = { yaw: -0.68, pitch: 0.62, zoom: 1.04 };
  }, []);

  const handleZoomStep = useCallback(
    (factor: number) => {
      if (viewMode === '2D') {
        zoom2DRef.current = clamp(zoom2DRef.current * factor, 0.55, 3.2);
      } else {
        orbit3DRef.current.zoom = clamp(orbit3DRef.current.zoom * factor, 0.55, 2.5);
      }
    },
    [viewMode]
  );

  // Pan smoothly to selected target when jumped to from Targets table
  useEffect(() => {
    if (!selectedTargetId || viewMode !== '2D') return;
    const t = targets.find((item) => item.id === selectedTargetId);
    if (!t) return;
    setFollowDrone(false);
    pan2DRef.current = {
      x: clamp(ARENA_WIDTH / 2 - t.x, -14, 14),
      y: clamp(ARENA_DEPTH / 2 - t.y, -10, 10),
    };
  }, [selectedTargetId, targets, viewMode]);

  useEffect(() => {
    let rafId = 0;
    const render = (nowMs: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const rect = container.getBoundingClientRect();
        const width = Math.max(1, Math.floor(rect.width));
        const height = Math.max(1, Math.floor(rect.height));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const state = latestRef.current;
          const pulse = (Math.sin(nowMs * 0.006) + 1) * 0.5;
          if (state.viewMode === '2D') {
            draw2D(ctx, width, height, pulse, state);
          } else {
            draw3D(ctx, width, height, state, nowMs);
          }
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    const draw2D = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      pulse: number,
      s: typeof latestRef.current
    ) => {
      // Matte dark charcoal slate background
      ctx.fillStyle = '#111316';
      ctx.fillRect(0, 0, w, h);

      const padX = 240;
      const padY = 64;
      const baseScale = Math.min(
        Math.max(12, (w - padX) / ARENA_WIDTH),
        Math.max(12, (h - padY) / ARENA_DEPTH)
      );
      const scale = baseScale * zoom2DRef.current;
      const centerWorldX = s.followDrone ? s.telemetry.pose.x : ARENA_WIDTH / 2 - pan2DRef.current.x;
      const centerWorldY = s.followDrone ? s.telemetry.pose.y : ARENA_DEPTH / 2 - pan2DRef.current.y;

      const toSx = (wx: number) => w / 2 + (wx - centerWorldX) * scale;
      const toSy = (wy: number) => h / 2 - (wy - centerWorldY) * scale;

      transform2DRef.current = { scale, ox: w / 2 - centerWorldX * scale, oy: h / 2 + centerWorldY * scale };

      const ax0 = toSx(0);
      const ay0 = toSy(ARENA_DEPTH);
      const aw = ARENA_WIDTH * scale;
      const ah = ARENA_DEPTH * scale;

      // Subtle explored arena floor
      ctx.fillStyle = '#16191d';
      ctx.fillRect(ax0, ay0, aw, ah);

      // 6 x (2m x 2m) Green Survivor Rooms (S1..S6 from Annexure 5)
      for (const room of SURVIVOR_ROOMS) {
        const rx = toSx(room.x);
        const ry = toSy(room.y + room.h);
        const rw = room.w * scale;
        const rh = room.h * scale;
        ctx.fillStyle = 'rgba(74, 222, 128, 0.12)';
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.30)';
        ctx.lineWidth = 1;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);

        ctx.fillStyle = 'rgba(134, 239, 172, 0.65)';
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(room.code, rx + rw / 2, ry + rh / 2 + 3.5);
      }

      // Clean low-contrast 1m grid
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= ARENA_WIDTH; gx++) {
        const sx = Math.round(toSx(gx)) + 0.5;
        ctx.strokeStyle = gx % 5 === 0 ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.025)';
        ctx.beginPath();
        ctx.moveTo(sx, ay0);
        ctx.lineTo(sx, ay0 + ah);
        ctx.stroke();

        if (gx % 5 === 0 && scale > 16) {
          ctx.fillStyle = '#5c626d';
          ctx.font = '500 9.5px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${gx}m`, sx, ay0 + ah + 14);
        }
      }
      for (let gy = 0; gy <= ARENA_DEPTH; gy++) {
        const sy = Math.round(toSy(gy)) + 0.5;
        ctx.strokeStyle = gy % 5 === 0 ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.025)';
        ctx.beginPath();
        ctx.moveTo(ax0, sy);
        ctx.lineTo(ax0 + aw, sy);
        ctx.stroke();

        if (gy % 5 === 0 && scale > 16) {
          ctx.fillStyle = '#5c626d';
          ctx.font = '500 9.5px Inter, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`${gy}m`, ax0 - 7, sy + 3);
        }
      }

      // Low-texture smoke corridor warning zone
      for (const z of LOW_TEXTURE_ZONES) {
        const zx = toSx(z.x);
        const zy = toSy(z.y + z.h);
        const zw = z.w * scale;
        const zh = z.h * scale;

        ctx.save();
        ctx.beginPath();
        ctx.rect(zx, zy, zw, zh);
        ctx.fillStyle = 'rgba(229, 154, 110, 0.06)';
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(229, 154, 110, 0.14)';
        ctx.lineWidth = 1;
        for (let d = -zh; d < zw + zh; d += 12) {
          ctx.beginPath();
          ctx.moveTo(zx + d, zy + zh);
          ctx.lineTo(zx + d + zh, zy);
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(229, 154, 110, 0.42)';
        ctx.lineWidth = 1;
        ctx.strokeRect(zx, zy, zw, zh);
        ctx.restore();

        if (scale > 22) {
          ctx.fillStyle = 'rgba(229, 154, 110, 0.78)';
          ctx.font = '500 9px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(z.label, zx + zw / 2, zy + 13);
        }
      }

      // Nav2 Costmap Inflation
      if (s.showCostmap) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(ax0, ay0, aw, ah);
        ctx.clip();
        const inf = COSTMAP_INFLATION * scale;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.055)';
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
        ctx.lineWidth = 0.8;
        for (const o of ARENA_OBSTACLES) {
          const ox = toSx(o.x) - inf;
          const oy = toSy(o.y + o.h) - inf;
          const ow = o.w * scale + inf * 2;
          const oh = o.h * scale + inf * 2;
          ctx.fillRect(ox, oy, ow, oh);
          ctx.strokeRect(ox, oy, ow, oh);
        }
        ctx.restore();
      }

      // Sector labels
      if (scale > 20) {
        for (const r of ROOM_LABELS) {
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.font = '500 9.5px Inter, sans-serif';
          ctx.fillText(`${r.code} · ${r.name}`, toSx(r.x), toSy(r.y));
        }
      }

      // Raycasted OAK-D Lite FOV Frustum
      const { pose, navSource, links } = s.telemetry;
      if (s.showFov && links.oakd.connected) {
        const rays = 44;
        const half = CAMERA_HFOV_RAD / 2;
        const dsx = toSx(pose.x);
        const dsy = toSy(pose.y);
        const isFb = navSource === 'FLOW_TOF_FALLBACK';

        ctx.beginPath();
        ctx.moveTo(dsx, dsy);
        const hitPts: Array<[number, number]> = [];
        for (let i = 0; i <= rays; i++) {
          const ang = pose.yawRad - half + (i / rays) * CAMERA_HFOV_RAD;
          const hit = castArenaRay(pose.x, pose.y, ang, isFb ? 4.2 : CAMERA_MAX_RANGE_M);
          const hx = toSx(hit.x);
          const hy = toSy(hit.y);
          ctx.lineTo(hx, hy);
          if (hit.obstacle) hitPts.push([hx, hy]);
        }
        ctx.closePath();

        const grad = ctx.createRadialGradient(dsx, dsy, 4, dsx, dsy, (isFb ? 4.2 : CAMERA_MAX_RANGE_M) * scale);
        if (isFb) {
          grad.addColorStop(0, 'rgba(229, 154, 110, 0.20)');
          grad.addColorStop(1, 'rgba(229, 154, 110, 0.015)');
        } else {
          grad.addColorStop(0, 'rgba(143, 168, 232, 0.20)');
          grad.addColorStop(1, 'rgba(143, 168, 232, 0.015)');
        }
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.fillStyle = isFb ? 'rgba(229, 154, 110, 0.65)' : 'rgba(143, 168, 232, 0.72)';
        for (let i = 0; i < hitPts.length; i++) {
          ctx.fillRect(hitPts[i][0] - 1.2, hitPts[i][1] - 1.2, 2.4, 2.4);
        }
      }

      // Architectural Walls / Pillars / Debris
      for (const o of ARENA_OBSTACLES) {
        const ox = toSx(o.x);
        const oy = toSy(o.y + o.h);
        const ow = o.w * scale;
        const oh = o.h * scale;
        if (o.kind === 'wall') {
          ctx.fillStyle = '#262930';
          ctx.strokeStyle = '#484e5a';
          ctx.lineWidth = 1.2;
        } else if (o.kind === 'pillar') {
          ctx.fillStyle = '#2d3139';
          ctx.strokeStyle = '#5a6170';
          ctx.lineWidth = 1.2;
        } else if (o.kind === 'debris') {
          ctx.fillStyle = '#2d2925';
          ctx.strokeStyle = '#6c6257';
          ctx.lineWidth = 1;
        } else {
          ctx.fillStyle = '#232b32';
          ctx.strokeStyle = '#4a5c6c';
          ctx.lineWidth = 1;
        }
        ctx.fillRect(ox, oy, ow, oh);
        ctx.strokeRect(ox, oy, ow, oh);
      }

      // Periwinkle Route Ribbon & Numbered Square Waypoint Badges (like reference photo)
      if (s.showWaypoints && s.waypoints.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(143, 168, 232, 0.58)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        s.waypoints.forEach((wp, i) => {
          const sx = toSx(wp.x);
          const sy = toSy(wp.y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.restore();

        for (const wp of s.waypoints) {
          const sx = toSx(wp.x);
          const sy = toSy(wp.y);
          const isActive = wp.id === s.telemetry.activeWaypointId && s.telemetry.flightMode === 'AUTO';

          if (isActive) {
            ctx.beginPath();
            ctx.arc(sx, sy, 12 + pulse * 4, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(143, 168, 232, ${0.55 - pulse * 0.35})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          const size = isActive ? 18 : 15;
          const r = 4;
          const bx = sx - size / 2;
          const by = sy - size / 2;

          ctx.fillStyle = isActive ? '#8fa8e8' : wp.reached ? '#6476a6' : '#3d4558';
          ctx.strokeStyle = isActive ? '#ffffff' : 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, size, size, r);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isActive ? '#111316' : '#f1f3f5';
          ctx.font = '600 9.5px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(wp.id), sx, sy + 0.5);
          ctx.textBaseline = 'alphabetic';
        }
      }

      // Guided Click-to-Fly Goal
      if (s.telemetry.guidedGoal) {
        const g = s.telemetry.guidedGoal;
        const gx = toSx(g.x);
        const gy = toSy(g.y);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(229, 154, 110, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(toSx(pose.x), toSy(pose.y));
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#e59a6e';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(gx, gy, 7 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f3b692';
        ctx.font = '500 10px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Go to (${g.x.toFixed(1)}, ${g.y.toFixed(1)})`, gx + 10, gy - 6);
        ctx.restore();
      }

      // Launch Area Pad (2ft x 2ft outside bottom-left entrance)
      const hx = toSx(HOME_POSITION.x);
      const hy = toSy(HOME_POSITION.y);
      const padPx = Math.max(16, 0.65 * scale);
      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(hx - padPx / 2, hy - padPx / 2, padPx, padPx, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#86efac';
      ctx.font = '600 9.5px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('LAUNCH AREA', hx + padPx / 2 + 6, hy + 3.5);

      // Trajectory History
      if (s.trajectory.length >= 2) {
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < s.trajectory.length; i++) {
          const a = s.trajectory[i - 1];
          const b = s.trajectory[i];
          const isFb = b.navSource === 'FLOW_TOF_FALLBACK';
          ctx.strokeStyle = isFb ? '#e59a6e' : '#a8bcf0';
          ctx.beginPath();
          ctx.moveTo(toSx(a.x), toSy(a.y));
          ctx.lineTo(toSx(b.x), toSy(b.y));
          ctx.stroke();
        }
        const last = s.trajectory[s.trajectory.length - 1];
        ctx.strokeStyle = navSource === 'FLOW_TOF_FALLBACK' ? '#e59a6e' : '#a8bcf0';
        ctx.beginPath();
        ctx.moveTo(toSx(last.x), toSy(last.y));
        ctx.lineTo(toSx(pose.x), toSy(pose.y));
        ctx.stroke();
      }

      // Target Markers
      const hits: ScreenMarkerHit[] = [];
      for (const t of s.targets) {
        const sx = toSx(t.x);
        const sy = toSy(t.y);
        hits.push({ id: t.id, sx, sy });

        const isNew = t.dedupStatus === 'NEW';
        const isLogged = t.dedupStatus === 'LOGGED';
        const isSel = t.id === s.selectedTargetId;
        const color = isNew ? '#ef4444' : isLogged ? '#34d399' : '#e59a6e';

        if (isSel) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(sx, sy, DEDUP_RADIUS_M * scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (isNew || isSel) {
          ctx.beginPath();
          ctx.arc(sx, sy, 8 + pulse * 8, 0, Math.PI * 2);
          ctx.strokeStyle = isNew
            ? `rgba(239, 68, 68, ${0.8 - pulse * 0.6})`
            : `rgba(143, 168, 232, ${0.8 - pulse * 0.5})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : '#141619';
        ctx.lineWidth = isSel ? 2 : 1.5;
        ctx.stroke();

        const tag = `${t.id} · ${Math.round(t.confidence * 100)}%`;
        ctx.font = '500 10px Inter, sans-serif';
        const tw = ctx.measureText(tag).width + 10;
        const bx = sx + 10;
        const by = sy - 11;
        ctx.fillStyle = 'rgba(24, 26, 30, 0.92)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 17, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f1f3f5';
        ctx.textAlign = 'left';
        ctx.fillText(tag, bx + 5, by + 11.5);
      }
      markerHitsRef.current = hits;

      // AirMouse Quad-X Vehicle Sprite
      const dx = toSx(pose.x);
      const dy = toSy(pose.y);
      const bodyColor = navSource === 'FLOW_TOF_FALLBACK' ? '#e59a6e' : '#f1f3f5';

      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(-pose.yawRad);

      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-9, -9);
      ctx.lineTo(9, 9);
      ctx.moveTo(9, -9);
      ctx.lineTo(-9, 9);
      ctx.stroke();

      const spinAngle = s.telemetry.armState === 'ARMED' ? (performance.now() * 0.025) % (Math.PI * 2) : 0;
      const rotorCoords: Array<[number, number, boolean]> = [
        [9, -9, true],
        [9, 9, true],
        [-9, -9, false],
        [-9, 9, false],
      ];
      for (const [rx, ry, isFront] of rotorCoords) {
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 22, 26, 0.85)';
        ctx.fill();
        ctx.strokeStyle = s.telemetry.armState === 'KILLED' ? '#ef4444' : isFront ? '#8fa8e8' : '#7a808a';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (s.telemetry.armState === 'ARMED') {
          ctx.beginPath();
          ctx.moveTo(rx + Math.cos(spinAngle) * 3.5, ry + Math.sin(spinAngle) * 3.5);
          ctx.lineTo(rx - Math.cos(spinAngle) * 3.5, ry - Math.sin(spinAngle) * 3.5);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(3, -3.8);
      ctx.lineTo(-5.5, -3.2);
      ctx.lineTo(-5.5, 3.2);
      ctx.lineTo(3, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Floating Dark Translucent Callout Card above Drone (matching Photo 1!)
      const cardW = 104;
      const cardH = 54;
      const cx = dx - cardW / 2;
      const cy = dy - cardH - 22;
      ctx.fillStyle = 'rgba(24, 26, 31, 0.9)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#8c929c';
      ctx.font = '400 9.5px Inter, sans-serif';
      ctx.fillText('AGL / ToF', cx + 9, cy + 14);
      ctx.fillStyle = '#f1f3f5';
      ctx.font = '600 11px Inter, sans-serif';
      ctx.fillText(`${pose.z.toFixed(2)} m`, cx + 9, cy + 27);

      ctx.fillStyle = navSource === 'FLOW_TOF_FALLBACK' ? '#e59a6e' : '#8fa8e8';
      ctx.font = '500 9px Inter, sans-serif';
      ctx.fillText(navSource === 'FLOW_TOF_FALLBACK' ? 'Flow+ToF' : 'EKF3 VIO', cx + 9, cy + 40);
      ctx.fillStyle = '#d5d8de';
      ctx.font = '500 9.5px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${pose.groundSpeed.toFixed(2)} m/s`, cx + cardW - 9, cy + 40);

      // Hover crosshair in GUIDED mode
      const hc = hoverCoordRef.current;
      if (s.telemetry.flightMode === 'GUIDED' && hc) {
        const hsx = toSx(hc.x);
        const hsy = toSy(hc.y);
        const blocked = isPointBlocked(hc.x, hc.y, 0.35);
        ctx.strokeStyle = blocked ? 'rgba(239, 68, 68, 0.75)' : 'rgba(229, 154, 110, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(hsx, hsy, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const draw3D = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      s: typeof latestRef.current,
      nowMs: number
    ) => {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#111316');
      bgGrad.addColorStop(1, '#181b20');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      const { yaw, pitch, zoom } = orbit3DRef.current;
      const focusX = s.followDrone ? s.telemetry.pose.x : ARENA_WIDTH / 2;
      const focusY = s.followDrone ? s.telemetry.pose.y : ARENA_DEPTH / 2;
      const focusZ = 0.85;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const fov = Math.min(w, h) * 1.05 * zoom;
      const camDist = 19.5;

      const project = (wx: number, wy: number, wz: number) => {
        const rx = wx - focusX;
        const ry = wy - focusY;
        const rz = wz - focusZ;

        const x1 = rx * cosY - ry * sinY;
        const y1 = rx * sinY + ry * cosY;

        const y2 = y1 * cosP - rz * sinP;
        const z2 = y1 * sinP + rz * cosP;

        const depth = camDist + z2;
        if (depth < 1.2) return null;
        const k = fov / depth;
        return {
          sx: w / 2 + x1 * k,
          sy: h / 2 - y2 * k,
          depth,
          scale: k,
        };
      };

      const c0 = project(0, 0, 0);
      const c1 = project(ARENA_WIDTH, 0, 0);
      const c2 = project(ARENA_WIDTH, ARENA_DEPTH, 0);
      const c3 = project(0, ARENA_DEPTH, 0);
      if (c0 && c1 && c2 && c3) {
        ctx.fillStyle = 'rgba(24, 27, 32, 0.9)';
        ctx.beginPath();
        ctx.moveTo(c0.sx, c0.sy);
        ctx.lineTo(c1.sx, c1.sy);
        ctx.lineTo(c2.sx, c2.sy);
        ctx.lineTo(c3.sx, c3.sy);
        ctx.closePath();
        ctx.fill();
      }

      // 3D Green Survivor Rooms (S1..S6) & Launch Area
      for (const room of SURVIVOR_ROOMS) {
        const r0 = project(room.x, room.y, 0.01);
        const r1 = project(room.x + room.w, room.y, 0.01);
        const r2 = project(room.x + room.w, room.y + room.h, 0.01);
        const r3 = project(room.x, room.y + room.h, 0.01);
        if (r0 && r1 && r2 && r3) {
          ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
          ctx.beginPath();
          ctx.moveTo(r0.sx, r0.sy);
          ctx.lineTo(r1.sx, r1.sy);
          ctx.lineTo(r2.sx, r2.sy);
          ctx.lineTo(r3.sx, r3.sy);
          ctx.closePath();
          ctx.fill();
        }
      }
      const lp = project(HOME_POSITION.x, HOME_POSITION.y, 0.01);
      if (lp) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(lp.sx, lp.sy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.lineWidth = 1;
      for (let gx = 0; gx <= ARENA_WIDTH; gx += 2) {
        const a = project(gx, 0, 0);
        const b = project(gx, ARENA_DEPTH, 0);
        if (!a || !b) continue;
        ctx.strokeStyle = gx === 0 || gx === ARENA_WIDTH ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.05)';
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      for (let gy = 0; gy <= ARENA_DEPTH; gy += 1.5) {
        const a = project(0, gy, 0);
        const b = project(ARENA_WIDTH, gy, 0);
        if (!a || !b) continue;
        ctx.strokeStyle = gy === 0 || gy === ARENA_DEPTH ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.05)';
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }

      for (const z of LOW_TEXTURE_ZONES) {
        const p0 = project(z.x, z.y, 0.02);
        const p1 = project(z.x + z.w, z.y, 0.02);
        const p2 = project(z.x + z.w, z.y + z.h, 0.02);
        const p3 = project(z.x, z.y + z.h, 0.02);
        if (p0 && p1 && p2 && p3) {
          ctx.fillStyle = 'rgba(229, 154, 110, 0.12)';
          ctx.strokeStyle = 'rgba(229, 154, 110, 0.48)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.lineTo(p3.sx, p3.sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      for (const o of ARENA_OBSTACLES) {
        const hVis = o.kind === 'wall' ? Math.min(2.1, o.heightM) : o.heightM;
        const b0 = project(o.x, o.y, 0);
        const b1 = project(o.x + o.w, o.y, 0);
        const b2 = project(o.x + o.w, o.y + o.h, 0);
        const b3 = project(o.x, o.y + o.h, 0);
        const t0 = project(o.x, o.y, hVis);
        const t1 = project(o.x + o.w, o.y, hVis);
        const t2 = project(o.x + o.w, o.y + o.h, hVis);
        const t3 = project(o.x, o.y + o.h, hVis);
        if (!b0 || !b1 || !b2 || !b3 || !t0 || !t1 || !t2 || !t3) continue;

        ctx.strokeStyle =
          o.kind === 'debris'
            ? 'rgba(166, 150, 130, 0.28)'
            : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(b0.sx, b0.sy); ctx.lineTo(b1.sx, b1.sy); ctx.lineTo(b2.sx, b2.sy); ctx.lineTo(b3.sx, b3.sy); ctx.closePath();
        ctx.moveTo(t0.sx, t0.sy); ctx.lineTo(t1.sx, t1.sy); ctx.lineTo(t2.sx, t2.sy); ctx.lineTo(t3.sx, t3.sy); ctx.closePath();
        ctx.moveTo(b0.sx, b0.sy); ctx.lineTo(t0.sx, t0.sy);
        ctx.moveTo(b1.sx, b1.sy); ctx.lineTo(t1.sx, t1.sy);
        ctx.moveTo(b2.sx, b2.sy); ctx.lineTo(t2.sx, t2.sy);
        ctx.moveTo(b3.sx, b3.sy); ctx.lineTo(t3.sx, t3.sy);
        ctx.stroke();
      }

      const { pose, navSource } = s.telemetry;
      for (let i = 0; i < STATIC_POINT_CLOUD.length; i++) {
        const pt = STATIC_POINT_CLOUD[i];
        const zClamped = pt.kind === 'wall' ? pt.z * 0.68 : pt.z;
        const pr = project(pt.x, pt.y, zClamped);
        if (!pr) continue;

        const nearDrone = Math.hypot(pt.x - pose.x, pt.y - pose.y) < 5.6;
        if (nearDrone) {
          ctx.fillStyle = navSource === 'FLOW_TOF_FALLBACK' ? 'rgba(229, 154, 110, 0.78)' : 'rgba(143, 168, 232, 0.85)';
        } else {
          ctx.fillStyle = 'rgba(160, 170, 185, 0.35)';
        }
        const sz = nearDrone ? 2.1 : 1.5;
        ctx.fillRect(pr.sx - sz * 0.5, pr.sy - sz * 0.5, sz, sz);
      }

      if (s.showWaypoints) {
        ctx.strokeStyle = 'rgba(143, 168, 232, 0.58)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        let started = false;
        for (const wp of s.waypoints) {
          const pr = project(wp.x, wp.y, wp.z);
          if (!pr) continue;
          if (!started) { ctx.moveTo(pr.sx, pr.sy); started = true; }
          else ctx.lineTo(pr.sx, pr.sy);
        }
        ctx.stroke();

        for (const wp of s.waypoints) {
          const top = project(wp.x, wp.y, wp.z);
          const bot = project(wp.x, wp.y, 0);
          if (!top || !bot) continue;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(bot.sx, bot.sy);
          ctx.lineTo(top.sx, top.sy);
          ctx.stroke();
          ctx.fillStyle = wp.id === s.telemetry.activeWaypointId ? '#8fa8e8' : '#3d4558';
          ctx.beginPath();
          ctx.roundRect(top.sx - 6, top.sy - 6, 12, 12, 3);
          ctx.fill();
          ctx.fillStyle = '#f1f3f5';
          ctx.font = '600 8px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(wp.id), top.sx, top.sy + 3);
        }
      }

      if (s.trajectory.length >= 2) {
        ctx.lineWidth = 2.4;
        for (let i = 1; i < s.trajectory.length; i++) {
          const a = project(s.trajectory[i - 1].x, s.trajectory[i - 1].y, s.trajectory[i - 1].z);
          const b = project(s.trajectory[i].x, s.trajectory[i].y, s.trajectory[i].z);
          if (!a || !b) continue;
          ctx.strokeStyle = s.trajectory[i].navSource === 'FLOW_TOF_FALLBACK' ? '#e59a6e' : '#a8bcf0';
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }
      }

      const hits: ScreenMarkerHit[] = [];
      for (const t of s.targets) {
        const base = project(t.x, t.y, 0);
        const top = project(t.x, t.y, t.z + 0.95);
        const body = project(t.x, t.y, t.z);
        if (!base || !top || !body) continue;
        hits.push({ id: t.id, sx: top.sx, sy: top.sy });

        const isNew = t.dedupStatus === 'NEW';
        const isLogged = t.dedupStatus === 'LOGGED';
        const color = isNew ? '#ef4444' : isLogged ? '#34d399' : '#e59a6e';

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(base.sx, base.sy);
        ctx.lineTo(top.sx, top.sy);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(body.sx, body.sy, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        const label = `${t.id}`;
        ctx.font = '600 9.5px Inter, sans-serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(24, 26, 30, 0.92)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(top.sx - tw / 2, top.sy - 18, tw, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.fillText(label, top.sx, top.sy - 6.5);
      }
      markerHitsRef.current = hits;

      const droneTop = project(pose.x, pose.y, pose.z);
      const droneFloor = project(pose.x, pose.y, 0);
      if (droneTop && droneFloor) {
        const accent = navSource === 'FLOW_TOF_FALLBACK' ? '#e59a6e' : '#8fa8e8';
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(droneTop.sx, droneTop.sy);
        ctx.lineTo(droneFloor.sx, droneFloor.sy);
        ctx.stroke();
        ctx.restore();

        const armLen = 0.42;
        const armAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
        const pts = armAngles.map((a) =>
          project(pose.x + Math.cos(pose.yawRad + a) * armLen, pose.y + Math.sin(pose.yawRad + a) * armLen, pose.z)
        );
        ctx.strokeStyle = '#f1f3f5';
        ctx.lineWidth = 2.2;
        if (pts[0] && pts[2]) {
          ctx.beginPath();
          ctx.moveTo(pts[0].sx, pts[0].sy);
          ctx.lineTo(pts[2].sx, pts[2].sy);
          ctx.stroke();
        }
        if (pts[1] && pts[3]) {
          ctx.beginPath();
          ctx.moveTo(pts[1].sx, pts[1].sy);
          ctx.lineTo(pts[3].sx, pts[3].sy);
          ctx.stroke();
        }
        pts.forEach((rp, idx) => {
          if (!rp) return;
          ctx.beginPath();
          ctx.arc(rp.sx, rp.sy, 4.2 + (s.telemetry.armState === 'ARMED' ? Math.sin(nowMs * 0.03 + idx) * 0.35 : 0), 0, Math.PI * 2);
          ctx.strokeStyle = idx === 0 || idx === 3 ? accent : '#8c929c';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(droneTop.sx, droneTop.sy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const screenToWorld2D = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { scale, ox, oy } = transform2DRef.current;
    return {
      sx,
      sy,
      wx: (sx - ox) / scale,
      wy: (oy - sy) / scale,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (viewMode === '2D') {
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        initA: pan2DRef.current.x,
        initB: pan2DRef.current.y,
      };
    } else {
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        initA: orbit3DRef.current.yaw,
        initB: orbit3DRef.current.pitch,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (viewMode === '2D') {
      const pt = screenToWorld2D(e.clientX, e.clientY);
      if (pt && pt.wx >= 0 && pt.wx <= ARENA_WIDTH && pt.wy >= 0 && pt.wy <= ARENA_DEPTH) {
        hoverCoordRef.current = { x: pt.wx, y: pt.wy };
      } else {
        hoverCoordRef.current = null;
      }
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }

    if (viewMode === '2D') {
      setFollowDrone(false);
      const { scale } = transform2DRef.current;
      pan2DRef.current = {
        x: clamp(dragRef.current.initA + dx / scale, -14, 14),
        y: clamp(dragRef.current.initB - dy / scale, -10, 10),
      };
    } else {
      orbit3DRef.current.yaw = dragRef.current.initA - dx * 0.008;
      orbit3DRef.current.pitch = clamp(dragRef.current.initB + dy * 0.007, 0.22, 1.42);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    let nearestId: string | null = null;
    let nearestDist = 20;
    for (const m of markerHitsRef.current) {
      const d = Math.hypot(m.sx - sx, m.sy - sy);
      if (d < nearestDist) {
        nearestDist = d;
        nearestId = m.id;
      }
    }
    if (nearestId) {
      onSelectTarget(nearestId === selectedTargetId ? null : nearestId);
      return;
    }

    if (viewMode === '2D' && telemetry.flightMode === 'GUIDED' && telemetry.armState === 'ARMED') {
      const pt = screenToWorld2D(e.clientX, e.clientY);
      if (pt && !isPointBlocked(pt.wx, pt.wy, 0.35)) {
        onSetGuidedGoal(+pt.wx.toFixed(2), +pt.wy.toFixed(2), Math.max(1.2, +telemetry.pose.z.toFixed(2)));
        return;
      }
    }

    if (selectedTargetId) onSelectTarget(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    handleZoomStep(factor);
  };

  const selectedTarget = targets.find((t) => t.id === selectedTargetId) ?? null;
  const hdg = Math.round(headingDegFromYaw(telemetry.pose.yawRad));

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-[#111316]">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.active = false;
          hoverCoordRef.current = null;
        }}
        onWheel={handleWheel}
        className={`w-full h-full block touch-none ${
          telemetry.flightMode === 'GUIDED' && viewMode === '2D'
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Guided Mode Helper Callout */}
      {telemetry.flightMode === 'GUIDED' && viewMode === '2D' && telemetry.armState === 'ARMED' && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-lg gcs-hud-card px-3 py-1.5 text-[11px] font-medium text-[#e8eaed]">
          <Navigation className="h-3.5 w-3.5 text-[#e59a6e]" />
          <span>Guided mode — click free floor space to command setpoint</span>
        </div>
      )}

      {/* Top-Right Map Controls + Circular Compass Dial (matching Photo 1 & 2) */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-2 z-10">
        <div className="gcs-hud-card rounded-xl p-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setFollowDrone((v) => !v)}
            title="Lock camera on AirMouse"
            className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors ${
              followDrone ? 'bg-[#8fa8e8]/25 text-[#8fa8e8]' : 'text-[#9ba1ab] hover:text-white'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange(viewMode === '2D' ? '3D' : '2D')}
            title={`Switch to ${viewMode === '2D' ? '3D' : '2D'} view`}
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[#9ba1ab] hover:text-white transition-colors"
          >
            {viewMode === '2D' ? <Box className="h-3.5 w-3.5" /> : <Grid2x2 className="h-3.5 w-3.5" />}
          </button>
          <div className="h-4 w-px bg-white/[0.08] mx-0.5" />
          <button
            type="button"
            onClick={() => handleZoomStep(1.18)}
            title="Zoom in"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[#9ba1ab] hover:text-white transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(0.84)}
            title="Zoom out"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[#9ba1ab] hover:text-white transition-colors"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter viewport"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[#9ba1ab] hover:text-white transition-colors"
          >
            <LocateFixed className="h-3.5 w-3.5" />
          </button>
        </div>

        <CompassDial headingDeg={hdg} />
      </div>

      {/* Compact Target Confirmation Legend Pill */}
      <div
        className="pointer-events-auto hidden md:flex items-center gap-3 absolute bottom-3 left-1/2 -translate-x-1/2 z-10 gcs-hud-card rounded-lg px-3 py-1.5 text-[10.5px] text-[#c2c7d0] select-none"
        title="Header badge counts Confirmed (verified & deduplicated) targets only. Pending detections and unvisited rooms are shown dimmed on the map."
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>Confirmed</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#e59a6e]" />
          <span>Pending</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/20 border border-emerald-400/45" />
          <span className="text-[#8c929c]">Room S1–S6</span>
        </span>
      </div>

      {/* Selected Target Inspection Card */}
      {selectedTarget && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-72 rounded-xl gcs-hud-card p-3.5 z-20">
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/[0.08]">
            <div>
              <div className="flex items-center gap-1.5">
                <MapPin
                  className={`h-3.5 w-3.5 ${
                    selectedTarget.dedupStatus === 'NEW'
                      ? 'text-red-400'
                      : selectedTarget.dedupStatus === 'LOGGED'
                        ? 'text-emerald-400'
                        : 'text-[#e59a6e]'
                  }`}
                />
                <span className="text-[12.5px] font-semibold text-[#f1f3f5]">{selectedTarget.id}</span>
                <span className="text-[10.5px] text-[#8c929c]">· {selectedTarget.dedupStatus}</span>
              </div>
              <div className="text-[11px] text-[#9ba1ab] mt-0.5">
                {selectedTarget.label} ({selectedTarget.posture.replace('_', ' ')})
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTarget(null)}
              className="p-0.5 text-[#7a808a] hover:text-white"
              aria-label="Close target inspector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 my-2.5 text-center tabular-nums">
            <div className="gcs-recess rounded-lg py-1.5">
              <div className="text-[9px] text-[#7a808a]">X</div>
              <div className="text-[11.5px] text-[#f1f3f5] font-semibold">{selectedTarget.x.toFixed(2)}m</div>
            </div>
            <div className="gcs-recess rounded-lg py-1.5">
              <div className="text-[9px] text-[#7a808a]">Y</div>
              <div className="text-[11.5px] text-[#f1f3f5] font-semibold">{selectedTarget.y.toFixed(2)}m</div>
            </div>
            <div className="gcs-recess rounded-lg py-1.5">
              <div className="text-[9px] text-[#7a808a]">Z</div>
              <div className="text-[11.5px] text-[#8fa8e8] font-semibold">{selectedTarget.z.toFixed(2)}m</div>
            </div>
          </div>

          <div className="space-y-1 text-[11px] tabular-nums text-[#c2c7d0]">
            <div className="flex justify-between">
              <span className="text-[#7a808a]">Confidence</span>
              <span>{Math.round(selectedTarget.confidence * 100)}% (±{selectedTarget.uncertaintyM.toFixed(2)}m)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#7a808a]">Deduplication</span>
              <span>{selectedTarget.sightings} sightings ({selectedTarget.mergedDuplicates} merged)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#7a808a]">First seen</span>
              <span>T+{formatMissionTime(selectedTarget.firstSeenSec)}</span>
            </div>
          </div>

          <div className="mt-3 pt-2 border-t border-white/[0.08] flex items-center justify-between">
            <span className="text-[10px] text-[#7a808a]">Cluster {DEDUP_RADIUS_M}m</span>
            {selectedTarget.dedupStatus !== 'LOGGED' ? (
              <button
                type="button"
                onClick={() => onAcknowledgeTarget(selectedTarget.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#e59a6e] hover:bg-[#eba880] text-[#17191d] text-[11px] font-semibold transition-colors"
              >
                <CheckCircle2 className="h-3 w-3" />
                Verify &amp; Log
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                <CheckCircle2 className="h-3 w-3" />
                Verified
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
