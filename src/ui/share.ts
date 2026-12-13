/** Share and call links. Pure functions so they can be tested without a browser. */

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** iOS Messages expects `sms:&body=`, Android expects `sms:?body=`. */
export function smsUrl(text: string, userAgent: string): string {
  const ios = /iPhone|iPad|iPod/i.test(userAgent);
  return `sms:${ios ? '&' : '?'}body=${encodeURIComponent(text)}`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}
