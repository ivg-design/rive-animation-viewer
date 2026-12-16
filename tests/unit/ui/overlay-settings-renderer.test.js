import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSettingsOverlayRenderer } from '../../../src/app/ui/overlay/settings-renderer.js';

function fixture() {
    document.body.innerHTML = `
        <div class="ui-overlay-settings-body"></div>
        <select id="runtime-version-select"></select>
        <div id="runtime-version-custom-row"></div>
        <input id="runtime-version-custom-input" />
        <input id="canvas-color-input" type="color" />
        <button id="canvas-color-reset-btn"></button>
        <button id="canvas-size-auto-btn"></button>
        <button id="canvas-size-fixed-btn"></button>
        <input id="canvas-size-width-input" type="number" min="1" max="8192" step="1" />
        <input id="canvas-size-height-input" type="number" min="1" max="8192" step="1" />
        <button id="canvas-size-lock-btn"></button>
        <span id="canvas-size-aspect-value"></span>
        <span id="canvas-size-mode-note"></span>
        <button id="install-counter-enabled-btn"></button>
        <span id="default-riv-app-status"></span>
        <button id="default-riv-app-action-btn"></button>
        <button id="settings-about-btn"></button>
    `;
}

function state(overrides = {}) {
    return {
        runtime: { options: [{ value: 'latest', label: 'Latest' }], value: 'latest' },
        canvas: { color: '#0d1117', sizing: { aspectLabel: '16:9', height: 720, lockAspectRatio: false, mode: 'auto', note: 'Canvas follows viewer.', width: 1280 } },
        telemetry: { available: true, enabled: true },
        defaultRivApp: { available: true, state: 'other-app', handlerName: 'Rive' },
        ...overrides,
    };
}

function fixedCanvas(width = 400, extra = {}) {
    return state({ canvas: { sizing: { mode: 'fixed', width, height: 240, ...extra } } });
}

describe('overlay/settings-renderer', () => {
    let emitAction;
    let requestAnimationFrame;
    let renderer;

    beforeEach(() => {
        fixture();
        emitAction = vi.fn(() => Promise.resolve(true));
        requestAnimationFrame = vi.fn((callback) => {
            callback();
            return 1;
        });
        renderer = createSettingsOverlayRenderer({
            documentRef: document,
            emitAction,
            windowRef: { cancelAnimationFrame: vi.fn(), requestAnimationFrame },
        });
    });

    it('renders native settings state without changing the focused draft and reports actual handler names', () => {
        const custom = document.getElementById('runtime-version-custom-input');
        custom.value = '2.40.0';
        custom.focus();
        renderer.render(state({
            runtime: { customValue: '2.41.0', customVisible: true, options: [{ value: 'latest', label: 'Latest' }], value: 'latest' },
        }));

        expect(custom.value).toBe('2.40.0');
        expect(document.getElementById('default-riv-app-status').textContent).toBe('Rive');
        expect(document.getElementById('default-riv-app-action-btn').textContent).toBe('MAKE DEFAULT');
        expect(document.getElementById('install-counter-enabled-btn').textContent).toBe('ON');
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('uses UNKNOWN APP only when native status has no resolvable handler name', () => {
        renderer.render(state({
            defaultRivApp: { available: true, state: 'other-app', handlerName: '' },
        }));
        expect(document.getElementById('default-riv-app-status').textContent).toBe('UNKNOWN APP');
        expect(document.getElementById('default-riv-app-action-btn').textContent).toBe('MAKE DEFAULT');
    });

    it('keeps duplicate DEV status compact while exposing the native reason as detail', () => {
        renderer.render(state({
            defaultRivApp: {
                available: true,
                handlerName: 'Another RAV copy',
                reason: 'macOS is still using /tmp/RAV b0220.app.',
                state: 'rav-other-copy',
            },
        }));

        expect(document.getElementById('default-riv-app-status').textContent).toBe('ANOTHER RAV');
        expect(document.getElementById('default-riv-app-status').title)
            .toBe('macOS is still using /tmp/RAV b0220.app.');
        expect(document.getElementById('default-riv-app-action-btn').textContent).toBe('MAKE DEFAULT');
    });

    it('renders an unconfirmed assignment as compact pending status', () => {
        renderer.render(state({
            defaultRivApp: {
                available: true,
                reason: 'macOS accepted the request but has not confirmed both content types.',
                state: 'pending',
            },
        }));

        expect(document.getElementById('default-riv-app-status').textContent).toBe('PENDING');
        expect(document.getElementById('default-riv-app-status').title)
            .toContain('has not confirmed both content types');
    });

    it('never exposes registered alias counts as a click-through workflow', () => {
        renderer.render(state({
            defaultRivApp: {
                available: true,
                claimedContentTypeCount: 7,
                reason: 'RAV owns 7 of 30 discovered .riv content types.',
                state: 'partial',
                totalContentTypeCount: 30,
            },
        }));

        expect(document.getElementById('default-riv-app-status').textContent).toBe('UNKNOWN APP');
        expect(document.getElementById('default-riv-app-action-btn').textContent).toBe('MAKE DEFAULT');
        expect(document.getElementById('default-riv-app-action-btn').title)
            .toBe('Make RAV the default app for .riv files');
    });

    it('applies the measured overflow class only when the Settings body exceeds its viewport', () => {
        const body = document.querySelector('.ui-overlay-settings-body');
        Object.defineProperties(body, {
            clientHeight: { configurable: true, value: 100 },
            scrollHeight: { configurable: true, value: 102 },
        });
        renderer.render(state());
        expect(body.classList.contains('is-scroll-constrained')).toBe(false);

        Object.defineProperty(body, 'scrollHeight', { value: 103 });
        renderer.scheduleOverflowSync();
        expect(body.classList.contains('is-scroll-constrained')).toBe(true);
    });

    it('binds the default-app action', () => {
        renderer.bind();
        document.getElementById('default-riv-app-action-btn').click();
        expect(emitAction).toHaveBeenCalledWith('default-riv-app-apply');
    });

    it.each([
        { sequence: ['8', '81', '819', '8193'], oldDraft: '819', firesChange: true },
        { sequence: ['1', '12', '12.5'], oldDraft: '12', firesChange: true },
        { sequence: [''], oldDraft: '', firesChange: false },
        { sequence: ['1', '12', '123', '1234', '12345', '123456789012345678901234'], oldDraft: '1234', firesChange: true },
    ])('restores the committed size after rejecting a width ending with $oldDraft', ({ sequence, oldDraft, firesChange }) => {
        const width = document.getElementById('canvas-size-width-input');
        renderer.render(fixedCanvas());
        renderer.bind();
        width.focus();
        for (const value of sequence) {
            width.value = value;
            width.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (firesChange) {
            width.dispatchEvent(new Event('change', { bubbles: true }));
        }
        document.getElementById('canvas-size-height-input').focus();
        renderer.render(fixedCanvas(400, { widthDraft: oldDraft }));

        expect(width.value).toBe('400');
        expect(width.hasAttribute('aria-invalid')).toBe(false);
        expect(emitAction).not.toHaveBeenCalled();
    });

    it('submits the completed width once and keeps it visible during a delayed update', async () => {
        let finishApply;
        emitAction.mockImplementation(() => new Promise((resolve) => { finishApply = resolve; }));
        renderer.render(fixedCanvas());
        renderer.bind();

        const width = document.getElementById('canvas-size-width-input');
        width.focus();
        width.value = '412';
        width.dispatchEvent(new Event('input', { bubbles: true }));
        renderer.render(fixedCanvas());
        expect(width.value).toBe('412');
        width.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        width.dispatchEvent(new Event('change', { bubbles: true }));
        document.getElementById('canvas-size-height-input').focus();
        renderer.render(fixedCanvas());
        expect(width.value).toBe('412');

        renderer.render(fixedCanvas(412));
        finishApply(true);
        await Promise.resolve();
        expect(width.value).toBe('412');
        expect(emitAction.mock.calls).toEqual([['canvas-width', '412']]);
    });
});
