export const STREAK_BREAK_GAP_DAYS = 4

function dayNumberFromIst(dateIst: string): number {
  return Math.floor(Date.parse(`${dateIst}T00:00:00Z`) / 86_400_000)
}

/**
 * Calculates the active day streak from distinct IST punch-in dates (`YYYY-MM-DD`).
 * A streak continues across gaps of fewer than STREAK_BREAK_GAP_DAYS consecutive missed days,
 * and breaks (resets to 0) once STREAK_BREAK_GAP_DAYS consecutive days pass with no punch-in.
 */
export function calculateStreak(punchDatesIst: string[], todayIst: string): number {
  const uniqueDays = Array.from(new Set(punchDatesIst.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))))
    .map(dayNumberFromIst)
    .sort((a, b) => b - a)

  if (uniqueDays.length === 0) return 0

  const todayDay = dayNumberFromIst(todayIst)
  const latestDay = uniqueDays[0]

  // Consecutive completed calendar days without a punch-in since the most recent punch-in
  const missedSinceLatest = todayDay - latestDay - 1
  if (missedSinceLatest >= STREAK_BREAK_GAP_DAYS) {
    return 0
  }

  let streak = 1
  for (let i = 1; i < uniqueDays.length; i += 1) {
    const gapMissedDays = uniqueDays[i - 1] - uniqueDays[i] - 1
    if (gapMissedDays >= STREAK_BREAK_GAP_DAYS) {
      break
    }
    streak += 1
  }
  return streak
}
