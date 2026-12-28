// Coordinates from actual measured fixed nav and the visual viewport (CSS pixels).
export function navLift(rectBottom,applied,viewportTop,viewportHeight,scale){
 if(![rectBottom,applied,viewportTop,viewportHeight,scale].every(Number.isFinite)||viewportHeight<=0||Math.abs(scale-1)>.01)return 0;
 return Math.max(0,Math.ceil(rectBottom+applied-viewportTop-viewportHeight));
}
export function installViewportNavigation(selector){
 const root=document.documentElement;if(root?.dataset){const standalone=typeof navigator==='object'&&navigator.standalone===true||typeof window.matchMedia==='function'&&window.matchMedia('(display-mode: standalone)').matches;root.dataset.jonaxiStandalone=standalone?'1':'0'}
 if(typeof document.querySelector!=='function'||typeof window.addEventListener!=='function'||!window.visualViewport||typeof requestAnimationFrame!=='function')return;const nav=document.querySelector(selector);if(!nav||nav.dataset.jonaxiViewportNav)return;nav.dataset.jonaxiViewportNav='1';
 const vv=window.visualViewport;let queued=false,applied=0,measured=-1;
 function sync(){queued=false;const fixed=getComputedStyle(nav).position==='fixed',rect=nav.getBoundingClientRect();const height=fixed&&Number.isFinite(rect.height)?Math.max(0,Math.ceil(rect.height)):0;if(height!==measured){measured=height;root.style.setProperty('--jonaxi-nav-height',height+'px')}const lift=vv&&fixed&&rect.height>0?navLift(rect.bottom,applied,vv.offsetTop,vv.height,vv.scale):0;if(lift!==applied){applied=lift;nav.style.bottom=lift?lift+'px':'';document.documentElement.style.setProperty('--jonaxi-nav-lift',lift+'px')}}
 function schedule(){if(!queued){queued=true;requestAnimationFrame(sync)}}
 window.addEventListener('resize',schedule);vv?.addEventListener('resize',schedule);vv?.addEventListener('scroll',schedule);if(typeof ResizeObserver==='function')new ResizeObserver(schedule).observe(nav);schedule();
}
export const viewportNavigationScript=selector=>navLift.toString()+';'+installViewportNavigation.toString()+';installViewportNavigation('+JSON.stringify(selector)+');';
