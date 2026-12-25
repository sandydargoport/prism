// Front page (overrides/home.html): a clip plays while it is on screen, and
// one button pauses them all. document$ fires on the first load and again each
// time Material's instant navigation swaps a page in.
document$.subscribe(() => {
  const stop = document.querySelector('.pl-stop');
  if (!stop) return;
  const clips = [...document.querySelectorAll('.pl video')];
  const seen = new Set();
  let on = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sync = () => {
    for (const clip of clips) {
      if (on && seen.has(clip)) clip.play().catch(() => {});
      else clip.pause();
    }
    stop.textContent = on ? 'Pause clips' : 'Play clips';
    stop.hidden = seen.size === 0;
  };
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) seen.add(e.target);
      else seen.delete(e.target);
    }
    sync();
  }, { threshold: 0.25 });
  for (const clip of clips) {
    clip.muted = true;
    watch.observe(clip);
  }
  stop.addEventListener('click', () => { on = !on; sync(); });
});
