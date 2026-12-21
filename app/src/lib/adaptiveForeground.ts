// Adaptive foregrounds only: never modify component backgrounds or geometry.
type RGB = [number, number, number];
type RGBA = [number, number, number, number];
function parse(value: string): RGBA | null {
  const match = value.match(/^rgba?\(([^)]+)\)$/);
  if (!match) return null;
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some(n => !Number.isFinite(n))) return null;
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}
export function luminance(rgb: RGB): number {
  return rgb.map(n => { const s = n / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; })
    .reduce((sum, n, i) => sum + n * [.2126,.7152,.0722][i], 0);
}
export function contrast(a: RGB, b: RGB): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function readableColor(fg: RGB, bg: RGB, target = 4.5): RGB {
  if (contrast(fg,bg) >= target) return fg;
  const white: RGB = [255,255,255], black: RGB = [0,0,0];
  const end = contrast(white,bg) > contrast(black,bg) ? white : black;
  for (let step=1; step<=100; step++) {
    const next = fg.map((n,i)=>Math.round(n+(end[i]-n)*step/100)) as RGB;
    if (contrast(next,bg)>=target) return next;
  }
  return end;
}
export function installAdaptiveForeground(): void {
  const root = document.getElementById('root');
  if (!root) return;
  const applied = new Set<HTMLElement>();
  let frame = 0;
  const options: MutationObserverInit = {subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','data-theme','aria-selected','aria-pressed','aria-current','disabled','hidden','open']};
  const observer = new MutationObserver(schedule);
  function schedule() { if (!frame) frame=requestAnimationFrame(scan); }
  function scan() {
    frame=0;
    observer.disconnect();
    try {
      for (const el of applied) { el.removeAttribute('data-adaptive-ink'); el.style.removeProperty('--adaptive-ink'); }
      applied.clear();
      const app = root!.querySelector<HTMLElement>('.pc-app[data-theme]');
      if (!app) return;
      const styles = new WeakMap<Element,CSSStyleDeclaration>();
      const backgrounds = new WeakMap<Element,RGB>();
      const style = (el:Element) => { let s=styles.get(el); if(!s){s=getComputedStyle(el);styles.set(el,s);}return s; };
      function background(el:Element):RGB {
        const cached=backgrounds.get(el); if(cached)return cached;
        const s=style(el), own=parse(s.backgroundColor);
        const under:RGB=el.parentElement ? background(el.parentElement) : [255,255,255];
        let result:RGB=under;
        if(own) result=under.map((n,i)=>Math.round(own[i]*own[3]+n*(1-own[3]))) as RGB;
        // For CSS gradients use the mean of explicit RGB stops as an approximation.
        if(s.backgroundImage.includes('gradient(')){
          const stops=(s.backgroundImage.match(/rgba?\([^)]+\)/g)??[]).map(parse).filter((x):x is RGBA=>x!==null);
          if(stops.length)result=result.map((n,i)=>Math.round(stops.reduce((sum,c)=>sum+c[i]*c[3]+n*(1-c[3]),0)/stops.length)) as RGB;
        }
        backgrounds.set(el,result);return result;
      }
      const changes: Array<[HTMLElement,RGB]>=[];
      for(const el of app.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,p,span,div,label,a,button,th,td,li,small,strong,b,em,output,input,select,textarea,option,legend,summary')){
        if(el.closest('[data-adaptive-ignore], [contenteditable=true], [aria-disabled=true], :disabled, .print-table, svg, .track-reference [aria-label="Order status cards"]') || el.hidden)continue;
        const direct=Array.from(el.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim());
        if(!direct&&!el.matches('input,select,textarea,button,a'))continue;
        const s=style(el);if(s.display==='none'||s.visibility==='hidden')continue;
        const fg=parse(s.webkitTextFillColor || s.color) ?? parse(s.color);
        if(!fg||fg[3]===0)continue;
        const bg=background(el);
        const ink=readableColor([fg[0],fg[1],fg[2]],bg);
        if(ink.some((n,i)=>n!==fg[i]))changes.push([el,ink]);
      }
      for(const [el,ink] of changes){el.style.setProperty('--adaptive-ink','rgb('+ink.join(',')+')');el.setAttribute('data-adaptive-ink','');applied.add(el);}
    } finally {observer.observe(root!,options);}
  }
  observer.observe(root,options);
  root.addEventListener('focusin',schedule);
  root.addEventListener('focusout',schedule);
  root.addEventListener('pointerover',schedule);
  root.addEventListener('pointerout',schedule);
  window.addEventListener('resize',schedule);
  schedule();
}
