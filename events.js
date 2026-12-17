(() => {
  const gallery = document.querySelector('.photos');
  const photos = [...gallery.querySelectorAll('img')];
  const photoNav = document.querySelector('.photo-nav');
  let photo = 0;
  function stepPhoto(delta) {
    photo = (photo + delta + photos.length) % photos.length;
    photos.forEach((img, i) => {
      img.classList.toggle('current', i === photo);
      img.setAttribute('aria-hidden', String(i !== photo));
    });
    photoNav.querySelector('#frame').textContent = String(photo + 1).padStart(2, '0');
    photoNav.querySelector('.track').style.setProperty('--frame', photo);
    document.querySelector('#photo-status').textContent =
      'Photo ' + (photo + 1) + ' of ' + photos.length + '. ' + photos[photo].alt;
  }
  function arrows(container, step) {
    container.querySelector('.prev').addEventListener('click', () => step(-1));
    container.querySelector('.next').addEventListener('click', () => step(1));
    container.addEventListener('keydown', e => {
      if (e.target.tagName !== 'BUTTON') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
  }
  photoNav.hidden = false;
  arrows(photoNav, stepPhoto);
  let start;
  gallery.addEventListener('touchstart', e => {
    start = e.touches.length === 1 ? e.touches[0] : null;
  }, {passive:true});
  gallery.addEventListener('touchend', e => {
    if (!start) return;
    const dx = start.clientX - e.changedTouches[0].clientX;
    const dy = start.clientY - e.changedTouches[0].clientY;
    if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) stepPhoto(Math.sign(dx));
    start = null;
  }, {passive:true});

  // The rows remain direct booking links on touch devices and without JavaScript.
  const sessions = document.querySelector('.booking-links');
  const sessionPhotos = document.querySelectorAll('.session-images img');
  function previewSession(session) {
    for (const img of sessionPhotos) {
      img.hidden = img.dataset.session !== session;
    }
  }
  sessions.querySelectorAll('a').forEach(link => {
    link.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') previewSession(link.dataset.session);
    });
    link.addEventListener('focus', () => previewSession(link.dataset.session));
  });
  sessions.addEventListener('pointerleave', () => previewSession(sessions.querySelector(':focus')?.dataset.session || 'group'));
  sessions.addEventListener('focusout', e => {
    if (!sessions.contains(e.relatedTarget)) previewSession('group');
  });

  // Keep the original vertical framing. Only request media after an explicit play action.
  const viewer = document.querySelector('#film-viewer');
  if (!viewer.showModal) return;
  const films = [...document.querySelectorAll('.film')];
  const video = viewer.querySelector('video');
  const error = viewer.querySelector('.message');
  let selected = 0;
  function showFilm(index) {
    selected = (index + films.length) % films.length;
    const film = films[selected];
    const title = film.querySelector('h3').textContent;
    viewer.querySelector('#film-title small').textContent = 'Recap ' + (selected + 1) + ' of ' + films.length;
    viewer.querySelector('#film-title span').textContent = title;
    video.setAttribute('aria-label', 'Spray Day — ' + title);
    error.hidden = true;
    error.querySelector('a').href = film.href;
    if (!viewer.open) viewer.showModal();
    video.src = film.href;
    video.play().catch(() => { /* Native controls remain available if playback requires another tap. */ });
  }
  for (const [index, link] of films.entries()) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      showFilm(index);
    });
  }
  arrows(viewer, delta => showFilm(selected + delta));
  video.addEventListener('error', () => { if (viewer.open && video.error) error.hidden = false; });
  viewer.querySelector('.close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => {
    if (viewer.open) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); });
})();
