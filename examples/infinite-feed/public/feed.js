// The feed: loads the next page when the end of the list comes into view, through owafVerify.fetch (inline.js),
// which shows the edge's check in #check-slot when a page is checked and repeats the request once it is solved.
const list = document.getElementById('feed');
const slot = document.getElementById('check-slot');
const status = document.getElementById('status');
const more = document.getElementById('more');
const badge = document.getElementById('risk');

let next = 0;
let loading = false;
let stopped = false;

function show(page) {
  for (const p of page.items) {
    const li = document.createElement('li');
    li.className = 'post';
    const img = document.createElement('img');
    img.src = p.image;
    img.alt = '';
    img.width = 320;
    img.height = 120;
    img.loading = 'lazy';
    const h = document.createElement('h2');
    h.textContent = p.title;
    const body = document.createElement('p');
    body.textContent = p.body;
    li.append(img, h, body);
    list.append(li);
  }
  next = page.next;
  if (page.risk && page.risk.level) badge.textContent = `${page.risk.level} (${page.risk.score})${page.risk.pass ? ', verified' : ''}`;
}

async function load() {
  if (loading || stopped) return;
  loading = true;
  status.textContent = 'Loading posts…';
  // Without the edge (inline.js not served) the feed still works with the plain fetch().
  const verifyFetch = window.owafVerify && window.owafVerify.fetch ? window.owafVerify.fetch : (u, i) => fetch(u, i);
  try {
    const res = await verifyFetch(`/api/feed?cursor=${next}`, {headers: {Accept: 'application/json'}}, {target: slot});
    if (!res.ok) {
      stopped = true;
      status.textContent = res.headers.get('OpenWAF-Mitigated') === 'block' ? 'This session cannot load more posts.' : 'Could not load more posts.';
      return;
    }
    show(await res.json());
    status.textContent = '';
  } catch (e) {
    status.textContent = 'Could not load more posts. Scroll again to retry.';
  } finally {
    loading = false;
  }
  if (more.getBoundingClientRect().top < innerHeight + 400) load();
}

new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && load(), {rootMargin: '400px'}).observe(more);
