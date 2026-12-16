import { createAppUpdaterController } from '../../platform/app-updater.js';
import { createEventLogController } from '../../ui/event-log.js';
import { createMcpSetupController } from '../../ui/mcp-setup.js';
import { createAboutDialogController } from '../../ui/about/about-dialog.js';
import { createCodeEditorController } from '../../ui/code-editor.js';
import { createConsoleModeController } from '../../ui/console/console-mode-controller.js';
import { createOperationsDiagnosticsController } from '../../ui/operations/diagnostics-controller.js';
import { createScriptConsoleController } from '../../ui/script-console.js';
import { createStatusController } from '../../ui/status/status-controller.js';
import { createWindowChromeController } from '../../ui/window/window-chrome.js';

export function createUiStack({
    elements,
    placeholders,
    callbacks,
    refs,
} = {}) {
    const {
        getCurrentFileName,
        getCurrentFileSourcePath,
        getCurrentFileSizeBytes,
        getPresentedFile,
        getCurrentCanvasSizing,
        getCurrentMcpPort,
        getCurrentRuntime,
        getCurrentRuntimeSource,
        getCurrentRuntimeVersion,
        getLoadedRuntime,
        getRuntimeVersionToken,
        getTauriEventListener,
        getTauriInvoker,
        initLucideIcons,
        isTauriEnvironment,
        refreshCurrentState,
        requestUiOverlay,
        handleResize,
        loadRiveAnimation,
        logEvent: externalLogEvent,
        resolveAppVersion,
        setCurrentCanvasSizing,
        showError,
        updateInfo,
    } = callbacks;
    const { codeMirrorModulesRef, loadCodeMirror, getCurrentFileUrl } = refs;

    let consoleModeController = null;

    const eventLogController = createEventLogController({
        callbacks: {
            onCollapsedChange: (collapsed) => consoleModeController?.handleEventLogCollapsedChange(collapsed),
        },
        elements,
        handleResize,
    });
    const {
        getEntriesSnapshot: getEventLogEntries,
        getFilterStateSnapshot: getEventLogFilterState,
        logEvent,
        resetEventLog,
        setupEventLog,
    } = eventLogController;

    const { showMcpSetup } = createMcpSetupController({
        elements,
        getBridgeEnabled: () => window._mcpBridge?.enabled !== false,
        getBridgeConnected: () => window._mcpBridge?.connected,
        getBridgePort: getCurrentMcpPort,
        getTauriInvoker,
        initLucideIcons,
        isDesktop: isTauriEnvironment,
        requestUiOverlay,
    });

    const scriptConsoleController = createScriptConsoleController({
        callbacks: {
            logEvent,
            onOpenChange: (isOpen) => consoleModeController?.handleScriptConsoleOpenChange(isOpen),
            onToggleRequested: () => consoleModeController?.handleScriptConsoleToggleRequest(),
            renderEventLog: eventLogController.renderEventLog,
        },
        elements,
    });

    const operationsDiagnosticsController = createOperationsDiagnosticsController({
        elements,
        getTauriEventListener,
        getTauriInvoker,
        onOpenChange: (isOpen) => consoleModeController?.handleOperationsDiagnosticsOpenChange(isOpen),
    });

    const codeEditorController = createCodeEditorController({
        callbacks: {
            getTauriInvoker,
            loadRiveAnimation,
            logEvent,
            refreshCurrentState,
            setCurrentCanvasSizing,
            showError,
            updateInfo,
        },
        codeMirrorModulesRef,
        getCurrentFileName,
        getCurrentFileUrl,
        loadCodeMirror,
    });
    const {
        applyCodeAndReload,
        ensureEditorReady,
        getEditorCode,
        getEditorConfig,
        getLiveConfig,
        getLiveConfigState,
        getVmExplorerSnippetState,
        injectCodeSnippet,
        setEditorCode,
        setLiveConfigSource,
        setVmExplorerSnippetEnabled,
        toggleLiveConfigSource,
    } = codeEditorController;

    const updaterController = createAppUpdaterController({
        callbacks: {
            logEvent,
            showError,
            updateInfo,
        },
        elements,
        getTauriInvoker,
        isTauriEnvironment,
    });

    const statusController = createStatusController({
        callbacks: {
            getCurrentFileName,
            getCurrentFileSourcePath,
            getCurrentFileSizeBytes,
            getPresentedFile,
            getCurrentCanvasSizing,
            getCurrentRuntime,
            getCurrentRuntimeSource,
            getCurrentRuntimeVersion,
            getLoadedRuntime,
            getRuntimeVersionToken,
            initLucideIcons,
        },
        elements,
        placeholders,
    });

    const aboutDialogController = createAboutDialogController({
        callbacks: {
            getTauriInvoker,
            getAppBuildLabel: () => statusController?.getBuildStampLabel?.() || 'DEV · dev',
            getAppVersionLabel: () => statusController?.getResolvedAppVersion?.() || 'dev',
            getAdditionalDependencyEntries: async () => {
                const entries = [{
                    name: `Rive Web Runtime (${String(getCurrentRuntime()).toUpperCase()})`,
                    version: getCurrentRuntimeVersion() || 'latest',
                }];
                const invoke = getTauriInvoker();
                if (!invoke) return entries;
                try {
                    const capabilities = await invoke('media_export_capabilities');
                    (capabilities?.encoders || []).forEach((encoder) => {
                        entries.push({
                            name: `${encoder.id}${encoder.id === 'gifski' ? ' (optional)' : ''}`,
                            version: encoder.available ? (encoder.version || 'available') : 'unavailable',
                        });
                    });
                } catch {
                    entries.push({ name: 'Media encoders', version: 'unavailable' });
                }
                return entries;
            },
            getCurrentRuntime,
            getCurrentRuntimeVersion: () => getCurrentRuntimeVersion() || 'latest',
            getOpenExternalUrl: () => {
                const invoke = getTauriInvoker();
                return invoke ? (url) => invoke('open_external_url', { url }) : null;
            },
            requestUiOverlay,
            getTauriEventListener,
            resolveAppVersion,
        },
        initLucideIcons,
    });

    consoleModeController = createConsoleModeController({
        callbacks: {
            logEvent: externalLogEvent || logEvent,
            showError,
        },
        elements,
        eventLogController,
        operationsDiagnosticsController,
        scriptConsoleController,
    });

    const windowChromeController = createWindowChromeController({
        callbacks: {
            getTauriInvoker,
            isTauriEnvironment,
        },
        elements,
    });

    return {
        aboutDialogController,
        applyCodeAndReload,
        codeEditorController,
        consoleModeController,
        ensureEditorReady,
        eventLogController,
        operationsDiagnosticsController,
        getEditorCode,
        getEditorConfig,
        getEventLogEntries,
        getEventLogFilterState,
        getLiveConfig,
        getLiveConfigState,
        getVmExplorerSnippetState,
        injectCodeSnippet,
        logEvent,
        resetEventLog,
        scriptConsoleController,
        setEditorCode,
        setLiveConfigSource,
        setVmExplorerSnippetEnabled,
        setupEventLog,
        showMcpSetup,
        statusController,
        toggleLiveConfigSource,
        updaterController,
        windowChromeController,
    };
}
