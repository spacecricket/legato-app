import type { ClassValue } from 'clsx'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { DateTime } from 'luxon'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function isOverADayOld(date: Date): boolean {
  return Date.now() - date.getTime() > ONE_DAY_MS
}

export function formatTimestamp(date: Date, { weekday = false }: { weekday?: boolean } = {}) {
  const dt = DateTime.fromJSDate(date)
  if (!dt.isValid) return ''

  return dt.hasSame(DateTime.now(), 'day')
    ? dt.toLocaleString(DateTime.TIME_SIMPLE)
    : dt.toLocaleString(weekday ? DateTime.DATETIME_MED_WITH_WEEKDAY : DateTime.DATE_SHORT)
}
