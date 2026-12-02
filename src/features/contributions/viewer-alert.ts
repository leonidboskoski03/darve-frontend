/** Design preview: hide guest-proof noise that blocks understanding the pay UI. */
const HIDDEN =
  'Private browser access is unavailable. A checkout reference alone cannot restore access.';

export function viewerAlert(message: string | null | undefined) {
  if (!message || message === HIDDEN) return null;
  return message;
}
