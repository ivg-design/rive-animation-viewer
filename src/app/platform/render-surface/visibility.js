function isVisible(element) {
    return Boolean(element && element.hidden === false && element.getAttribute?.('aria-hidden') !== 'true');
}

export function hasBlockingMainUi(documentRef, elements = {}) {
    if (documentRef?.querySelector?.('dialog[open]')) {
        return true;
    }
    return isVisible(elements.installCounterNotice)
        || isVisible(elements.settingsPopover)
        || Boolean(elements.error?.classList?.contains?.('visible'));
}

export function observeBlockingMainUi({
    documentRef,
    elements = {},
    MutationObserverCtor,
    onChange,
} = {}) {
    if (typeof MutationObserverCtor !== 'function' || !documentRef?.body) return null;
    const observer = new MutationObserverCtor(onChange);
    observer.observe(documentRef.body, {
        attributeFilter: ['open'],
        attributes: true,
        subtree: true,
    });
    [elements.installCounterNotice, elements.settingsPopover].filter(Boolean).forEach((element) => {
        observer.observe(element, {
            attributeFilter: ['aria-hidden', 'hidden'],
            attributes: true,
        });
    });
    if (elements.error) {
        observer.observe(elements.error, {
            attributeFilter: ['class', 'hidden'],
            attributes: true,
        });
    }
    return observer;
}

export function createRenderSurfaceVisibilityController({
    canShowMainCanvas = () => true,
    documentRef,
    elements = {},
    invokeQuietly,
    isActive,
} = {}) {
    let syncChain = Promise.resolve(false);

    function setMainCanvasVisible(visible) {
        const canvas = elements.canvasContainer?.querySelector?.('#rive-canvas');
        if (!canvas) return;
        canvas.style.visibility = visible ? '' : 'hidden';
        canvas.style.pointerEvents = visible ? '' : 'none';
    }

    async function applyCurrentVisibility() {
        if (!isActive?.()) {
            setMainCanvasVisible(canShowMainCanvas());
            return false;
        }
        if (hasBlockingMainUi(documentRef, elements)) {
            await invokeQuietly('park_render_surface');
            setMainCanvasVisible(canShowMainCanvas());
            return false;
        }
        const shown = await invokeQuietly('restore_render_surface');
        setMainCanvasVisible(!shown && canShowMainCanvas());
        return shown;
    }

    function sync() {
        syncChain = syncChain.then(applyCurrentVisibility, applyCurrentVisibility);
        return syncChain;
    }

    function canReveal() {
        return canShowMainCanvas() && !hasBlockingMainUi(documentRef, elements);
    }

    return {
        canReveal,
        setMainCanvasVisible,
        sync,
    };
}

// The native canvas and shell paint independently. Paint a neutral Properties
// state before the child can swap, then reveal only the committed controls.
export function beginRenderSurfaceHandoff(documentRef, { replacingFile = false } = {}) {
    const panel = documentRef?.getElementById('vm-controls-panel');
    const message = documentRef?.getElementById('render-surface-handoff');
    const root = documentRef?.documentElement;
    const windowRef = documentRef?.defaultView;
    if (!panel || !message || !root || !windowRef) return null;

    root.dataset.ravSurfaceHandoff = replacingFile ? 'file' : 'selection';
    message.hidden = false;

    const waitForPaint = () => new Promise((resolve) => {
        if (documentRef.hidden) {
            resolve(true);
            return;
        }
        let frame;
        const finish = (ready) => {
            windowRef.clearTimeout(timeout);
            if (frame !== undefined) windowRef.cancelAnimationFrame(frame);
            documentRef.removeEventListener('visibilitychange', onVisibilityChange);
            resolve(ready);
        };
        const onVisibilityChange = () => {
            if (documentRef.hidden) finish(true);
        };
        const timeout = windowRef.setTimeout(() => finish(false), 200);
        documentRef.addEventListener('visibilitychange', onVisibilityChange);
        frame = windowRef.requestAnimationFrame(() => {
            frame = windowRef.requestAnimationFrame(() => finish(true));
        });
    });
    return {
        painted: waitForPaint(),
        committed: waitForPaint,
        finish() {
            delete root.dataset.ravSurfaceHandoff;
            message.hidden = true;
        },
    };
}
