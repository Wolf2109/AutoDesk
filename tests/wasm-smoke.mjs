import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const dir=new URL('../src/js/smart-wasm/',import.meta.url);
const js=await readFile(new URL('motorcore_smart_detector.js',dir),'utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
await mod.default({module_or_path:await readFile(new URL('motorcore_smart_detector_bg.wasm',dir))});
const result=JSON.parse(mod.scan(new Uint8Array(524288),'auto'));
assert.ok(result.identification);assert.ok(Array.isArray(result.maps));
console.log('WASM initialization and scan OK');
