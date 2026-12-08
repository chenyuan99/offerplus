export function importDocxInWorker(document: ArrayBuffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./resumeDocx.worker.ts', import.meta.url), { type: 'module' });
    function finish() {
      clearTimeout(timeout);
      worker.terminate();
    }
    const timeout = setTimeout(() => {
      finish();
      reject(new Error('Resume import took too long. Try a smaller file.'));
    }, 15_000);
    worker.onmessage = (event: MessageEvent<{ text?: string; error?: string }>) => {
      finish();
      if (typeof event.data.text === 'string') resolve(event.data.text);
      else reject(new Error(event.data.error || 'Could not read the DOCX file.'));
    };
    worker.onerror = () => {
      finish();
      reject(new Error('Could not start the local resume parser.'));
    };
    worker.postMessage(document, [document]);
  });
}
