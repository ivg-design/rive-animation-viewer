// Installed only by macOS native WebView builders. Trusted Cmd+A is handled
// synchronously after Rive/editor target handlers, never by async menu eval.
(function installNativeSelectAll() {
    if (window.__ravNativeSelectAll) return;

    function editable(target) {
        if (!target) return false;
        if (target.tagName === 'INPUT') {
            return ['text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(target.type);
        }
        return target.tagName === 'TEXTAREA' || target.isContentEditable;
    }

    function selectOrdinary(target) {
        if (typeof target.selectionStart === 'number' && typeof target.select === 'function') {
            target.select();
        } else if (target.tagName !== 'INPUT' && target.isContentEditable) {
            let root = target;
            while (root.parentElement?.isContentEditable) root = root.parentElement;
            const range = document.createRange();
            range.selectNodeContents(root);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        } else {
            // Numeric inputs have select() but no DOM selection range.
            document.execCommand('selectAll');
        }
    }

    window.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || event.isComposing || !event.metaKey
            || event.ctrlKey || event.altKey || event.shiftKey
            || event.key.toLowerCase() !== 'a' || !document.hasFocus()) return;
        const target = document.activeElement;
        if (!editable(target)) return;
        selectOrdinary(target);
        event.preventDefault();
    });

    window.__ravNativeSelectAll = function selectAllFromMouseMenu() {
        if (!document.hasFocus()) return;
        const target = document.activeElement;
        if (!target) return;
        // Never create an authored A action on non-text scene/widget focus.
        if (!editable(target)) {
            document.execCommand('selectAll');
            return;
        }
        const unclaimed = target.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'a', code: 'KeyA', keyCode: 65, which: 65,
            metaKey: true, bubbles: true, cancelable: true,
        }));
        if (unclaimed) selectOrdinary(target);
        // Mouse-menu commands do not fabricate a physical key-release phase.
    };
}());
