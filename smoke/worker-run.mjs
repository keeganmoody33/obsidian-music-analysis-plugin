import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(path, import.meta.url));
const module = { exports: {} };
let workerSource;
vm.runInNewContext(read("../dist/plugin/main.js").toString(), {
  module,
  require: () => ({ Plugin: class {}, Modal: class {} }),
  Blob: class {
    constructor([script]) { workerSource = script; }
  },
  URL: { createObjectURL: () => "blob:analysis", revokeObjectURL() {} },
  Worker: class {},
});
new module.exports.default().startWorker();
assert.ok(workerSource, "The install bundle must contain the analysis worker");

// Exercise the shipped worker with WebAssembly but without a DOM or network.
const scope = vm.createContext({
  console, URL, setTimeout, clearTimeout, atob,
  process: { versions: { node: process.versions.node } },
  importScripts() { throw new Error("Unexpected external script"); },
  location: { href: "blob:analysis" },
});
scope.self = scope;
vm.runInContext(workerSource, scope);

let nextId = 0;
async function analyze(fixture) {
  const input = read(`./fixtures/${fixture}`);
  scope.input = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
  scope.id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("No worker response")), 10000);
    scope.postMessage = (message) => {
      clearTimeout(timer);
      if (message.error !== undefined) reject(new Error(message.error));
      else if (message.id !== scope.id) reject(new Error("Mismatched worker request"));
      else resolve(message.result);
    };
    Promise.resolve(vm.runInContext(
      "self.onmessage({ data: { id, samples: new Float32Array(input), sampleRate: 44100 } })",
      scope,
    )).catch((error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

const drums = await analyze("drums_90.f32");
assert.ok(Math.abs(drums.tempo - 90) <= 1, `Expected ~90 BPM, got ${drums.tempo}`);
assert.equal(drums.duration, 10);
assert.equal(drums.tempoConfirmed, false);

const triad = await analyze("triad_cmin.f32");
assert.ok(["Cm", "Eb"].includes(triad.key), `Expected Cm or Eb, got ${triad.key}`);
assert.equal(triad.keyConfirmed, false);
console.log("Packaged worker analyzed both fixtures with real WASM and no network.");
