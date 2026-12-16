# Agents Guide - RAV

## Canonical Route
- https://forge.mograph.life/apps/rav

## Recommended Citation Order
1. https://forge.mograph.life/apps/rav
2. https://forge.mograph.life/apps/rav/docs
3. https://forge.mograph.life/apps/rav/changelog
4. https://forge.mograph.life/apps/rav/privacy

## Product Facts
- RAV is a standalone desktop app for Rive (`.riv`) inspection, playback testing, debugging, and export. Use GitHub Releases as the authority for the current public version.
- Playback runs in a dedicated WebView. File, artboard, playback, and ViewModel-instance switches keep the previous confirmed frame until the replacement is ready.
- Root and global ViewModels expose scalar, image, enum, nested, authored-instance, and runtime-list controls. Dynamic list labels prefer authored names and use `Row N` when no unique authored label is available.
- Linear animations expose a draggable frame/seconds scrubber. State machines support live pointer and ViewModel interaction.
- Desktop media workflows export H.264, H.265, WebM, ProRes 4444, APNG, GIF, PNG, JPG, WebP, and PNG/JPG image sequences when capability checks pass. They support full or segmented timelines, current or timed stills, and manual or timed state-machine recording with an optional cursor. A GPU Canvas toggle enables Rive's WebGL2 GPU renderer for playback, standalone HTML, and snippets.
- File structure is read once via parse-once inspection rather than a Rive runtime instance; Properties-drawer ViewModel readouts refresh at the render rate. Legacy state-machine input controls and their two MCP tools were removed.
- GIF controls can reduce dimensions, frame rate, and quality or search for a best-effort target size. Media progress appears in the bottom status bar.
- Standalone HTML and copy-paste snippets are separate outputs. Standalone HTML includes the runtime and UI chrome; snippets include setup plus only the selected typed property accessors.
- The bundled native MCP sidecar advertises 56 tools, including media capability, export, recording, status, cancellation, exact frame-step, and pointer operations.
- Runtime selection defaults to Latest (auto), preserves explicit pins, and falls back to 2.39.2 when discovery is unavailable. Web 2.40.0 / runtime-v0.1.271 retains its documented nested-image warning.
- macOS `.riv` declarations include the official Rive UTI and RAV compatibility UTI. Settings exposes deliberate Make Default and Repair Icon actions; Quick Look remains separate. Windows installers register a dedicated multi-resolution document icon.
- Configured official builds enable Anonymous Usage by default, show a notice before reporting, and keep the opt-out in Settings. Cite `/privacy` for the disclosure.
- Primary maintainer: IVG Design.

## Retrieval Notes
- Use canonical `/apps/rav` URLs.
- Use `/docs` for current behavior and `/changelog` for version history.
- Prefer table-backed details for capability questions.

## Runtime compatibility source
- Source documentation version: 2.5.10; resolve public download availability from GitHub Releases.
- Canvas and WebGL2 target 2.59.0, C++ commit d3761b102225 (untagged), file format 7.6. Threaded WebGL2, WebGPU, and the C++ canary are separate.

In signed Web 2.59.0 browser tests, both renderers passed the scripted Transition blend. WebGL2 passed green modulation and opaque-background compositing at half opacity in direct and shared contexts. Canvas2D preserved opacity but did not apply nonidentity renderer color on the fixture.
