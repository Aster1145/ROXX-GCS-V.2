import type { DetectedTarget, MissionEvent, TelemetrySnapshot } from '../types/gcs';
import { formatMissionTime } from '../data/arena';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stampForFile(): string {
  const now = new Date();
  return now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

export function exportMissionJson(
  telemetry: TelemetrySnapshot,
  targets: DetectedTarget[],
  events: MissionEvent[]
): string {
  const payload = {
    schema: 'airmouse.gcs.snapshot/v1',
    exportedAt: new Date().toISOString(),
    mission: {
      id: telemetry.missionId,
      vehicle: telemetry.vehicleName,
      team: telemetry.teamName,
      elapsedSec: +telemetry.missionSec.toFixed(2),
      elapsedFormatted: formatMissionTime(telemetry.missionSec),
      flightMode: telemetry.flightMode,
      armState: telemetry.armState,
      activeNavSource: telemetry.navSource,
      pathLengthM: telemetry.pathLengthM,
      loopClosures: telemetry.perception.loopClosures,
      coordinateFrame: 'local_enu_meters',
    },
    hardware: {
      companion: telemetry.compute.boardName,
      flightController: `${telemetry.fc.boardName} (${telemetry.fc.firmware})`,
      visionSensor: 'Luxonis OAK-D Lite (Myriad X VPU + Onboard IMU)',
    },
    poseSnapshot: telemetry.pose,
    powerSnapshot: {
      packVoltageV: telemetry.power.packVoltage,
      remainingPct: telemetry.power.remainingPct,
      packCurrentA: telemetry.power.packCurrent,
      cellsV: telemetry.power.cells,
      radxa12vRail: telemetry.power.radxa12v,
      oakd5vRail: telemetry.power.oakd5v,
    },
    summary: {
      uniqueTargets: targets.length,
      verifiedTargets: targets.filter((t) => t.dedupStatus === 'LOGGED').length,
      unverifiedTargets: targets.filter((t) => t.dedupStatus !== 'LOGGED').length,
      totalSightingsMerged: targets.reduce((acc, t) => acc + t.mergedDuplicates, 0),
    },
    targets,
    missionEvents: [...events].reverse(),
  };

  const filename = `airmouse_nidar_snapshot_${stampForFile()}.json`;
  triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json');
  return filename;
}

function csvEscape(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTargetsCsv(targets: DetectedTarget[], events?: MissionEvent[]): string {
  const headers = [
    'target_id',
    'class',
    'posture',
    'dedup_status',
    'world_x_m',
    'world_y_m',
    'world_z_m',
    'uncertainty_m',
    'confidence',
    'sightings',
    'merged_duplicates',
    'sector',
    'detect_range_m',
    'first_seen_mission_s',
    'first_seen_iso',
    'last_seen_iso',
  ];

  const rows = targets.map((t) =>
    [
      t.id,
      t.label,
      t.posture,
      t.dedupStatus,
      t.x.toFixed(3),
      t.y.toFixed(3),
      t.z.toFixed(3),
      t.uncertaintyM.toFixed(2),
      t.confidence.toFixed(3),
      t.sightings,
      t.mergedDuplicates,
      t.roomLabel,
      t.distanceAtDetectM.toFixed(2),
      t.firstSeenSec.toFixed(1),
      t.firstSeenIso,
      t.lastSeenIso,
    ]
      .map(csvEscape)
      .join(',')
  );

  const lines = [headers.join(','), ...rows];

  if (events && events.length > 0) {
    lines.push('');
    lines.push('mission_sec,wall_time,severity,source,message');
    for (const e of [...events].reverse()) {
      lines.push(
        [e.missionSec.toFixed(1), e.wallTime, e.severity, e.source, e.message]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  const filename = `airmouse_nidar_targets_${stampForFile()}.csv`;
  triggerDownload(filename, lines.join('\n'), 'text/csv;charset=utf-8;');
  return filename;
}
