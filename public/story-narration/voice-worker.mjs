import createPico from './svoxpico.js';

const sampleRate = 16_000;
const bufferSize = 16_384;
const engineMemorySize = 2_500_000;
const stepIdle = 200;
const stepBusy = 201;
const voiceFiles = ['en-GB_ta.bin', 'en-GB_kh0_sg.bin'];
const encoder = new TextEncoder();
let ready;

function check(result, operation) {
  if (result !== 0) throw new Error(`Unable to ${operation} (${result}).`);
}

function allocate(pico, size) {
  const pointer = pico._malloc(size);
  if (!pointer) throw new Error('Not enough memory for narration.');
  return pointer;
}

function allocateString(pico, value) {
  const bytes = encoder.encode(value + '\0');
  const pointer = allocate(pico, bytes.length);
  pico.HEAPU8.set(bytes, pointer);
  return { pointer, length: bytes.length };
}

async function initialize() {
  const resources = voiceFiles.map(async filename => {
    const response = await fetch(new URL(filename, import.meta.url));
    if (!response.ok) throw new Error('Unable to load the English narration voice.');
    return new Uint8Array(await response.arrayBuffer());
  });
  const [pico, files] = await Promise.all([createPico(), Promise.all(resources)]);
  const memory = allocate(pico, engineMemorySize);
  const systemPointer = allocate(pico, 4);
  check(pico._pico_initialize(memory, engineMemorySize, systemPointer), 'initialize the narration engine');
  const system = pico.getValue(systemPointer, 'i32');
  pico._free(systemPointer);
  const { pointer: voice } = allocateString(pico, 'CWriteNarrator');
  check(pico._pico_createVoiceDefinition(system, voice), 'create the narration voice');

  voiceFiles.forEach((filename, index) => {
    const path = '/' + filename;
    pico.FS.writeFile(path, files[index]);
    const { pointer: filenamePointer } = allocateString(pico, path);
    const resourcePointer = allocate(pico, 4);
    const name = allocate(pico, 32);
    try {
      check(pico._pico_loadResource(system, filenamePointer, resourcePointer), 'load the narration voice');
      check(pico._pico_getResourceName(system, pico.getValue(resourcePointer, 'i32'), name), 'read the voice resource');
      check(pico._pico_addResourceToVoiceDefinition(system, voice, name), 'attach the voice resource');
    } finally {
      pico._free(filenamePointer);
      pico._free(resourcePointer);
      pico._free(name);
    }
  });

  return { pico, system, voice };
}

function synthesize({ pico, system, voice }, text) {
  const source = allocateString(pico, text.replace(/\0/g, ' '));
  const enginePointer = allocate(pico, 4);
  const written = allocate(pico, 2);
  const bytesRead = allocate(pico, 2);
  const dataType = allocate(pico, 2);
  const output = allocate(pico, bufferSize);
  const chunks = [];
  let sampleCount = 0;
  let engine;

  try {
    check(pico._pico_newEngine(system, voice, enginePointer), 'start narration');
    engine = pico.getValue(enginePointer, 'i32');

    for (let offset = 0; offset < source.length;) {
      check(pico._pico_putTextUtf8(engine, source.pointer + offset, source.length - offset, written), 'read the caption');
      const consumed = pico.getValue(written, 'i16');
      if (consumed <= 0) throw new Error('Unable to read the caption.');
      offset += consumed;

      let step;
      do {
        step = pico._pico_getData(engine, output, bufferSize, bytesRead, dataType);
        if (step !== stepBusy && step !== stepIdle) throw new Error(`Unable to produce narration (${step}).`);
        const length = pico.getValue(bytesRead, 'i16') / 2;
        if (length > 0) {
          chunks.push(pico.HEAP16.slice(output / 2, output / 2 + length));
          sampleCount += length;
        }
      } while (step === stepBusy);
    }
  } finally {
    if (engine) pico._pico_disposeEngine(system, enginePointer);
    for (const pointer of [source.pointer, enginePointer, written, bytesRead, dataType, output]) pico._free(pointer);
  }

  if (!sampleCount) throw new Error('No narration audio was produced.');
  const samples = new Int16Array(sampleCount);
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  return samples;
}

self.onmessage = async ({ data }) => {
  if (!data || typeof data.id !== 'number') return;
  const { id, text } = data;
  try {
    if (typeof text !== 'string' || !text.trim() || text.length > 4096) throw new Error('Invalid narration text.');
    ready ??= initialize().catch(error => {
      ready = undefined;
      throw error;
    });
    const samples = synthesize(await ready, text);
    self.postMessage({ id, samples, sampleRate }, [samples.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'Unable to narrate this caption.' });
  }
};
