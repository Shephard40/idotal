/* Website parts. Share, install and offline use need the site's own address, so they stay off inside a preview frame. */
{
  const own = window.top === window.self && /^https?:$/.test(location.protocol);
  const all = (q, f) => Array.prototype.forEach.call(document.querySelectorAll(q), f);
  const url = location.href.split('#')[0];
  if (own) all('.st-share', (b) => {
    b.hidden = false;
    const say = (t) => { b.textContent = t; setTimeout(() => { b.textContent = 'Share'; }, 2500); };
    b.addEventListener('click', () => {
      if (navigator.share) { navigator.share({ title: 'IDOTAL', text: 'Understand the Bias. See the Bigger Picture.', url }).catch(() => {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => say('Link copied'), () => say('Copy the address bar'));
      else say('Copy the address bar');
    });
  });
  let ask = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
  all('.st-install', (a) => a.addEventListener('click', (e) => { if (ask) { e.preventDefault(); ask.prompt(); ask = null; } }));
  const installed = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (installed) all('.st-install, #phone', (el) => { el.hidden = true; });
  if (own && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  const at = (t) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
  const x = new XMLHttpRequest();
  x.open('GET', 'data/updated.json');
  x.onload = () => { try { const u = JSON.parse(x.responseText); all('[data-updated]', (el) => { const t = u[el.getAttribute('data-updated')]; if (t) el.textContent = 'Updated ' + at(t) + ', your time'; }); } catch (e) { /* the times stay hidden */ } };
  x.send();
}
