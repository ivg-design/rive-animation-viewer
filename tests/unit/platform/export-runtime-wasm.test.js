import { readFileSync } from 'node:fs';
import { prepareRuntimeWasm, prepareRuntimeWasmFallback } from '../../../src/app/platform/export/runtime-wasm.js';
import { createDemoExportController } from '../../../src/app/platform/export/demo-export.js';

const wasm = Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0]).buffer;
const wasmBase64 = 'AGFzbQEAAAA=';
const response = (buffer = wasm) => ({ ok: true, clone: () => ({ arrayBuffer: async () => buffer }) });

it.each(['canvas', 'webgl2'])('embeds WASM from the concrete %s JS version and shares export downloads', async (renderer) => {
    const fetchImpl = vi.fn(async () => response());
    const asset = { version: '2.42.0' };
    const values = await Promise.all([0, 1].map(() => prepareRuntimeWasm(renderer, asset, { fetchImpl, cachesRef: undefined })));
    expect(values).toEqual([wasmBase64, wasmBase64]);
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(`https://cdn.jsdelivr.net/npm/@rive-app/${renderer}@2.42.0/rive.wasm`, { cache: 'no-store' });
});

it('reuses the verified persistent cache while offline', async () => {
    const fetchImpl = vi.fn(() => { throw new Error('offline'); });
    const cache = { match: vi.fn(async () => response()), put: vi.fn() };
    await expect(prepareRuntimeWasm('webgl2', { version: '2.42.0' }, {
        fetchImpl, cachesRef: { open: async () => cache },
    })).resolves.toBe(wasmBase64);
    expect(fetchImpl).not.toHaveBeenCalled();
});

it('keeps primary and fallback downloads separate and pins both to the embedded wrapper version', async () => {
    const fetchImpl = vi.fn(async () => response());
    const asset = { version: '2.49.0', text: 'RuntimeLoader.setWasmFallbackUrl = function() {}' };
    const values = await Promise.all([
        prepareRuntimeWasm('webgl2', asset, { fetchImpl, cachesRef: undefined }),
        prepareRuntimeWasmFallback('webgl2', asset, { fetchImpl, cachesRef: undefined }),
        prepareRuntimeWasmFallback('webgl2', asset, { fetchImpl, cachesRef: undefined }),
    ]);
    expect(values).toEqual([wasmBase64, wasmBase64, wasmBase64]);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
        'https://cdn.jsdelivr.net/npm/@rive-app/webgl2@2.49.0/rive.wasm',
        'https://cdn.jsdelivr.net/npm/@rive-app/webgl2@2.49.0/rive_fallback.wasm',
    ]);
});

it('does not request a fallback companion for an older wrapper without the fallback API', async () => {
    const fetchImpl = vi.fn();
    await expect(prepareRuntimeWasmFallback('canvas', { version: '2.34.0', text: 'old runtime' }, { fetchImpl }))
        .resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
});

it('rejects unavailable/corrupt WASM and permits retry after a failed preparation', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce(response(new TextEncoder().encode('<html>error</html>').buffer))
        .mockResolvedValueOnce(response());
    const asset = { version: '2.42.0' };
    await expect(prepareRuntimeWasm('canvas', asset, { fetchImpl, cachesRef: undefined })).rejects.toThrow('503');
    await expect(prepareRuntimeWasm('canvas', asset, { fetchImpl, cachesRef: undefined })).rejects.toThrow('invalid');
    await expect(prepareRuntimeWasm('canvas', asset, { fetchImpl, cachesRef: undefined })).resolves.toBe(wasmBase64);
    await expect(prepareRuntimeWasm('canvas', { version: 'latest' }, { fetchImpl })).rejects.toThrow('resolved');
});

function exportController(prepareRuntimeWasm) {
    let current = Uint8Array.of(1).buffer;
    const invoke = vi.fn();
    return {
        invoke, replace: () => { current = Uint8Array.of(2).buffer; },
        controller: createDemoExportController({
            prepareRuntimeWasm,
            callbacks: { getTauriInvoker: () => invoke },
            getCurrentFileBuffer: () => current,
            getCurrentFileName: () => 'offline.riv',
            getRuntimeAsset: () => ({ text: 'runtime', version: '2.42.0' }),
        }),
    };
}

it('does not save an incomplete export when embedding fails', async () => {
    const h = exportController(async () => { throw new Error('WASM unavailable'); });
    await expect(h.controller.exportDemoToPath('/tmp/offline.html')).rejects.toThrow('WASM unavailable');
    expect(h.invoke).not.toHaveBeenCalled();
});

it('does not save when the requested wrapper fallback cannot be embedded', async () => {
    const invoke = vi.fn();
    const controller = createDemoExportController({
        prepareRuntimeWasm: async () => wasmBase64,
        prepareRuntimeWasmFallback: async () => { throw new Error('Fallback unavailable'); },
        callbacks: { getTauriInvoker: () => invoke },
        getCurrentFileBuffer: () => wasm,
        getCurrentFileName: () => 'fallback.riv',
        getRuntimeAsset: () => ({ text: 'RuntimeLoader.setWasmFallbackUrl', version: '2.49.0' }),
    });
    await expect(controller.exportDemoToPath('/tmp/fallback.html')).rejects.toThrow('Fallback unavailable');
    expect(invoke).not.toHaveBeenCalled();
});

it('rejects a source change during WASM download but keeps live renderer preparation independent', async () => {
    let done;
    const prepare = vi.fn(() => new Promise(resolve => { done = resolve; }));
    const h = exportController(prepare);
    const pending = h.controller.exportDemoToPath('/tmp/offline.html');
    await vi.waitFor(() => expect(prepare).toHaveBeenCalled());
    h.replace(); done(wasmBase64);
    await expect(pending).rejects.toThrow('source changed');
    expect(h.invoke).not.toHaveBeenCalled();
    prepare.mockClear();
    const live = await h.controller.buildRenderSurfaceContext();
    expect(live.payload.runtime_wasm_base64).toBeNull();
    expect(prepare).not.toHaveBeenCalled();
});

it.each([true, false])('configures embedded bytes before playback with modern binary API=%s', (modern) => {
    const source = readFileSync('src-tauri/src/demo-template/js/core/load/embedded-runtime.js', 'utf8');
    const loader = { setWasmUrl: vi.fn(), setWasmFallbackUrl: vi.fn(), ...(modern ? { setWasmBinary: vi.fn() } : {}) };
    new Function('window', 'CONFIG', source)({ rive: { RuntimeLoader: loader } }, { runtimeWasmBase64: wasmBase64 });
    expect(loader.setWasmFallbackUrl).toHaveBeenCalledWith(null);
    if (modern) expect(new Uint8Array(loader.setWasmBinary.mock.calls[0][0])).toEqual(new Uint8Array(wasm));
    else expect(loader.setWasmUrl).toHaveBeenCalledWith(`data:application/wasm;base64,${wasmBase64}`);
});

it('keeps the fallback inside the exported file when the primary binary cannot instantiate', () => {
    const source = readFileSync('src-tauri/src/demo-template/js/core/load/embedded-runtime.js', 'utf8');
    const loader = { setWasmUrl: vi.fn(), setWasmFallbackUrl: vi.fn(), setWasmBinary: vi.fn() };
    new Function('window', 'CONFIG', source)({ rive: { RuntimeLoader: loader } }, {
        runtimeWasmBase64: wasmBase64, runtimeWasmFallbackBase64: wasmBase64,
    });
    expect(loader.setWasmFallbackUrl).toHaveBeenCalledWith(`data:application/wasm;base64,${wasmBase64}`);
});
