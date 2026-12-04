document.addEventListener('DOMContentLoaded', () => {
  const { $, $$ } = TVMX;
  // START NOW: phones go straight to the remote, big screens to the receiver
  $('#start').addEventListener('click', e => {
    e.preventDefault();
    location.href = matchMedia('(pointer:coarse) and (max-width:900px)').matches ? 'remote' : 'tv';
  });
  const io = new IntersectionObserver(es => es.forEach(x => x.isIntersecting && x.target.classList.add('in')), { threshold: .1 });
  $$('.reveal').forEach(s => io.observe(s));
});
