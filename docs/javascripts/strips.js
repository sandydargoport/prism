// Screenshots page: small pictures under each strip choose the big one, in
// place of the browser's scroll bar. Without this script the bar stays.
document$.subscribe(() => {
  for (const strip of document.querySelectorAll('.shot-strip:not(.shot-strip--picks)')) {
    const shots = [...strip.querySelectorAll(':scope > figure')];
    const picks = document.createElement('div');
    picks.className = 'shot-picks';
    // Where the strip stops for each one: the last cannot reach the left edge.
    const stop = (shot) => Math.min(shot.offsetLeft - shots[0].offsetLeft, strip.scrollWidth - strip.clientWidth);
    const buttons = shots.map((shot) => {
      const button = document.createElement('button');
      const small = document.createElement('img');
      small.src = shot.querySelector('img').src;
      small.alt = '';
      button.type = 'button';
      button.setAttribute('aria-label', `Show ${shot.querySelector('strong')?.textContent ?? shot.querySelector('img').alt}`);
      button.append(small);
      button.addEventListener('click', () => {
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        strip.scrollTo({ left: stop(shot), behavior: still ? 'auto' : 'smooth' });
      });
      return button;
    });
    const mark = () => {
      const off = shots.map((shot) => Math.abs(stop(shot) - strip.scrollLeft));
      const now = off.indexOf(Math.min(...off));
      buttons.forEach((button, i) => button.setAttribute('aria-current', String(i === now)));
    };
    strip.addEventListener('scroll', mark, { passive: true });
    picks.append(...buttons);
    strip.after(picks);
    strip.classList.add('shot-strip--picks');
    mark();
  }
});
