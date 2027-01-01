import { DatePeriod } from "../types";

export const getDateRange = (currentMonthStr: string, period: DatePeriod): { start: Date; end: Date } => {
  const current = new Date(currentMonthStr);
  const year = current.getFullYear();
  const month = current.getMonth();

  if (period === "1-30") {
    const start = new Date(year, month, 1, 0, 0, 0, 0);
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  if (period === "21-20") {
    // The selected month is the month in which the period ends
    const start = new Date(year, month - 1, 21, 0, 0, 0, 0);
    const end = new Date(year, month, 20, 23, 59, 59, 999);
    return { start, end };
  }

  if (period === "25-25") {
    // Assuming 26th of prev to 25th of current
    const start = new Date(year, month - 1, 26, 0, 0, 0, 0);
    const end = new Date(year, month, 25, 23, 59, 59, 999);
    return { start, end };
  }

  // Default to 1-30
  const start = new Date(year, month, 1, 0, 0, 0, 0);
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
  return { start, end };
};

export function countCalendarDays(start: Date, end: Date): number {
  const calendarDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (calendarDay(end) - calendarDay(start)) / 86_400_000 + 1;
}

export const isDateInRange = (dateStr: string | Date, start: Date, end: Date): boolean => {
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  return d >= start && d <= end;
};

export function resolveCalendarMonth(
  period: { start: Date; end: Date },
  today: Date,
  headerMonth: Date,
): Date {
  const anchor = today >= period.start && today <= period.end ? today : headerMonth;
  return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
}

export function localDateFromYmd(ymd: string): Date {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function getLocalYmd(dateInput: string | Date): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return new Date().toISOString().split("T")[0];
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function composeDateWithTime(selectedYmd: string, originalIso?: string): Date {
  const [year, month, day] = selectedYmd.split("-").map(Number);
  if (originalIso) {
    const originalDate = new Date(originalIso);
    if (!isNaN(originalDate.getTime())) {
      const result = new Date(originalDate.getTime());
      result.setFullYear(year, month - 1, day);
      return result;
    }
  }
  const now = new Date();
  const result = new Date();
  result.setFullYear(year, month - 1, day);
  result.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
  return result;
}


export function getYearPeriodRanges(year: number, period: DatePeriod) {
  return Array.from({ length: 12 }, (_, month) =>
    getDateRange(new Date(year, month, 1).toISOString(), period),
  );
}
