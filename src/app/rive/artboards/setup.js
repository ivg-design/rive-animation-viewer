import { AUTO_BOUND_VM_INSTANCE_KEY } from '../view-model/instances.js';
import { getPlaybackOptions } from './ui-population.js';

export function setupArtboardSwitcher({ elements, documentRef, scheduleSelectionChange, populatePlaybackSelect,
    switchArtboard, switchVmInstance, resetToDefaultArtboard, getCurrentArtboardName,
    isAuthoritativeChildMode, shouldAttachCanonicalStateListener = () => true,
    markCanonicalStateListenerAttached = () => {}, syncStateFromCanonical,
    getFileContents, getPresentedSelection, canChangeSelection = () => true }) {
    const artboardSelect = elements.artboardSelect;
    const playbackSelect = elements.playbackSelect;
    const viewModelSelect = elements.vmInstanceSelect;
    const resetButton = elements.artboardResetBtn;
    if (!shouldAttachCanonicalStateListener() && isAuthoritativeChildMode()) return;
    if (isAuthoritativeChildMode()) {
        documentRef.addEventListener('rav:render-surface-state', (event) => syncStateFromCanonical(event?.detail));
        markCanonicalStateListenerAttached();
    }
    artboardSelect?.addEventListener('change', () => {
        const nextArtboard = artboardSelect.value;
        if (isAuthoritativeChildMode()) {
            const options = getPlaybackOptions(getFileContents(), nextArtboard) || [];
            const requestedKey = playbackSelect?.value;
            const playbackTarget = options.find((option) => option.value === requestedKey)?.value ?? options[0]?.value ?? null;
            const presentedArtboard = getPresentedSelection().artboardName;
            if (presentedArtboard) artboardSelect.value = presentedArtboard;
            if (canChangeSelection()) scheduleSelectionChange(() => switchArtboard(nextArtboard, playbackTarget));
        } else {
            scheduleSelectionChange(() => {
                populatePlaybackSelect();
                switchArtboard(nextArtboard, elements.playbackSelect?.value || null);
            });
        }
    });
    playbackSelect?.addEventListener('change', () => {
        const nextPlayback = playbackSelect.value;
        if (isAuthoritativeChildMode()) {
            const artboard = artboardSelect?.value || getCurrentArtboardName();
            const { playbackName, playbackType } = getPresentedSelection();
            if (playbackName) playbackSelect.value = `${playbackType === 'animation' ? 'anim' : 'sm'}:${playbackName}`;
            if (canChangeSelection()) scheduleSelectionChange(() => switchArtboard(artboard, nextPlayback));
        } else {
            scheduleSelectionChange(() => switchArtboard(artboardSelect?.value || getCurrentArtboardName(), nextPlayback));
        }
    });
    viewModelSelect?.addEventListener('change', () => {
        const nextInstance = viewModelSelect.value;
        if (isAuthoritativeChildMode()) {
            const artboard = artboardSelect?.value || getCurrentArtboardName();
            const playback = playbackSelect?.value || null;
            viewModelSelect.value = getPresentedSelection().vmInstanceName ?? AUTO_BOUND_VM_INSTANCE_KEY;
            if (canChangeSelection()) {
                scheduleSelectionChange(() => switchVmInstance(nextInstance, { artboard, playback }));
            }
        } else {
            scheduleSelectionChange(() => switchVmInstance(nextInstance));
        }
    });
    resetButton?.addEventListener('click', () => {
        if (canChangeSelection()) resetToDefaultArtboard();
    });
}
