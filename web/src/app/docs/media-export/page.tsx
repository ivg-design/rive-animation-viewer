import { documentationMetadata } from "@/lib/seo";
import Link from "next/link";
import DocsFigure from "@/components/docs/DocsFigure";
import { asset } from "@/lib/config";

export const metadata = documentationMetadata("media-export", "Media Export & Recording", "Export Rive animations from desktop RAV as video, animated images, or stills. Compare timeline export with live interaction recording.");

export default function MediaExport() {
  return (
    <>
      <h1>Media Export &amp; Recording</h1>

      <p>
        Desktop RAV exports the animation canvas as video, animated images, or still images.
        The media workflow captures Rive output only: application controls and audio are not
        included. Browser RAV does not provide native media export.
      </p>

      <p>
        Open <strong>EXPORT</strong> and choose one of three media workflows. Standalone HTML
        and copy-paste snippets remain a separate fourth choice because they package code rather
        than rendered frames.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/export-chooser.webp?v=curated-2.5.6")}
        alt="RAV Export window with compact cards for still image, timeline, interaction recording, and web code export"
        width={1473}
        height={1394}
        caption="The Export window separates rendered media from standalone HTML and copy-paste code while keeping every workflow in one place."
      />

      <h2>Timeline export</h2>
      <p>
        Select a linear animation, then export its complete authored duration or an exact segment.
        Segment controls accept seconds or zero-based source timeline frames. The start is included
        and the end is excluded, so frames 30–60 contain frames 30 through 59. Output frame rate is
        independent of the timeline&apos;s authored frame rate.
      </p>
      <p>
        Timeline export samples every requested animation frame deterministically. It can encode
        slower than real time on demanding settings, but it does not skip simulation frames to keep
        up with wall time.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/timeline-scrubber.webp?v=curated-2.5.6")}
        alt="RAV timeline scrubber above the status bar paused at frame 30 of 60"
        width={1988}
        height={265}
        caption="Linear-animation preview shows a full-width frame or seconds ruler above the status bar, with a large draggable current-time indicator."
      />

      <DocsFigure
        src={asset("/docs/2.5.6/timeline-export-settings.webp?v=curated-2.5.6")}
        alt="RAV timeline export settings showing full-duration range and H.264 output controls"
        width={2620}
        height={1920}
        caption="Timeline export resolves the authored duration, frame count, output dimensions, frame rate, transparency, quality, and destination before capture."
      />

      <h2>Interaction recording</h2>
      <p>
        Select a state machine to record live pointer interaction and ViewModel edits. Recording
        begins from the current state without an implicit reset. Stop manually with the toolbar
        <strong> STOP</strong> control or <code>Cmd/Ctrl+Shift+R</code>, or choose a duration before
        starting. The shortcut is ignored while typing in an input or editor.
      </p>
      <ul>
        <li><strong>Cursor</strong> overlays RAV&apos;s tracked canvas pointer onto the output only when the cursor option is enabled; leaving it off omits the cursor entirely.</li>
        <li><strong>ViewModel controls</strong> remain live while the export panel is closed.</li>
        <li><strong>No product time ceiling</strong> applies to manual recording; available disk space is the practical duration limit.</li>
        <li><strong>Live frame count</strong> &mdash; the status bar reports the natively accepted frame count and updates live for every format, including alpha and image-sequence captures.</li>
      </ul>

      <h3>Recording clock: live vs. offline</h3>
      <p>
        <strong>Live</strong> tracks wall time: if the device falls behind, RAV renders the missing
        frames individually to catch up, and status reports how far behind as lag.{" "}
        <strong>Offline</strong> never consults wall time &mdash; every simulation frame renders
        exactly once, as fast as capture allows, and the canvas draws at exactly the output size
        so the file does not depend on the preview window. Offline recording requires an explicit
        duration. MCP&apos;s <code>rav_record_start</code> accepts{" "}
        <code>clock: &quot;live&quot; | &quot;offline&quot;</code>; the default is{" "}
        <code>offline</code> when a duration and scheduled interactions are both supplied,
        otherwise <code>live</code>.
      </p>
      <p>
        During a live take, mouse movement, clicks, ViewModel edits and triggers (from the canvas or
        MCP) are timestamped and applied at their matching video frame, so a heavy file that records
        slower than real time still plays your input back at real speed. Scheduled mouse down/up interactions support <code>button</code> values 0 (primary), 1 (middle), and 2 (secondary). Pointer movement is
        smoothed between mouse samples, but never across clicks, exits or ViewModel changes. The
        preview responds to the mouse at least 100 ms late while recording, and reported lag includes
        that window. Input that arrives unusually late lands on the next frame and is counted in the
        receipt rather than stopping the take.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/interaction-recording-settings.webp?v=curated-2.5.6")}
        alt="RAV interaction recording settings with manual stop, output, cursor, and save destination controls"
        width={1470}
        height={1391}
        caption="Interaction recording keeps stop behavior and live-capture guidance beside compact output controls; manual recordings have no product time ceiling."
      />

      <h2>Still image</h2>
      <p>
        Capture the currently visible canvas in either playback mode, or select a precise timeline
        time or frame. PNG and WebP preserve alpha when transparency is enabled. JPG always uses
        the selected matte.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/still-image-export-settings.webp?v=curated-2.5.6")}
        alt="RAV still-image export settings with PNG output selected"
        width={1473}
        height={1392}
        caption="Still export captures the current frame or an exact timeline position as PNG, JPG, or WebP."
      />

      <h2>Formats</h2>
      <table>
        <thead><tr><th>Output</th><th>Formats</th><th>Transparency</th></tr></thead>
        <tbody>
          <tr><td>Video</td><td>H.264 / MP4, H.265 / MP4, VP9 / WebM, ProRes 4444 / MOV</td><td>H.264 and H.265 are opaque; WebM alpha requires a successful decoded-alpha capability probe; ProRes 4444 can be exported with or without alpha</td></tr>
          <tr><td>Animated image</td><td>APNG, GIF</td><td>APNG preserves full alpha; GIF uses binary transparency</td></tr>
          <tr><td>Image sequence</td><td>PNG sequence, JPG sequence</td><td>One file per frame into a directory you choose; PNG preserves alpha, JPG is opaque</td></tr>
          <tr><td>Still image</td><td>PNG, JPG, WebP</td><td>PNG and WebP support alpha; JPG is opaque</td></tr>
        </tbody>
      </table>
      <p>
        Formats appear only when the desktop encoder capability check succeeds. RAV verifies the
        encoder tools and runs small encode/decode probes rather than assuming that an executable
        on disk supports every advertised codec.
      </p>
      <p>
        <strong>ProRes 4444</strong> is available for both timeline export and interaction
        recording and is the recommended way to hand alpha footage to DCC tools. <strong>PNG
        sequence</strong> and <strong>JPG sequence</strong> write one file per frame into a
        directory instead of a single output file.
      </p>
      <p>
        Open <strong>Settings → About</strong> to see the active Rive Web runtime and the exact
        FFmpeg, ffprobe, and optional gifski versions reported by that capability service. Desktop
        packages use pinned, hash-verified Jellyfin FFmpeg/ffprobe resources with their required
        license notices and corresponding source; production does not fall back to arbitrary tools
        on <code>PATH</code>. Missing optional tools remain labeled unavailable.
      </p>

      <h2>Output settings</h2>
      <ul>
        <li><strong>Width and height</strong> default to the artboard. Lock aspect ratio, or set both dimensions for an exact frame size.</li>
        <li><strong>Source scale</strong> offers 100%, 75%, 50%, and 25% shortcuts. Video dimensions must be even.</li>
        <li><strong>Frame rate</strong> supports 1–60 FPS; GIF is capped at 50 FPS and presets may lower it.</li>
        <li><strong>Quality</strong> is 1–100 for lossy encoders. PNG, PNG sequences, and APNG are lossless, so the control is hidden for them.</li>
        <li><strong>Transparent</strong> is available for every format with an alpha channel (ProRes 4444, WebM, APNG, GIF, PNG sequence, PNG, WebP). H.264, H.265, JPG, and JPG sequences are opaque and reject alpha requests; use the matte color behind the animation.</li>
        <li><strong>Save to</strong> uses the yellow folder button to choose both a folder and filename. Changing format clears an incompatible chosen path. For PNG sequence and JPG sequence output, the picker chooses a directory instead of a filename; MCP callers supply that directory as <code>output_path</code>.</li>
      </ul>
      <p>
        A non-empty sequence folder opens a confirmation with <strong>Overwrite</strong>,
        <strong> Choose folder…</strong>, and <strong>Cancel</strong>. Overwrite applies only to
        the current export or recording and replaces numbered sequence frames, keeping unrelated
        files. Choosing another folder returns to the settings before capture starts; cancelling
        either the confirmation or the picker preserves the settings. A folder filled after the
        preflight check returns to the same confirmation at capture start. Unattended MCP callers
        still receive an error unless they explicitly pass <code>overwrite: true</code>.
      </p>

      <h2>GIF size controls</h2>
      <table>
        <thead><tr><th>Preset</th><th>Behavior</th></tr></thead>
        <tbody>
          <tr><td>Source</td><td>Keeps requested dimensions and rate within format limits</td></tr>
          <tr><td>Balanced</td><td>Caps the longest edge at 960 px and frame rate at 20 FPS</td></tr>
          <tr><td>Small</td><td>Caps the longest edge at 480 px and frame rate at 12 FPS</td></tr>
          <tr><td>Custom</td><td>Uses the dimensions, FPS, quality, repeat, and encoder controls you set</td></tr>
          <tr><td>Target size</td><td>Runs up to five attempts against a MiB target and reports whether the target was met</td></tr>
        </tbody>
      </table>
      <p>
        Target size can adjust quality only, or quality plus frame rate and dimensions. RAV keeps
        the animation duration intact. An unmet target is reported with the smallest completed
        result instead of being presented as a guarantee.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/gif-size-options.webp?v=curated-2.5.6")}
        alt="RAV GIF export settings showing preset, target-size, frame-rate, quality, repeat, and encoder controls"
        width={1475}
        height={1392}
        caption="GIF presets combine resolution and frame-rate caps with explicit quality, repeat, encoder, and best-effort target-size controls."
      />

      <h2>Progress, results, and recovery</h2>
      <p>
        Capture, finalization, encoding, verification, and saving appear in the bottom status bar
        with a RAV-yellow progress indicator. The usual playback status returns when the job ends.
        Open <strong>EXPORT</strong> again to inspect the latest result; RAV does not add a duplicate
        result button to the toolbar.
      </p>
      <p>
        Job status is push-based: the native encoder emits progress during encoding, verification,
        and publishing, so the Export overlay no longer polls for updates. Completed job cards can
        be dismissed individually, and the overlay resizes to fit its content instead of keeping a
        fixed footprint.
      </p>
      <p>
        RAV fully decodes a completed artifact before publishing it. Low disk space can stop a
        nonempty recording and finish the accepted portion. A renderer, transport, or write error
        retains acknowledged capture data for recovery instead of publishing an unverified file.
        Explicit cancellation removes that job&apos;s temporary capture.
      </p>

      <DocsFigure
        src={asset("/docs/2.5.6/export-progress-status.webp?v=curated-2.5.6")}
        alt="RAV bottom status bar showing media export progress with a lime progress indicator"
        width={2500}
        height={1800}
        caption="Capture, drain, encoding, validation, and publication progress stays in the normal status area instead of obscuring the canvas."
      />

      <h2>Known limits</h2>
      <ul>
        <li>Alpha WebM at very large sizes (around 2560&times;1440) can exceed the native encoder&apos;s memory ceiling and fail after capture; use ProRes 4444 or a PNG sequence instead.</li>
        <li>APNG encoding of long, large captures is slow and produces very large files.</li>
      </ul>

      <h2>Agent and MCP access</h2>
      <p>
        The same media service is available through eight MCP tools: capability discovery,
        timeline/still export, recording start and stop, job status and cancellation, explicit
        frame stepping, and normalized pointer input. Recording requests can also schedule typed
        ViewModel values, triggers, images, and pointer events on the recording clock. See the
        <Link href={asset("/docs/mcp")}> MCP reference</Link> for the tool list and the repository&apos;s
        detailed media contract for complete request fields.
      </p>

      <h2>Timeline scrubber behavior</h2>
      <p>
        The timeline row appears only for linear-animation preview. Toggle frames or seconds, drag
        the large current-time indicator to seek, and read boundaries from the authored duration.
        The indicator updates on every rendered frame during playback. State machines hide the row
        because they do not have a fixed authored duration.
      </p>
    </>
  );
}
