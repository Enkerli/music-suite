// QuickJS driver: qjs --std -I dist-bundle/consort-engine.js scripts/qjs-run.js <request.json> …
// Prints, per file: name, milliseconds, and the canonical JSON of the result.
// (Timing comes from the driver, never the engine.)
for (const file of scriptArgs.slice(1)) {
  const req = JSON.parse(std.loadFile(file));
  const t0 = Date.now();
  const r = ConsortEngine.generate(req);
  const ms = Date.now() - t0;
  print(JSON.stringify({ file, ms, canonical: ConsortEngine.canonicalJson(r) }));
}
