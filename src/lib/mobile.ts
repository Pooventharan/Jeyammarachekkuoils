/** Normalize an Indian mobile number to 10 digits, or return null if invalid. */
export function normalizeMobile(input: string): string | null {
  let d = String(input ?? '').replace(/[\s\-().]/g, '');
  if (/[^\d+]/.test(d)) return null;
  d = d.replace(/^\+/, '');
  if (d.startsWith('0091')) d = d.slice(4);
  else if (d.startsWith('91') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
