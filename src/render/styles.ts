/** CSS for the renderer's DOM layers (injected once). */
const CSS = `
.r7-layer{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1}
.r7-text-group{position:absolute;inset:0;pointer-events:none}
.r7-text{position:absolute;left:0;top:0;transform-origin:0 0;display:flex;align-items:center;justify-content:center;
  text-align:center;white-space:pre-wrap;line-height:1.25;color:#1d1b18;will-change:transform;backface-visibility:hidden;
  -webkit-backface-visibility:hidden;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;
  overflow:visible;box-sizing:border-box}
.r7-hints{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.r7-hints .r7-pulse{animation:r7-pulse 2.6s ease-in-out infinite}
@keyframes r7-pulse{0%,100%{opacity:.5}50%{opacity:1}}
.r7-cctv{position:absolute;inset:0;pointer-events:none;color:rgba(214,236,214,.9);
  font-family:"PingFang SC","Heiti SC","Hiragino Sans GB","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;
  font-variant-numeric:tabular-nums;font-size:clamp(14px,2.05vw,28px);letter-spacing:.07em;
  text-shadow:0 0 6px rgba(150,255,170,.35),0 0 1px rgba(0,0,0,.9)}
.r7-cctv-name{position:absolute;left:calc(6.5% + env(safe-area-inset-left,0px));top:calc(7% + env(safe-area-inset-top,0px));white-space:pre}
.r7-cctv-time{position:absolute;right:calc(6.5% + env(safe-area-inset-right,0px));bottom:calc(7.5% + env(safe-area-inset-bottom,0px));white-space:pre}
.r7-cctv-rec{color:rgba(255,70,60,.95);text-shadow:0 0 6px rgba(255,60,50,.6);margin-right:.5em;animation:r7-rec 1.2s steps(1,end) infinite}
@keyframes r7-rec{0%{opacity:1}50%{opacity:.15}}
.r7-videos{position:fixed;left:0;top:0;width:64px;height:48px;overflow:hidden;pointer-events:none;opacity:1;z-index:-2147483647}
.r7-videos>video{position:absolute;left:0;top:0;width:64px;height:48px;object-fit:cover}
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
