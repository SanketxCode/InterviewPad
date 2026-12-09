// Worker sources are plain strings so they can be loaded from a Blob (no bundler worker config needed).

/** Readable value formatter (inspect-like). Evaluated both inside the JS worker and in unit tests. */
export const FORMAT_SRC = `
function formatValue(v, depth, seen) {
  depth = depth || 0; seen = seen || [];
  var t = typeof v;
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (t === 'string') return depth === 0 ? v : JSON.stringify(v);
  if (t === 'number' || t === 'boolean') return String(v);
  if (t === 'bigint') return String(v) + 'n';
  if (t === 'symbol') return v.toString();
  if (t === 'function') return '[Function' + (v.name ? ': ' + v.name : ' (anonymous)') + ']';
  if (v instanceof Error) return v.stack || (v.name + ': ' + v.message);
  if (seen.indexOf(v) !== -1) return '[Circular]';
  if (depth > 4) return Array.isArray(v) ? '[Array]' : '[Object]';
  seen = seen.concat([v]);
  if (Array.isArray(v)) {
    var items = v.slice(0, 100).map(function (x) { return formatValue(x, depth + 1, seen); });
    if (v.length > 100) items.push('... ' + (v.length - 100) + ' more items');
    return items.length === 0 ? '[]' : '[ ' + items.join(', ') + ' ]';
  }
  if (v instanceof Map) {
    var m = []; v.forEach(function (val, k) { m.push(formatValue(k, depth + 1, seen) + ' => ' + formatValue(val, depth + 1, seen)); });
    return 'Map(' + v.size + ') { ' + m.join(', ') + ' }';
  }
  if (v instanceof Set) {
    var s = []; v.forEach(function (val) { s.push(formatValue(val, depth + 1, seen)); });
    return 'Set(' + v.size + ') { ' + s.join(', ') + ' }';
  }
  if (v instanceof Date) return isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString();
  try {
    var keys = Object.keys(v);
    if (keys.length === 0) return '{}';
    return '{ ' + keys.map(function (k) { return k + ': ' + formatValue(v[k], depth + 1, seen); }).join(', ') + ' }';
  } catch (e) { return '[Object]'; }
}
function formatArgs(args) {
  return Array.prototype.map.call(args, function (a) { return formatValue(a, 0, []); }).join(' ');
}
`;

export const JS_WORKER_SRC = `
${FORMAT_SRC}
var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
function out(text) { self.postMessage({ type: 'out', text: text }); }
function err(text) { self.postMessage({ type: 'err', text: text }); }
console.log = console.info = console.debug = function () { out(formatArgs(arguments)); };
console.warn = console.error = function () { err(formatArgs(arguments)); };
self.onmessage = async function (e) {
  try {
    var fn = new AsyncFunction(e.data.code);
    await fn();
  } catch (ex) {
    err(ex instanceof Error ? (ex.name + ': ' + ex.message) : 'Uncaught ' + formatValue(ex, 1, []));
  }
  self.postMessage({ type: 'done' });
};
`;

export const PY_WORKER_SRC = (indexUrl: string) => `
importScripts('${indexUrl}pyodide.js');
var pyodide = null;
var ready = (async function () {
  pyodide = await loadPyodide({ indexURL: '${indexUrl}' });
  pyodide.setStdout({ batched: function (s) { self.postMessage({ type: 'out', text: s }); } });
  pyodide.setStderr({ batched: function (s) { self.postMessage({ type: 'err', text: s }); } });
  self.postMessage({ type: 'ready' });
})().catch(function (e) { self.postMessage({ type: 'loadError', text: String(e && e.message || e) }); });
self.onmessage = async function (e) {
  await ready;
  if (!pyodide) return;
  try {
    await pyodide.runPythonAsync(e.data.code);
  } catch (ex) {
    self.postMessage({ type: 'err', text: String(ex && ex.message || ex) });
  }
  self.postMessage({ type: 'done' });
};
`;
