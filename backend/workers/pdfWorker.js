const { workerData, parentPort } = require('worker_threads');

// Loaded inside the worker so the heavy pdfjs init stays off the main thread
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

pdfParse(Buffer.from(workerData.buffer))
  .then((data) => parentPort.postMessage({ text: data.text }))
  .catch((err) => parentPort.postMessage({ error: err.message }));
