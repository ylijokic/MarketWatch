// Represent a calendar day as UTC midnight for Prisma's PostgreSQL DATE mapping.
export function parseCalendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    return null;
  }
  const date = new Date(`${value}T00:00:00Z`);
  // JavaScript can roll an impossible day into the following month.
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
