export function buildExportFilename(ext: string, date: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const cleanExt = ext.replace(/^\./, '');
  return `ascii-portrait-${yyyy}${mm}${dd}-${hh}${min}.${cleanExt}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Defer revocation so the browser has started reading the blob URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
