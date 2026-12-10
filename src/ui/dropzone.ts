export function setupDropzone(overlay: HTMLElement, onFile: (file: File) => void): () => void {
  const onDragOver = (e: DragEvent): void => {
    e.preventDefault();
    overlay.classList.add('active');
  };

  const onDragLeave = (e: DragEvent): void => {
    if (e.relatedTarget === null) {
      overlay.classList.remove('active');
    }
  };

  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    overlay.classList.remove('active');
    const file = e.dataTransfer?.files?.[0];
    if (file) onFile(file);
  };

  const onPaste = (e: ClipboardEvent): void => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          onFile(file);
          return;
        }
      }
    }
  };

  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);
  window.addEventListener('paste', onPaste);

  return () => {
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
    window.removeEventListener('paste', onPaste);
  };
}
