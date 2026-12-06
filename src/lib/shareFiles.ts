export function kmzFile(filename: string, bytes: Uint8Array): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], filename, { type: 'application/vnd.google-earth.kmz' });
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareFiles(files: File[]): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files });
  if (!canShareFiles) return 'unavailable';
  try {
    await navigator.share({
      files,
      title: files.length === 1 ? files[0].name : 'Parcelas KMZ',
    });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'unavailable';
  }
}

export function downloadFiles(files: File[]): void {
  for (const file of files) downloadFile(file);
}

export async function shareOrDownload(files: File[]): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files });
  if (canShareFiles) {
    try {
      await navigator.share({
        files,
        title: files.length === 1 ? files[0].name : 'Parcelas KMZ',
      });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  for (let i = 0; i < files.length; i += 1) {
    downloadFile(files[i]);
    if (i < files.length - 1) await new Promise((resolve) => setTimeout(resolve, 450));
  }
  return 'downloaded';
}
