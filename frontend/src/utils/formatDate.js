// One date format for the whole site, chosen for non-technical users:
// "Fri, 8 Jan 2027" — weekday, day, month name, year, nothing ambiguous.
// Numeric dates like 08/01/2027 are never shown: 8 Jan vs 1 Aug is
// confusing, and a bare number date hides which is day and which is month.
// Dates arrive as "YYYY-MM-DD" calendar dates, so parse the parts
// directly instead of `new Date(value)` — that parses as UTC midnight
// and can shift the day in some timezones.
export function formatFriendlyDate(value) {
  if (!value) return '—';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    }
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
