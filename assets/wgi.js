/* What goes in: shared by the home and about pages */
(function(){
  var root=document.getElementById('inside'); if(!root) return;
  var calm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. headline: wrap every letter so each one can bounce in and hop on hover */
  var h=root.querySelector('h2'), i=0;
  h.setAttribute('aria-label',h.textContent);
  h.innerHTML=h.textContent.trim().split(' ').map(function(word){
    return '<span class="w" aria-hidden="true">'+word.split('').map(function(ch){return '<span class="l" style="--i:'+(i++)+'">'+ch+'</span>';}).join('')+'</span>';
  }).join(' ');

  /* 2. ribbon: slide the text along the wave, looping after one phrase */
  var run=root.querySelector('#wgi-run'), unit=root.querySelector('#wgi-measure').getComputedTextLength()||900, off=0, last=0;
  function ribbon(t){
    if(last){ off-=(t-last)*0.055; if(off<=-unit) off+=unit; run.setAttribute('startOffset',off.toFixed(1)); }
    last=t; requestAnimationFrame(ribbon);
  }
  if(!calm) requestAnimationFrame(ribbon);

  /* 4. replay the entrance each time the section scrolls back into view */
  if('IntersectionObserver' in window && !calm){
    var seen=true;
    new IntersectionObserver(function(es){
      es.forEach(function(e){
        if(e.isIntersecting && !seen){
          root.querySelectorAll('.wgi-card,.wgi h2 .l').forEach(function(el){ el.style.animation='none'; void el.offsetWidth; el.style.animation=''; });
        }
        seen=e.isIntersecting;
      });
    },{threshold:0.25}).observe(root);
  }
})();
