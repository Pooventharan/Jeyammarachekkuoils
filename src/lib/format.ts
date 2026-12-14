const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatPaise = (paise: number) => inr.format(paise / 100);

const ist = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
/** SQLite stores UTC ISO strings; show them in Indian time. */
export const formatDate = (iso: string | null | undefined) => (iso ? ist.format(new Date(iso)) : '—');
export const formatMobile = (m: string) => `${m.slice(0, 5)} ${m.slice(5)}`;
