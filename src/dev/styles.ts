/** Dev tools stylesheet (lives inside the dev shadow root, so it can't leak into the game UI or be styled by it). */
export const DEV_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.dv-root {
  --bg: #0b0d11;
  --bg2: #161a21;
  --bg3: #0d1014;
  --line: #2b323c;
  --fg: #d6dce3;
  --dim: #87929f;
  --acc: #5fe08f;
  --acc2: #56c4ff;
  --warn: #ffb347;
  --err: #ff6b6b;
  --hit: 44px;
  --font: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
  font: 12px/1.35 var(--font);
  color: var(--fg);
  -webkit-text-size-adjust: 100%;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;
}
@media (pointer: fine) { .dv-root { --hit: 28px; } }

/* ------------------------------------------------------------- launcher */
.dv-dev {
  position: fixed;
  top: max(6px, env(safe-area-inset-top));
  left: max(6px, env(safe-area-inset-left));
  min-width: 44px; min-height: 44px;
  padding: 0 8px;
  font: 700 11px/1 var(--font);
  letter-spacing: 1px;
  color: var(--acc);
  background: rgba(8, 10, 13, 0.82);
  border: 1px solid rgba(95, 224, 143, 0.55);
  border-radius: 8px;
  pointer-events: auto;
  touch-action: manipulation;
  cursor: pointer;
  opacity: 0.72;
}
.dv-dev.on { opacity: 1; background: rgba(95, 224, 143, 0.16); }
.dv-dock {
  position: fixed;
  top: max(6px, env(safe-area-inset-top));
  left: calc(max(6px, env(safe-area-inset-left)) + 54px);
  right: max(6px, env(safe-area-inset-right));
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
  pointer-events: none;
}
.dv-dock > * { pointer-events: auto; }
.dv-status {
  pointer-events: none !important;
  padding: 4px 8px;
  color: var(--dim);
  background: rgba(8, 10, 13, 0.7);
  border-radius: 6px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 46vw;
}

/* ------------------------------------------------------------- panels */
.dv-panel {
  position: fixed;
  display: flex; flex-direction: column;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55);
  pointer-events: auto;
  max-width: calc(100vw - 12px);
  overflow: hidden;
}
.dv-panel.front { border-color: #3d4755; }
.dv-head {
  display: flex; align-items: center; gap: 4px;
  min-height: var(--hit);
  padding: 0 0 0 10px;
  background: var(--bg2);
  border-bottom: 1px solid var(--line);
  touch-action: none;
  cursor: grab;
  flex: none;
}
.dv-head:active { cursor: grabbing; }
.dv-title { flex: 1; font-weight: 700; color: var(--acc); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dv-head .dv-b { border: 0; background: transparent; color: var(--dim); min-width: var(--hit); font-size: 15px; }
.dv-head .dv-b:active { color: var(--fg); }
.dv-body {
  overflow: auto;
  overscroll-behavior: contain;
  touch-action: pan-x pan-y;
  -webkit-overflow-scrolling: touch;
  padding: 8px 10px 10px;
  flex: 1 1 auto;
  min-height: 0;
}
.dv-panel.collapsed .dv-body { display: none; }

/* ------------------------------------------------------------- controls */
.dv-b {
  min-height: var(--hit); min-width: var(--hit);
  padding: 0 10px;
  font: inherit;
  color: var(--fg);
  background: #1e242c;
  border: 1px solid var(--line);
  border-radius: 6px;
  touch-action: manipulation;
  cursor: pointer;
  white-space: nowrap;
}
.dv-b:active { background: #28303a; }
.dv-b.on { color: var(--acc); border-color: rgba(95, 224, 143, 0.6); background: rgba(95, 224, 143, 0.12); }
.dv-b.warn { color: var(--warn); border-color: rgba(255, 179, 71, 0.5); }
.dv-b.danger { color: var(--err); border-color: rgba(255, 107, 107, 0.45); }
.dv-b:disabled { opacity: 0.4; cursor: default; }
.dv-b.sm { min-width: 0; padding: 0 7px; }
.dv-in {
  min-height: var(--hit);
  padding: 0 8px;
  font: inherit;
  color: var(--fg);
  background: var(--bg3);
  border: 1px solid var(--line);
  border-radius: 6px;
  -webkit-user-select: text; user-select: text;
  touch-action: manipulation;
  min-width: 0;
}
.dv-in:focus { outline: none; border-color: var(--acc2); }
select.dv-in { padding-right: 4px; }
textarea.dv-in { width: 100%; min-height: 120px; padding: 6px 8px; resize: vertical; white-space: pre-wrap; word-break: break-word; font-size: 11px; touch-action: pan-x pan-y; }
@media (pointer: coarse) { .dv-in, textarea.dv-in { font-size: 16px; } textarea.dv-in { font-size: 13px; } }
.dv-check { display: inline-flex; align-items: center; gap: 6px; min-height: var(--hit); cursor: pointer; touch-action: manipulation; }
.dv-check input { width: 20px; height: 20px; margin: 0; accent-color: var(--acc); }

.dv-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0; }
.dv-row.nowrap { flex-wrap: nowrap; }
.dv-grow { flex: 1 1 auto; min-width: 0; }
.dv-sec { margin: 10px 0 4px; color: var(--dim); font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; font-size: 11px; }
.dv-sec:first-child { margin-top: 2px; }
.dv-k { color: var(--dim); }
.dv-v { color: var(--fg); }
.dv-mono { white-space: pre-wrap; word-break: break-all; }
.dv-note { color: var(--dim); font-size: 11px; margin: 4px 0; }
.dv-err { color: var(--err); }
.dv-warn { color: var(--warn); }
.dv-ok { color: var(--acc); }
.dv-tag { display: inline-block; padding: 1px 5px; border-radius: 4px; font-size: 10px; border: 1px solid var(--line); color: var(--dim); white-space: nowrap; }
.dv-tag.real { color: var(--acc); border-color: rgba(95, 224, 143, 0.5); }
.dv-tag.placeholder { color: var(--warn); border-color: rgba(255, 179, 71, 0.5); }
.dv-tag.missing { color: var(--err); border-color: rgba(255, 107, 107, 0.5); }
.dv-tag.checking, .dv-tag.unknown { color: var(--dim); }
.dv-kv { display: grid; grid-template-columns: max-content 1fr; gap: 2px 10px; }
.dv-kv > :nth-child(odd) { color: var(--dim); }
.dv-meter { position: relative; height: 6px; background: #22282f; border-radius: 3px; overflow: hidden; min-width: 40px; }
.dv-meter > i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--acc); }
.dv-meter.hot > i { background: var(--warn); }
.dv-meter.over > i { background: var(--err); }
.dv-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.dv-chip { padding: 2px 6px; background: #1b2027; border: 1px solid var(--line); border-radius: 10px; font-size: 11px; -webkit-user-select: text; user-select: text; }

/* lists */
.dv-list { border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
.dv-item {
  display: flex; align-items: center; gap: 6px;
  min-height: var(--hit);
  padding: 2px 8px;
  border-top: 1px solid #20262e;
  cursor: pointer;
  touch-action: manipulation;
}
.dv-item:first-child { border-top: 0; }
.dv-item:active { background: #1d232a; }
.dv-item.cur { background: rgba(86, 196, 255, 0.12); color: var(--acc2); }
.dv-item.sel { background: rgba(95, 224, 143, 0.12); color: var(--acc); }
.dv-item .dv-grow { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dv-group { margin: 8px 0 4px; color: var(--acc2); font-weight: 700; cursor: pointer; min-height: var(--hit); display: flex; align-items: center; gap: 6px; touch-action: manipulation; }

/* tables */
.dv-table { width: 100%; border-collapse: collapse; }
.dv-table td, .dv-table th { padding: 2px 4px; border-top: 1px solid #20262e; text-align: left; vertical-align: middle; }
.dv-table th { color: var(--dim); font-weight: 400; font-size: 11px; border-top: 0; }
.dv-table tr.unset td:first-child { color: var(--dim); font-style: italic; }
.dv-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
.dv-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 5px; vertical-align: middle; }

/* log */
.dv-log { font-size: 11px; line-height: 1.4; max-height: 46vh; overflow: auto; touch-action: pan-x pan-y; overscroll-behavior: contain; background: var(--bg3); border: 1px solid var(--line); border-radius: 6px; padding: 4px 6px; -webkit-user-select: text; user-select: text; }
.dv-log div { white-space: pre-wrap; word-break: break-word; }
.dv-log .t { color: #5d6773; margin-right: 6px; }
.dv-log .trigger { color: var(--acc); }
.dv-log .action { color: var(--acc2); }
.dv-log .warn { color: var(--warn); }
.dv-log .info { color: var(--fg); }

/* tabs */
.dv-tabs { display: flex; gap: 4px; margin-bottom: 6px; }

/* overlay (hotspot editor) */
.dv-overlay { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; touch-action: none; }
.dv-overlay.capture { pointer-events: auto; cursor: crosshair; }

/* radar */
.dv-radar { display: block; margin: 0 auto; touch-action: manipulation; }
`
