import type { ChannelRecord, PostWithRelations, WeeklyScheduleSlot } from "@/lib/db/types";

export const DEFAULT_SCHEDULE_SLOTS: WeeklyScheduleSlot = {
  days: [1, 2, 3, 4, 5],
  times: ["09:00", "13:00", "19:00"],
};

function getZonedDateParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
} {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      weekday: "short",
    }).formatToParts(date);

    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(map.hour) % 24,
      minute: Number(map.minute),
      weekday: dayMap[map.weekday] ?? date.getUTCDay(),
    };
  } catch {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      weekday: date.getUTCDay(),
    };
  }
}

function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const zonedAtApprox = getZonedDateParts(approxUtc, timeZone);
  const approxAsUtc = Date.UTC(
    zonedAtApprox.year,
    zonedAtApprox.month - 1,
    zonedAtApprox.day,
    zonedAtApprox.hour,
    zonedAtApprox.minute
  );
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const diffMs = desiredAsUtc - approxAsUtc;
  return new Date(approxUtc.getTime() + diffMs);
}

export function computeNextQueueSlot(params: {
  channels: ChannelRecord[];
  existingPosts: PostWithRelations[];
  timeZone: string;
  now?: Date;
}): string {
  const now = params.now ?? new Date();
  const primaryChannel = params.channels[0];
  const schedule: WeeklyScheduleSlot =
    primaryChannel?.metadata?.scheduleSlots ?? DEFAULT_SCHEDULE_SLOTS;

  const days = schedule.days.length > 0 ? schedule.days : DEFAULT_SCHEDULE_SLOTS.days;
  const times = [...(schedule.times.length > 0 ? schedule.times : DEFAULT_SCHEDULE_SLOTS.times)].sort();

  const occupiedTimestamps = new Set(
    params.existingPosts
      .filter((p) => (p.status === "scheduled" || p.status === "queued") && p.scheduledAt)
      .map((p) => {
        const d = new Date(p.scheduledAt!);
        d.setSeconds(0, 0);
        return d.toISOString();
      })
  );

  // Scan next 21 days for the earliest free slot in the user's timezone
  const startZoned = getZonedDateParts(now, params.timeZone);
  const baseUtcDay = new Date(Date.UTC(startZoned.year, startZoned.month - 1, startZoned.day));

  for (let offset = 0; offset < 21; offset++) {
    const dayDate = new Date(baseUtcDay.getTime() + offset * 24 * 60 * 60 * 1000);
    const y = dayDate.getUTCFullYear();
    const m = dayDate.getUTCMonth() + 1;
    const d = dayDate.getUTCDate();
    const weekday = dayDate.getUTCDay();

    if (!days.includes(weekday)) continue;

    for (const timeStr of times) {
      const [hh, mm] = timeStr.split(":").map(Number);
      const candidate = zonedWallTimeToUtc(y, m, d, hh, mm, params.timeZone);
      candidate.setSeconds(0, 0);
      if (candidate.getTime() <= now.getTime() + 60_000) continue;
      if (!occupiedTimestamps.has(candidate.toISOString())) {
        return candidate.toISOString();
      }
    }
  }

  return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
}
