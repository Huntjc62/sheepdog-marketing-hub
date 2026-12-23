// Public website: phone menu, the current page in the menu, and the monthly/yearly price switch.
(() => {
  const top = document.getElementById('top'), btn = top && top.querySelector('.menu');
  if (btn) btn.addEventListener('click', () => {
    const open = top.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
    btn.textContent = open ? 'Close' : 'Menu';
  });
  if (top) { const sc = () => top.classList.toggle('scrolled', scrollY > 8); addEventListener('scroll', sc, { passive: true }); sc(); }
  const page = document.body.dataset.page;
  document.querySelectorAll('.nav a').forEach((a) => { if (a.dataset.page === page) a.setAttribute('aria-current', 'page'); });
  const yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();
  // Prices: data-m (monthly) and data-y (yearly) on each .price; yearly is 10 x monthly.
  const set = (b) => {
    document.querySelectorAll('.bill button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.bill === b));
    document.querySelectorAll('.price').forEach((p) => { p.querySelector('.amt').textContent = '£' + p.dataset[b === 'yearly' ? 'y' : 'm']; p.querySelector('small').textContent = b === 'yearly' ? ' a year' : ' a month'; });
    document.querySelectorAll('.per').forEach((p) => { p.textContent = b === 'yearly' ? p.dataset.y : p.dataset.m; });
  };
  document.querySelectorAll('.bill button').forEach((x) => x.addEventListener('click', () => set(x.dataset.bill)));
})();
