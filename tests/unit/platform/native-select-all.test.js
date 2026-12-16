import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

const command = readFileSync(resolve('src/app/platform/native-select-all.js'), 'utf8');

function setup(markup, focused = true) {
    const dom = new JSDOM(markup, { runScripts: 'outside-only' });
    const { document } = dom.window;
    document.hasFocus = () => focused;
    document.execCommand = vi.fn();
    dom.window.eval(command);
    return { document, run: () => dom.window.__ravNativeSelectAll(), window: dom.window };
}

describe('native Select All command', () => {
    it('does not change an unfocused WebView', () => {
        const { document, run } = setup('<textarea>parent content</textarea>', false);
        const target = document.querySelector('textarea');
        target.focus();
        target.setSelectionRange(2, 2);
        run();
        expect([target.selectionStart, target.selectionEnd]).toEqual([2, 2]);
        expect(document.execCommand).not.toHaveBeenCalled();
    });

    it('offers a cancelable shortcut to a runtime proxy without selecting its empty backing input', () => {
        const { document, run } = setup('<input aria-hidden="true">');
        const target = document.querySelector('input');
        const select = vi.spyOn(target, 'select');
        const events = [];
        target.addEventListener('keydown', event => {
            events.push([event.type, event.key, event.code, event.metaKey, event.cancelable]);
            event.preventDefault();
        });
        target.addEventListener('keyup', event => events.push([event.type, event.key, event.code, event.metaKey, event.cancelable]));
        target.focus();
        run();
        expect(events).toEqual([
            ['keydown', 'a', 'KeyA', true, true],
        ]);
        expect(select).not.toHaveBeenCalled();
        expect(document.execCommand).not.toHaveBeenCalled();
    });

    it.each(['input', 'textarea'])('preserves ordinary %s selection', tag => {
        const { document, run } = setup(`<${tag}></${tag}>`);
        const target = document.querySelector(tag);
        target.value = 'ordinary text';
        target.focus();
        target.setSelectionRange(3, 3);
        run();
        expect([target.selectionStart, target.selectionEnd]).toEqual([0, 13]);
        expect(document.activeElement).toBe(target);
    });

    it('selects the complete editable root when a nested contenteditable target is focused', () => {
        const { document, run, window } = setup('<div contenteditable="true">before <span tabindex="0">nested</span> after</div>');
        const root = document.querySelector('div'), target = document.querySelector('span');
        Object.defineProperty(root, 'isContentEditable', { value: true });
        Object.defineProperty(target, 'isContentEditable', { value: true });
        target.focus();
        run();
        expect(window.getSelection().toString()).toBe('before nested after');
        expect(document.activeElement).toBe(target);
    });

    it('lets an editor claim selection before the ordinary DOM fallback', () => {
        const { document, run } = setup('<div contenteditable="true" tabindex="0">editor</div>');
        const editor = document.querySelector('div'), selectEditor = vi.fn();
        Object.defineProperty(editor, 'isContentEditable', { value: true });
        editor.addEventListener('keydown', event => {
            if (event.metaKey && event.key === 'a') { selectEditor(); event.preventDefault(); }
        });
        editor.focus();
        run();
        expect(selectEditor).toHaveBeenCalledOnce();
        expect(document.execCommand).not.toHaveBeenCalled();
    });

    it('retains the standard document selection fallback for other focused targets', () => {
        const { document, run } = setup('<button>focused button</button>');
        const button = document.querySelector('button'), keyDown = vi.fn();
        button.addEventListener('keydown', keyDown);
        button.focus();
        run();
        expect(keyDown).not.toHaveBeenCalled();
        expect(document.execCommand).toHaveBeenCalledWith('selectAll');
    });

    it('uses WebKit editing fallback for numeric inputs without a DOM selection range', () => {
        const { document, run } = setup('<input type="number" value="1234">');
        const target = document.querySelector('input');
        const select = vi.spyOn(target, 'select');
        target.focus();
        expect(target.selectionStart).toBeNull();
        run();
        expect(select).not.toHaveBeenCalled();
        expect(document.execCommand).toHaveBeenCalledWith('selectAll');
    });

    it.each(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image', 'hidden'])('does not manufacture a key for input[type=%s]', type => {
        const { document, run } = setup(`<input type="${type}">`);
        const target = document.querySelector('input'), keyDown = vi.fn();
        Object.defineProperty(target, 'isContentEditable', { value: true });
        Object.defineProperty(document, 'activeElement', { value: target });
        target.addEventListener('keydown', keyDown);
        run();
        expect(keyDown).not.toHaveBeenCalled();
        expect(document.execCommand).toHaveBeenCalledWith('selectAll');
    });

    it('selects an ordinary field during the original keydown before subsequent typing', () => {
        const { document, window } = setup('<textarea>old text</textarea>');
        const target = document.querySelector('textarea');
        target.focus();
        const down = new window.KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true });
        expect(target.dispatchEvent(down)).toBe(false);
        expect([target.selectionStart, target.selectionEnd]).toEqual([0, 8]);
        target.setRangeText('N', target.selectionStart, target.selectionEnd, 'end');
        expect(target.value).toBe('N');
    });

    it('lets a runtime/editor target claim the original key and keeps its real keyup', () => {
        const { document, window } = setup('<textarea>old text</textarea>');
        const target = document.querySelector('textarea'), up = vi.fn();
        const select = vi.spyOn(target, 'select');
        target.addEventListener('keydown', event => event.preventDefault());
        target.addEventListener('keyup', up);
        target.focus();
        target.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true }));
        target.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'a', metaKey: true, bubbles: true }));
        expect(select).not.toHaveBeenCalled();
        expect(up).toHaveBeenCalledOnce();
    });

    it('does not act on unrelated shortcuts, composing keys or an unfocused document', () => {
        const { document, window } = setup('<textarea>old text</textarea>', false);
        const target = document.querySelector('textarea'), select = vi.spyOn(target, 'select');
        target.focus();
        for (const modifiers of [{ metaKey: true }, { metaKey: true, shiftKey: true }, { ctrlKey: true }, { metaKey: true, isComposing: true }]) {
            target.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true, ...modifiers }));
        }
        expect(select).not.toHaveBeenCalled();
    });
});
