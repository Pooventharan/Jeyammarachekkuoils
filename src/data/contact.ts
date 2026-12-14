// Contact details shown on the home page.
// Fill in only what is true. Any field left empty is simply not shown, and the whole
// "Visit or call us" section stays hidden until at least one of phone, whatsapp,
// email or addressLines is filled in. Never put placeholder numbers here.
export const contact = {
  /** Digits only with country code is not needed: write it as you want it shown, e.g. '98765 43210'. */
  phone: '99409 92551',
  /** WhatsApp number as 10 digits (India). Builds a wa.me link. */
  whatsapp: '99409 92551',
  email: '',
  /** One entry per line, e.g. ['Jeyam Marachekku Oils', 'Street name', 'Kangeyam, Tamil Nadu 638701'] */
  addressLines: ['9-4b, Dharapuram Road', 'Thaneer Panthal', 'Kangayam, Tirupur', 'Tamil Nadu'],
  /** Optional link copied from Google Maps "Share". Must start with https:// */
  mapsUrl: '',
  /** e.g. 'Monday to Saturday, 9 am to 7 pm' */
  hours: '',
};

const digits = (s: string) => s.replace(/\D/g, '');

export function getContact() {
  const c = contact;
  const phoneDigits = digits(c.phone).slice(-10);
  const waDigits = digits(c.whatsapp).slice(-10);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()) ? c.email.trim() : '';
  const view = {
    phone: phoneDigits.length === 10 ? { shown: c.phone.trim(), href: `tel:+91${phoneDigits}` } : null,
    whatsapp: waDigits.length === 10 ? { href: `https://wa.me/91${waDigits}` } : null,
    email: email ? { shown: email, href: `mailto:${email}` } : null,
    addressLines: c.addressLines.map((l) => l.trim()).filter(Boolean),
    mapsUrl: /^https:\/\//.test(c.mapsUrl.trim()) ? c.mapsUrl.trim() : '',
    hours: c.hours.trim(),
  };
  const visible = Boolean(view.phone || view.whatsapp || view.email || view.addressLines.length);
  return { ...view, visible };
}
