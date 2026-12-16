import { createDefaultArtboardReset } from './artboards/default-reset.js';
import { buildPlaybackResetParams, parsePlaybackTarget } from './artboards/playback-target.js';
import { createLatestLoadTransition, waitForRiveLoad } from './artboards/load-transition.js';
import { createLatestSelectionScheduler } from './artboards/selection-scheduler.js';
import { createSelectionInteractionGuard } from './artboards/selection-interaction.js';
import { createArtboardSelectionControls, createArtboardSelectionUi } from './artboards/selection-ui.js';
import { setupArtboardSwitcher as setupArtboardSwitcherUi } from './artboards/setup.js';
import { buildArtboardStateSnapshot, canonicalSelectionMatchesSource, resolveImplicitVmInstanceKey, selectionAfterLoad, selectionFromCanonical,
    selectionFromConfig } from './artboards/selection-state.js';
import { buildPlaybackStatusLabel } from './playback-status.js';
import { normalizeStateMachineSelection } from './default-state-machine.js';
import { normalizeResetViewModelInstanceKey } from './reset-contract.js';
import { normalizeLoadErrorMessage } from './instances/load-settlement.js';
import { AUTO_BOUND_VM_INSTANCE_KEY, buildViewModelInstanceLoadOverrides, loadAndBindViewModelInstance } from './view-model/instances.js';
export { parsePlaybackTarget } from './artboards/playback-target.js';
export function createArtboardSwitcherController({
    elements,
    callbacks = {},
    documentRef = globalThis.document,
    getCurrentFileName = () => null,
    getCurrentFileUrl = () => null,
    getCurrentSourceScope = null,
    getCanonicalSourceScope = null,
    getInspectionMetadata = () => null,
    getRenderSurfaceCanonicalState = () => null,
    getRiveInstance = () => null,
    isAuthoritativeChildMode = () => false,
    setTimeoutFn = globalThis.setTimeout?.bind(globalThis),
} = {}) {
    const {
        initLucideIcons = () => {},
        loadRiveAnimation = async () => {},
        logEvent = () => {},
        onArtboardPresentation = () => {},
        requestAuthoritativeCommand = async () => ({ applied: false, status: 'unavailable' }),
        resetRiveInstance = () => false,
        showError = () => {},
        updateInfo = () => {},
    } = callbacks;
    let currentArtboardName = null;
    let currentPlaybackType = null;
    let currentPlaybackName = null;
    let currentVmInstanceName = null;
    let canonicalStateListenerAttached = false;
    let availableVmKeysSignature = '';
    const scheduleSelectionChange = createLatestSelectionScheduler(setTimeoutFn);
    const loadTransition = createLatestLoadTransition();
    // The pending selection feeds export while Properties follows the visible child.
    let requestedSelectionTransitionId = null;
    let trackedPresentationPending = false;
    let filePresentationPending = false;
    let confirmedSelection = getSelection();

    function hasRequestedSelectionInFlight() {
        return requestedSelectionTransitionId !== null;
    }

    function beginRequestedSelection() {
        const transitionId = loadTransition.begin();
        requestedSelectionTransitionId = transitionId;
        return transitionId;
    }
    function settleRequestedSelection(transitionId) {
        if (requestedSelectionTransitionId === transitionId) {
            requestedSelectionTransitionId = null;
            return true;
        }
        return false;
    }
    function getSelection() {
        return {
            artboardName: currentArtboardName,
            playbackType: currentPlaybackType,
            playbackName: currentPlaybackName,
            vmInstanceName: currentVmInstanceName,
        };
    }
    function setSelection(selection) {
        currentArtboardName = selection.artboardName;
        currentPlaybackType = selection.playbackType;
        currentPlaybackName = selection.playbackName;
        currentVmInstanceName = selection.vmInstanceName;
    }
    function confirmSelection() {
        confirmedSelection = getSelection();
    }
    function restoreConfirmedSelection() {
        setSelection(confirmedSelection);
        selectionInteractionGuard.request();
    }
    const selectionControls = createArtboardSelectionControls({
        documentRef, elements, getInspectionMetadata, getPresentedSelection, getRenderSurfaceCanonicalState,
        getRiveInstance, initLucideIcons, isAuthoritativeChildMode,
        updateSelectionSummary: () => updateSelectionSummary(),
    });
    const { populateArtboardSwitcher, populatePlaybackSelect, populateVmInstanceSelect } = selectionControls;
    const { getStatusContext, syncSelectionControls, updateSelectionSummary } = createArtboardSelectionUi({
        elements,
        getRiveInstance,
        getSelection: getPresentedSelection,
        hasPlaybackSource: () => Boolean(getRiveInstance() || isAuthoritativeChildMode()),
        populatePlaybackSelect,
        populateVmInstanceSelect,
    });
    const selectionInteractionGuard = createSelectionInteractionGuard({
        documentRef,
        elements,
        onSyncRequested: syncSelectionControls,
        scheduleFn: setTimeoutFn,
    });
    function getPresentedSelection() {
        return trackedPresentationPending || (isAuthoritativeChildMode() && hasRequestedSelectionInFlight())
            ? confirmedSelection : getSelection();
    }

    function resetForNewFile({ deferPresentation = false } = {}) {
        loadTransition.begin();
        requestedSelectionTransitionId = null;
        trackedPresentationPending = deferPresentation;
        filePresentationPending = deferPresentation;
        currentArtboardName = null;
        currentPlaybackType = null;
        currentPlaybackName = null;
        currentVmInstanceName = null;
        selectionControls.reset();
        availableVmKeysSignature = '';
        if (!deferPresentation) {
            confirmSelection();
            updateSelectionSummary();
        }
    }

    function syncStateFromConfig({
        artboard = null,
        configuredStateMachines = [],
        animations = null,
        hasConfiguredAnimation = false,
        deferPresentation = false,
    } = {}) {
        if (deferPresentation) trackedPresentationPending = true;
        const selection = selectionFromConfig({ artboard, configuredStateMachines, animations, hasConfiguredAnimation });
        currentArtboardName = selection.artboardName || currentArtboardName;
        currentPlaybackType = selection.playbackType || currentPlaybackType;
        currentPlaybackName = selection.playbackName || currentPlaybackName;
        if (!trackedPresentationPending && !hasRequestedSelectionInFlight()) confirmSelection();
    }

    function syncStateAfterLoad(riveInstance, config = {}, { deferPresentation = false } = {}) {
        const selection = selectionAfterLoad(riveInstance, config);
        currentArtboardName = selection.artboardName || currentArtboardName;
        currentPlaybackType = selection.playbackType;
        currentPlaybackName = selection.playbackName;
        if (!trackedPresentationPending && !hasRequestedSelectionInFlight()) confirmSelection();
        if (!deferPresentation) updateSelectionSummary();
    }

    function completeArtboardPresentation({ acceptRequested = true } = {}) {
        const state = getRenderSurfaceCanonicalState();
        if (!trackedPresentationPending || !state || !canonicalMatches(state)) return false;
        confirmedSelection = selectionFromCanonical(state, acceptRequested ? getSelection() : confirmedSelection);
        if (acceptRequested) {
            trackedPresentationPending = false;
            filePresentationPending = false;
            setSelection(confirmedSelection);
        }
        populateArtboardSwitcher();
        onArtboardPresentation();
        return true;
    }

    function cancelArtboardPresentation() {
        if (!trackedPresentationPending) return;
        trackedPresentationPending = false;
        filePresentationPending = false;
        restoreConfirmedSelection();
        updateSelectionSummary();
    }

    function canonicalMatches(state) {
        return (!getCurrentSourceScope && !getCanonicalSourceScope) || canonicalSelectionMatchesSource(
            state, getCurrentSourceScope?.(), getCanonicalSourceScope?.(),
        );
    }

    function syncStateFromCanonical(state) {
        if (!state || !isAuthoritativeChildMode()) return false;
        if (!canonicalMatches(state)) return false;
        if (trackedPresentationPending || hasRequestedSelectionInFlight()) return false;
        const selection = selectionFromCanonical(state, getSelection());
        const selectionChanged = selection.artboardName !== currentArtboardName
            || selection.playbackType !== currentPlaybackType
            || selection.playbackName !== currentPlaybackName
            || selection.vmInstanceName !== currentVmInstanceName;
        const nextAvailableVmKeysSignature = JSON.stringify(
            Array.isArray(state?.vmInstance?.availableKeys) ? state.vmInstance.availableKeys : [],
        );
        const availableVmKeysChanged = nextAvailableVmKeysSignature !== availableVmKeysSignature;
        availableVmKeysSignature = nextAvailableVmKeysSignature;
        currentArtboardName = selection.artboardName;
        currentPlaybackType = selection.playbackType;
        currentPlaybackName = selection.playbackName;
        currentVmInstanceName = selection.vmInstanceName;
        confirmSelection();
        // Canonical value deltas arrive continuously from the visible child.
        // Rebuilding native <select> options for an unchanged selection closes
        // its open popup in WebKit, so only reconcile selection controls when
        // the selection itself actually changed.
        if (selectionChanged || availableVmKeysChanged) selectionInteractionGuard.request();
        updateSelectionSummary();
        return true;
    }

    async function switchArtboard(artboardName, playbackTarget, options = {}) {
        if (!getCurrentFileUrl() || !getCurrentFileName()) {
            return;
        }
        // An explicit instance key belongs to the current artboard's default
        // ViewModel definition. Retain it for playback changes on that same
        // artboard, but never carry it implicitly into a different artboard:
        // the same name or runtime-list index can be absent or mean something
        // else there. Callers may still provide an explicit target-artboard
        // override; null deliberately selects the runtime auto-bound instance.
        const hasVmInstanceOverride = Object.prototype.hasOwnProperty.call(
            options || {},
            'viewModelInstanceKey',
        );
        const viewModelInstanceKey = hasVmInstanceOverride
            ? options.viewModelInstanceKey
            : resolveImplicitVmInstanceKey(artboardName, getSelection(), confirmedSelection);
        const { type: playbackType, name: playbackName } = parsePlaybackTarget(playbackTarget);
        logEvent(
            'ui',
            'artboard-switch',
            `Switching to artboard "${artboardName}" ${playbackType ? `with ${playbackType} "${playbackName}"` : '(auto)'}.`,
        );
        updateInfo(`Switching to "${artboardName}"...`);
        const transitionId = beginRequestedSelection();
        currentArtboardName = artboardName;
        currentPlaybackType = playbackType;
        currentPlaybackName = playbackName;
        currentVmInstanceName = normalizeResetViewModelInstanceKey(viewModelInstanceKey);
        if (isAuthoritativeChildMode()) selectionInteractionGuard.request();

        const overrides = buildPlaybackResetParams(artboardName, playbackType, playbackName);
        if (currentVmInstanceName !== null) {
            overrides.autoBind = false;
        }
        try {
            await waitForRiveLoad(loadRiveAnimation, getCurrentFileUrl(), getCurrentFileName(), {
                forceAutoplay: true,
                configOverrides: overrides,
            });
            if (!settleRequestedSelection(transitionId)) return;
            confirmSelection();
            updateSelectionSummary();
            updateInfo(buildPlaybackStatusLabel(getStatusContext(), 'Loaded'));
        } catch (error) {
            if (!settleRequestedSelection(transitionId)) return;
            restoreConfirmedSelection();
            updateSelectionSummary();
            showError(`Failed to switch artboard: ${normalizeLoadErrorMessage(error)}`);
        }
    }

    async function switchVmInstance(instanceKey, visibleSelection = null) {
        if (!getCurrentFileUrl() || !getCurrentFileName()
            || instanceKey === null || typeof instanceKey === 'undefined' || instanceKey === '') {
            return;
        }
        if (visibleSelection) {
            await switchArtboard(visibleSelection.artboard, visibleSelection.playback, {
                viewModelInstanceKey: instanceKey === AUTO_BOUND_VM_INSTANCE_KEY ? null : instanceKey,
            });
            return;
        }
        if (instanceKey === AUTO_BOUND_VM_INSTANCE_KEY) {
            const playbackTarget = currentPlaybackName
                ? `${currentPlaybackType === 'animation' ? 'anim' : 'sm'}:${currentPlaybackName}`
                : null;
            await switchArtboard(currentArtboardName, playbackTarget, { viewModelInstanceKey: null });
            return;
        }

        if (isAuthoritativeChildMode()) {
            const playbackTarget = currentPlaybackName
                ? `${currentPlaybackType === 'animation' ? 'anim' : 'sm'}:${currentPlaybackName}`
                : null;
            await switchArtboard(currentArtboardName, playbackTarget, {
                viewModelInstanceKey: instanceKey,
            });
            return;
        }

        const transitionId = beginRequestedSelection();

        // Retain the explicit request while a replacement child is being
        // prepared. This includes the valid numeric key 0; only the separate
        // Auto option maps to null.
        currentVmInstanceName = instanceKey;

        const overrides = buildViewModelInstanceLoadOverrides({
            artboardName: currentArtboardName,
            playbackName: currentPlaybackName,
            playbackType: currentPlaybackType,
        });

        updateInfo(`Switching to ViewModel instance "${instanceKey}"...`);

        try {
            await loadAndBindViewModelInstance({
                configOverrides: overrides,
                fileName: getCurrentFileName(),
                fileUrl: getCurrentFileUrl(),
                getRiveInstance,
                instanceKey,
                loadRiveAnimation,
                onBound: (definition) => {
                    if (!loadTransition.isCurrent(transitionId)) return;
                    currentVmInstanceName = instanceKey;
                    logEvent(
                        'ui',
                        'vm-instance-switch',
                        `Bound instance "${instanceKey}" from ${definition?.name || 'ViewModel'}`,
                    );
                },
            });
            if (!settleRequestedSelection(transitionId)) return;
            confirmSelection();
            updateSelectionSummary();
            updateInfo(buildPlaybackStatusLabel(getStatusContext(), 'Loaded'));
        } catch (error) {
            if (!settleRequestedSelection(transitionId)) return;
            restoreConfirmedSelection();
            showError(`Failed to switch ViewModel instance: ${normalizeLoadErrorMessage(error)}`);
        }
    }

    function setupArtboardSwitcher() {
        selectionInteractionGuard.setup();
        setupArtboardSwitcherUi({ documentRef, elements, getCurrentArtboardName: () => currentArtboardName,
            isAuthoritativeChildMode, populatePlaybackSelect, resetToDefaultArtboard,
            canChangeSelection: () => !filePresentationPending,
            getFileContents: selectionControls.getFileContents, getPresentedSelection,
            scheduleSelectionChange, shouldAttachCanonicalStateListener: () => !canonicalStateListenerAttached,
            markCanonicalStateListenerAttached: () => { canonicalStateListenerAttached = true; },
            switchArtboard, switchVmInstance, syncStateFromCanonical,
        });
    }
    function getStateSnapshot() {
        return buildArtboardStateSnapshot({
            contents: selectionControls.getFileContents(),
            currentArtboard: currentArtboardName,
            currentPlaybackName,
            currentPlaybackType,
            currentVmInstanceName,
            defaultArtboard: selectionControls.getDefaultArtboardName(),
            defaultPlaybackKey: selectionControls.getDefaultPlaybackKey(),
        });
    }

    const resetToDefaultArtboard = createDefaultArtboardReset({
        documentRef,
        getConfirmedSelection: () => confirmedSelection,
        getDefaultArtboardName: selectionControls.getDefaultArtboardName,
        getDefaultPlaybackKey: selectionControls.getDefaultPlaybackKey,
        getSelection,
        getStatusContext,
        isAuthoritativeChildMode,
        logEvent,
        requestAuthoritativeCommand,
        resetRiveInstance,
        selectionInteractionGuard,
        setSelection,
        showError,
        switchArtboard,
        updateInfo,
        updateSelectionSummary,
        confirmSelection,
    });

    return {
        completeArtboardPresentation,
        cancelArtboardPresentation,
        getStateSnapshot,
        parsePlaybackTarget,
        populateArtboardSwitcher,
        populatePlaybackSelect,
        populateVmInstanceSelect,
        resetForNewFile,
        resetToDefaultArtboard,
        setupArtboardSwitcher,
        switchArtboard,
        switchVmInstance,
        syncStateAfterLoad,
        syncStateFromCanonical,
        syncStateFromConfig,
    };
}
