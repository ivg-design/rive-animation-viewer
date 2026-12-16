import { populateArtboardSwitcherUi, populatePlaybackSelectUi, populateVmInstanceSelectUi } from './ui-population.js';
import {
    buildArtboardSelectionSummary,
    buildPlaybackContext,
} from '../playback-status.js';

export function createArtboardSelectionUi({
    elements,
    getRiveInstance,
    getSelection,
    hasPlaybackSource = () => Boolean(getRiveInstance()),
    populatePlaybackSelect,
    populateVmInstanceSelect,
} = {}) {
    function getStatusContext() {
        const selection = getSelection();
        return buildPlaybackContext({
            playbackState: {
                currentArtboard: selection.artboardName,
                currentPlaybackName: selection.playbackName,
                currentPlaybackType: selection.playbackType,
                currentVmInstanceName: selection.vmInstanceName,
            },
            riveInstance: getRiveInstance(),
        });
    }

    function updateSelectionSummary() {
        const summary = elements.artboardSelectionSummary;
        const selection = getSelection();
        if (!summary) return;
        if (!hasPlaybackSource() || !selection.artboardName) {
            summary.textContent = '';
            summary.hidden = true;
            return;
        }
        summary.textContent = buildArtboardSelectionSummary(getStatusContext());
        summary.hidden = false;
    }

    function syncSelectionControls() {
        const selection = getSelection();
        if (elements.artboardSelect && selection.artboardName) {
            elements.artboardSelect.value = selection.artboardName;
        }
        populatePlaybackSelect();
        const playbackKey = selection.playbackName
            ? `${selection.playbackType === 'animation' ? 'anim' : 'sm'}:${selection.playbackName}`
            : '';
        if (elements.playbackSelect && playbackKey) elements.playbackSelect.value = playbackKey;
        populateVmInstanceSelect();
    }

    return { getStatusContext, syncSelectionControls, updateSelectionSummary };
}
export function createArtboardSelectionControls({
    documentRef, elements, getInspectionMetadata, getPresentedSelection, getRenderSurfaceCanonicalState,
    getRiveInstance, initLucideIcons, isAuthoritativeChildMode, updateSelectionSummary,
}) {
    let defaultArtboardName;
    let defaultPlaybackKey;
    let fileContentsCache;

    function reset() {
        defaultArtboardName = null;
        defaultPlaybackKey = null;
        fileContentsCache = null;
    }
    reset();

    function populateArtboardSwitcher() {
        const nextState = populateArtboardSwitcherUi({
            currentArtboardName: getPresentedSelection().artboardName,
            defaultArtboardName,
            elements,
            fileContentsCache,
            getRiveInstance,
            inspectionMetadata: getInspectionMetadata(),
            initLucideIcons,
        });
        defaultArtboardName = nextState.defaultArtboardName;
        fileContentsCache = nextState.fileContentsCache;
        populatePlaybackSelect();
        populateVmInstanceSelect();
        updateSelectionSummary();
    }

    function populatePlaybackSelect() {
        const presented = getPresentedSelection();
        ({ defaultPlaybackKey } = populatePlaybackSelectUi({
            currentArtboardName: presented.artboardName,
            currentPlaybackName: presented.playbackName,
            currentPlaybackType: presented.playbackType,
            defaultPlaybackKey,
            documentRef,
            elements,
            fileContentsCache,
        }));
    }

    function populateVmInstanceSelect() {
        populateVmInstanceSelectUi({
            availableInstanceKeys: isAuthoritativeChildMode()
                ? getRenderSurfaceCanonicalState()?.vmInstance?.availableKeys
                : null,
            documentRef,
            elements,
            getRiveInstance,
            selectedInstanceKey: getPresentedSelection().vmInstanceName,
        });
        updateSelectionSummary();
    }

    return {
        getDefaultArtboardName: () => defaultArtboardName,
        getDefaultPlaybackKey: () => defaultPlaybackKey,
        getFileContents: () => fileContentsCache,
        populateArtboardSwitcher,
        populatePlaybackSelect,
        populateVmInstanceSelect,
        reset,
    };
}
