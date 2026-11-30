/** CSS for the renderer's DOM layers (injected once). */
const CSS = `
.r7-layer{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1}
.r7-text-group{position:absolute;inset:0;pointer-events:none}
.r7-text{position:absolute;left:0;top:0;transform-origin:0 0;display:flex;align-items:center;justify-content:center;
  text-align:center;white-space:pre-wrap;line-height:1.25;color:#1d1b18;will-change:transform;backface-visibility:hidden;
  -webkit-backface-visibility:hidden;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;
  overflow:visible;box-sizing:border-box}
.r7-hints{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
/* interaction markers (render/hints.ts): small and see-through at rest (a light tint, a thin outline, the glyph with
   a soft shadow) so the picture stays the picture; brighter while flashing (arrival, a tap on nothing). Hotspots warm
   (use / look / read), exits cool (go), turns as faint edge pills */
.r7-hints .r7-mk{transition:opacity .45s ease;opacity:.66}
.r7-hints .r7-mk.off{opacity:0}
.r7-hints[data-level=subtle] .r7-mk-turn,.r7-hints[data-level=subtle] .r7-mk-exit{opacity:.55}
.r7-hints.r7-flash .r7-mk{opacity:.95}
.r7-hints.r7-flash .r7-mk.off{opacity:0}
.r7-hints[data-level=subtle].r7-flash .r7-mk-hotspot:not(.off){opacity:.95}
.r7-hints .r7-badge{fill:rgba(12,14,16,.24);stroke-width:1.3}
.r7-hints .r7-mk-hotspot .r7-badge{stroke:rgba(255,226,170,.85)}
.r7-hints .r7-mk-exit .r7-badge{stroke:rgba(205,228,255,.88)}
.r7-hints .r7-ring{fill:none;stroke-width:1.2;opacity:0}
.r7-hints .r7-mk-hotspot .r7-ring{stroke:rgba(255,226,170,.7)}
.r7-hints .r7-mk-exit .r7-ring{stroke:rgba(205,228,255,.7)}
.r7-hints .r7-glyph{fill:none;stroke:#fff;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}
.r7-hints .r7-mk-hotspot .r7-glyph{stroke:#fff3dc}
.r7-hints .r7-pill{fill:rgba(12,14,16,.22);stroke:rgba(255,255,255,.38);stroke-width:1.2}
.r7-hints .r7-mk-turn .r7-glyph{stroke-width:2.6}
.r7-hints .r7-cap{fill:#f4f6f8;font-size:11.5px;font-weight:500;letter-spacing:.1em;paint-order:stroke;stroke:rgba(0,0,0,.62);
  stroke-width:3px;stroke-linejoin:round;font-family:"PingFang SC","Heiti SC","Hiragino Sans GB","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif}
.r7-hints .r7-mk-exit .r7-cap{opacity:.85}
.r7-hints.r7-flash .r7-mk-exit .r7-cap{opacity:1}
.r7-hints .r7-cap-in{font-size:13px;stroke:none;letter-spacing:.18em}
.r7-hints .r7-mk-in{filter:drop-shadow(0 0 2px rgba(0,0,0,.7))}
.r7-hints .r7-lock circle{fill:rgba(28,29,31,.8);stroke:rgba(255,255,255,.75);stroke-width:1.2}
.r7-hints .r7-lock path{fill:none;stroke:#fff;stroke-width:1.4;stroke-linejoin:round}
.r7-hints .r7-mk.locked .r7-badge{stroke:rgba(200,206,214,.7)}
/* the ring breathes outward while the markers are flashing (arrival, a tap on nothing) */
.r7-hints.r7-flash .r7-mk:not(.r7-mk-turn) .r7-ring{animation:r7-ring 1.2s ease-out infinite}
@keyframes r7-ring{0%{opacity:.85;transform:scale(.78)}100%{opacity:0;transform:scale(1.18)}}
.r7-hints .r7-ring{transform-box:fill-box;transform-origin:center}
.r7-hints .r7-ripple{fill:rgba(255,255,255,.08);stroke:rgba(255,255,255,.75);stroke-width:2;transform-box:fill-box;
  transform-origin:center;animation:r7-ripple .5s ease-out forwards}
.r7-hints .r7-ripple.hit{stroke:rgba(255,236,190,.95)}
@keyframes r7-ripple{0%{opacity:1;transform:scale(.35)}100%{opacity:0;transform:scale(1.25)}}
@media (prefers-reduced-motion:reduce){.r7-hints .r7-ring,.r7-hints .r7-ripple{animation:none}}
.r7-cctv{position:absolute;inset:0;pointer-events:none;color:rgba(214,236,214,.9);
  font-family:"PingFang SC","Heiti SC","Hiragino Sans GB","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;
  font-variant-numeric:tabular-nums;font-size:clamp(14px,calc(var(--r7-win-w,100vw)*.0205),28px);letter-spacing:.07em;
  text-shadow:0 0 6px rgba(150,255,170,.35),0 0 1px rgba(0,0,0,.9)}
.r7-cctv-name{position:absolute;left:calc(6.5% + env(safe-area-inset-left,0px));top:calc(7% + env(safe-area-inset-top,0px));white-space:pre}
/* the timestamps stay left of the HUD's torch and phone buttons (bottom right, 144 px wide with their margin) and the
   quadrant names below the HUD clock (top left) */
.r7-cctv-time{position:absolute;right:calc(6.5% + 96px + env(safe-area-inset-right,0px));bottom:calc(7.5% + env(safe-area-inset-bottom,0px));white-space:pre}
.r7-cctv-rec{color:rgba(255,70,60,.95);text-shadow:0 0 6px rgba(255,60,50,.6);margin-right:.5em;animation:r7-rec 1.2s steps(1,end) infinite}
.r7-nosignal .r7-cctv-rec{visibility:hidden}
.r7-cctv-split{font-size:clamp(10px,calc(var(--r7-win-w,100vw)*.0115),16px)}
.r7-cctv-q{position:absolute;width:50%;height:50%}
.r7-cctv-q .r7-cctv-name{left:calc(9% + 4px);top:calc(7% + 12px)}
.r7-cctv-q .r7-cctv-time{right:calc(9% + 4px);bottom:7%}
.r7-cctv-q:nth-child(4) .r7-cctv-time{right:max(calc(9% + 4px),calc(166px + env(safe-area-inset-right,0px)))}
/* wide side gutters (phones, html[data-gutter=wide]): the labels sit on the picture window, the HUD buttons and the
   notch live in the gutters, so no HUD / safe-area clearance is needed */
[data-gutter=wide] .r7-cctv-name{left:6.5%;top:calc(7% + env(safe-area-inset-top,0px))}
[data-gutter=wide] .r7-cctv-time{right:6.5%}
[data-gutter=wide] .r7-cctv-q .r7-cctv-name{left:calc(9% + 4px);top:7%}
[data-gutter=wide] .r7-cctv-q .r7-cctv-time,[data-gutter=wide] .r7-cctv-q:nth-child(4) .r7-cctv-time{right:calc(9% + 4px);bottom:7%}
.r7-text.r7-fx-emboss{color:rgba(40,36,32,.5);text-shadow:.04em .05em 0 rgba(255,250,240,.32),-.03em -.035em 0 rgba(0,0,0,.55)}
.r7-text.r7-fx-scratch{color:rgba(232,226,212,.62);letter-spacing:.03em;text-shadow:0 .05em 0 rgba(0,0,0,.65),.02em 0 0 rgba(255,255,255,.18);filter:blur(.15px)}
.r7-text.r7-fx-fog{color:rgba(22,28,32,.5);text-shadow:0 0 .14em rgba(214,224,228,.4),0 .1em .18em rgba(12,16,20,.35);filter:blur(.45px)}
.r7-text.r7-fx-glow{text-shadow:0 0 .18em currentColor,0 0 .5em currentColor,0 0 1.1em currentColor}
@keyframes r7-rec{0%{opacity:1}50%{opacity:.15}}
.r7-videos{position:fixed;left:0;top:0;width:64px;height:48px;overflow:hidden;pointer-events:none;opacity:1;z-index:-2147483647}
.r7-videos>video{position:absolute;left:0;top:0;width:64px;height:48px;object-fit:cover}
.r7-gutter{position:fixed;inset:0;background:#050607;pointer-events:none}
.r7-stage{position:fixed;inset:0;overflow:hidden;background:#000;pointer-events:none;contain:strict}
.r7-stage *{pointer-events:none}
.r7-scene{position:absolute;inset:0;transform-origin:50% 50%;will-change:transform,opacity}
.r7-frame{position:absolute;overflow:hidden}
.r7-frame img,.r7-frame video{position:absolute;display:block;max-width:none;user-select:none;-webkit-user-select:none}
`

let injected = false

export function injectStyles(): void {
  if (injected || typeof document === 'undefined') return
  injected = true
  const el = document.createElement('style')
  el.setAttribute('data-r7', 'render')
  el.textContent = CSS
  document.head.appendChild(el)
}

export function setMask(el: HTMLElement, value: string): void {
  const s = el.style as CSSStyleDeclaration & { webkitMaskImage?: string }
  s.webkitMaskImage = value
  s.maskImage = value
}
