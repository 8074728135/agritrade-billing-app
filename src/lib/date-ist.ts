/**
 * Returns a UTC midnight Date object representing the calendar date in IST (Asia/Kolkata, UTC+05:30).
 * Ensures sellers billing between 00:00 and 05:30 IST match India's current date for DailyPrice.
 */
export function getIstDateOnly(offsetDays = 0, now: Date = new Date()): Date {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  return new Date(
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + offsetDays),
  );
}
