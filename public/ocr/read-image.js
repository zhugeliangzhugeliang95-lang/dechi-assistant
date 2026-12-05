/* Our short-lived OCR host. The parent can terminate it during model setup or recognition. */
importScripts('./tesseract.min.js')

self.onmessage = async ({ data }) => {
  self.onmessage = null
  let engine
  const base = new URL('./', self.location.href).href
  try {
    const language = data.language === 'eng' ? 'eng' : 'chi_sim'
    engine = await Tesseract.createWorker(language, 1, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: () => self.postMessage({ kind: 'error' }),
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') {
          self.postMessage({ kind: 'progress', percent: Math.round(progress * 100) })
        }
      },
    })
    await engine.setParameters({ tessedit_pageseg_mode: '11' })
    const result = await engine.recognize(new Uint8Array(data.buffer), {}, { text: true })
    self.postMessage({ kind: 'done', text: result.data.text })
  } catch {
    self.postMessage({ kind: 'error' })
  } finally {
    if (engine) await engine.terminate()
    self.close()
  }
}
