/** WhatsApp share link. No phone number is set, so the traveller picks the contact. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
