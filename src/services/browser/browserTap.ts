/**
 * Coordinate tap used by the screenshot fallback. It performs exactly one activation step so a control that
 * increments or submits cannot run twice. Screenshot pixels are scaled to the page's CSS viewport first.
 */
export function tapScript(x: number, y: number, shot?: { width: number; height: number } | null): string {
  const scale = shot && shot.width > 0 && shot.height > 0
    ? `var cx = ${x} * ((window.innerWidth || ${shot.width}) / ${shot.width}); var cy = ${y} * ((window.innerHeight || ${shot.height}) / ${shot.height});`
    : `var cx = ${x}; var cy = ${y};`;
  return `(function(){try{${scale} var el=document.elementFromPoint(cx,cy); if(!el){return;} try{el.scrollIntoView({block:'center',inline:'nearest'});}catch(e0){} var r=el.getBoundingClientRect(); var tx=r.left+r.width/2, ty=r.top+r.height/2; if(typeof el.click==='function'){el.click();}else if(typeof MouseEvent==='function'){el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window,clientX:tx,clientY:ty,button:0}));}}catch(e){}})(); true;`;
}
