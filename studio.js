(() => {
  const $ = s => document.querySelector(s);
  const strip = $('#photos'), lightbox = $('#lightbox'), tour = $('#tour');
  const photos = [...strip.querySelectorAll('img')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  function showPhoto(i) {
    index = (i + photos.length) % photos.length;
    const full = lightbox.querySelector('img');
    full.src = photos[index].src;
    full.alt = photos[index].alt;
    $('#photo-count').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(photos.length).padStart(2, '0');
    if (!reduced.matches && full.animate) full.animate([{opacity:.5},{opacity:1}], {duration:250});
  }
  photos.forEach((img, i) => {
    const button = img.parentElement;
    button.setAttribute('aria-label', 'View photo ' + (i+1) + ' of ' + photos.length + ', ' + img.alt);
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => { showPhoto(i); lightbox.showModal(); };
  });
  function scrollPhotos(step) {
    const left = strip.scrollLeft;
    const end = strip.scrollWidth - strip.clientWidth;
    const stops = photos.map(img => img.parentElement.offsetLeft - photos[0].parentElement.offsetLeft);
    const next = step > 0
      ? left >= end - 2 ? 0 : stops.find(x => x > left + 2) ?? end
      : left <= 2 ? end : stops.reverse().find(x => x < left - 2) ?? 0;
    strip.scrollTo({left: next, behavior: reduced.matches ? 'instant' : 'smooth'});
  }
  $('#gallery .prev').onclick = () => scrollPhotos(-1);
  $('#gallery .next').onclick = () => scrollPhotos(1);
  $('#lightbox .prev').onclick = () => showPhoto(index-1);
  $('#lightbox .next').onclick = () => showPhoto(index+1);
  strip.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = photos.findIndex(img => img.parentElement === e.target);
    photos[(i + (e.key === 'ArrowRight' ? 1 : -1) + photos.length) % photos.length].parentElement.focus();
  };
  lightbox.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    showPhoto(index + (e.key === 'ArrowRight' ? 1 : -1));
  };
  let start;
  lightbox.onpointerdown = e => {
    start = e.isPrimary && !e.target.closest('button') ? e : null;
  };
  lightbox.onpointercancel = () => start = null;
  lightbox.onpointerup = e => {
    if (start && e.pointerId === start.pointerId) {
      const dx = e.clientX - start.clientX;
      if (Math.abs(dx) > Math.max(48, Math.abs(e.clientY-start.clientY)*1.5)) showPhoto(dx>0 ? -1 : 1);
      start = null;
    }
  };
  document.querySelectorAll('dialog').forEach(d => {
    d.querySelector('.close').onclick = () => d.close();
  });
  const rooms = document.querySelectorAll('.rooms button,.marker');
  rooms.forEach(b => {
    const highlight = active => rooms.forEach(el => {
      if (el.dataset.tour === b.dataset.tour) el.classList.toggle('active',active);
    });
    for (const ev of ['mouseenter','focus']) b.addEventListener(ev,()=>highlight(true));
    for (const ev of ['mouseleave','blur']) b.addEventListener(ev,()=>highlight(false));
  });
  // Leave the poster and its room links usable until the first 3D frame is ready.
  function setupPreview() {
    if (!window.WebGL2RenderingContext || !window.DecompressionStream ||
        navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType)) return;

    const floor = $('.floor'), model = $('.model'), canvas = model.querySelector('canvas');
    const pins = [...floor.querySelectorAll('.marker')], toggle = floor.querySelector('.spin');
    const hover = matchMedia('(hover: hover)');
    let visible = false, paused = false, loading = false, render;
    let frame = 0, last = 0, phase = 0, turn = 0, tilt = 0, pointer = null;
    const active = () => visible && !document.hidden && !reduced.matches && !document.querySelector('dialog[open]');
    function poster() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      model.classList.remove('ready');
      toggle.hidden = true;
      pins.forEach(pin => { pin.style.left = ''; pin.style.top = ''; });
    }
    function sync() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      if (reduced.matches) return poster();
      if (!active()) return;
      if (!render && !loading) {
        loading = true;
        model.querySelector('img').decode().catch(() => {}).then(() => createStudioPreview(canvas,pins))
          .then(draw => { render = draw; sync(); })
          .catch(poster);
      }
      if (render) frame = requestAnimationFrame(tick);
    }
    function tick(time) {
      frame = 0;
      if (last && time-last < 30) { frame = requestAnimationFrame(tick); return; }
      const dt = last ? Math.min(.07,(time-last)/1000) : 1/60;
      last = time;
      const hold = paused || pins.some(pin => pin.matches(':focus-visible,:active') ||
        (hover.matches && pin.matches(':hover')));
      if (!hold) {
        if (!pointer) phase += dt * .39;
        const yaw = pointer ? pointer.x * .21 : .185 * Math.sin(phase);
        const pitch = pointer ? pointer.y * .115 : 0;
        const ease = 1 - Math.exp(-dt * (pointer ? 6 : 3));
        turn += (yaw-turn) * ease;
        tilt += (pitch-tilt) * ease;
        if (!pointer || Math.abs(yaw-turn)+Math.abs(pitch-tilt) > .0002)
          frame = requestAnimationFrame(tick);
      }
      render(turn, tilt);
      model.classList.add('ready');
      toggle.hidden = false;
    }
    toggle.onclick = () => {
      paused = !paused;
      pointer = null;
      toggle.classList.toggle('paused',paused);
      toggle.title = paused ? 'Resume 3D rotation' : 'Pause 3D rotation';
      toggle.setAttribute('aria-label',toggle.title);
      sync();
    };
    floor.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || paused || !render || reduced.matches || !model.contains(e.target)) return;
      const box = floor.getBoundingClientRect();
      pointer = { x:2*(e.clientX-box.left)/box.width-1, y:2*(e.clientY-box.top)/box.height-1 };
      if (!frame) sync();
    });
    floor.addEventListener('pointerleave', () => { pointer = null; sync(); });
    pins.forEach(pin => {
      for (const event of ['pointerenter','pointerleave','focus','blur']) pin.addEventListener(event,sync);
    });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); render = null; poster(); });
    canvas.addEventListener('webglcontextrestored', () => { loading = false; sync(); });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(floor);
    new ResizeObserver(sync).observe(floor);
    const dialogs = new MutationObserver(sync);
    document.querySelectorAll('dialog').forEach(d => dialogs.observe(d,{attributes:true,attributeFilter:['open']}));
    document.addEventListener('visibilitychange',sync);
    reduced.addEventListener('change',sync);
  }
  setupPreview();

  let viewer, request = 0;
  async function openTour(where) {
      const id = ++request;
      if (!tour.open) tour.showModal();
      $('#loading').hidden = false;
      try {
        viewer ??= createTour(tour);
        const show = await viewer;
        if (tour.open && request === id) {
          show(where);
          $('#loading').hidden = true;
        }
      } catch (error) {
        viewer = null;
        $('#loading').textContent = 'The 3D view couldn’t load. Check your connection and WebGL settings, or close this view to explore the photos and floor plan.';
        console.error(error);
      }
  }
  document.querySelectorAll('[data-tour]').forEach(button => {
    button.onclick = () => openTour(button.dataset.tour);
  });

  const plan = $('#measurements'), pane = $('.plan-scroll'), drawing = $('.plan-scroll picture');
  const landscape = matchMedia('(orientation: landscape)');
  const sizes = $('.toggle-sizes');
  const touches = new Map();
  let scale = 1;

  // Fit the entire drawing first. Zoom around the middle or the pinch point.
  function resizePlan(next, focus, previous = focus) {
    if (!plan.open || !pane.clientHeight) return;
    const box = pane.getBoundingClientRect(), art = drawing.getBoundingClientRect();
    const cx = box.left + box.width/2, cy = box.top + box.height/2;
    const fx = ((previous?.x ?? cx) - art.left) / art.width;
    const fy = ((previous?.y ?? cy) - art.top) / art.height;
    scale = Math.min(8, Math.max(1, next));
    const ratio = landscape.matches ? 3240/1260 : 1260/3240;
    const w = Math.min(pane.clientWidth, pane.clientHeight * ratio) * scale;
    drawing.style.width = w + 'px';
    drawing.style.height = w / ratio + 'px';
    pane.scrollLeft = scale === 1 ? 0 : fx*w - ((focus?.x ?? cx) - box.left);
    pane.scrollTop = scale === 1 ? 0 : fy*w/ratio - ((focus?.y ?? cy) - box.top);
    pane.classList.toggle('zoomed', scale > 1);
    $('#larger').disabled = scale === 8;
    $('#smaller').disabled = scale === 1;
  }
  new ResizeObserver(() => resizePlan(1)).observe(pane);
  landscape.addEventListener('change', () => resizePlan(1));
  document.querySelectorAll('[data-plan]').forEach(button => {
    button.onclick = () => {
      sizes.setAttribute('aria-expanded','false');
      plan.showModal();
      $('#sizes').scrollTop = 0;
      resizePlan(1);
    };
  });
  sizes.onclick = () => sizes.setAttribute('aria-expanded', sizes.getAttribute('aria-expanded') !== 'true');
  document.querySelectorAll('[data-room]').forEach(button => {
    button.onclick = () => {
      plan.close();
      openTour(button.dataset.room);
    };
  });
  $('#fit').onclick = () => resizePlan(1);
  $('#larger').onclick = () => resizePlan(scale * 1.6);
  $('#smaller').onclick = () => resizePlan(scale / 1.6);
  plan.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') resizePlan(scale*1.6);
    if (e.key === '-') resizePlan(scale/1.6);
    if (e.key === '0') resizePlan(1);
  });
  pane.ondblclick = e => resizePlan(scale > 1 ? 1 : 2.5, e);
  function gesture() {
    const [a, b = a] = touches.values();
    return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.max(1, Math.hypot(a.x-b.x, a.y-b.y))};
  }
  pane.onpointerdown = e => {
    if (e.button !== 0 || touches.size >= 2) return;
    pane.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, e);
  };
  pane.onpointermove = e => {
    if (!touches.has(e.pointerId)) return;
    const before = gesture();
    touches.set(e.pointerId, e);
    const after = gesture();
    resizePlan(scale * after.distance / before.distance, after, before);
  };
  pane.onlostpointercapture = e => touches.delete(e.pointerId);
  plan.addEventListener('close', () => touches.clear());

  const form = $('.booking-form');
  form.querySelector("button").disabled = false;
  form.onsubmit = async e => {
    e.preventDefault();
    const lines = [...form.querySelectorAll('input,select,textarea')].map(input => {
      const text = input.tagName === 'SELECT' ? input.selectedOptions[0].text : input.value;
      return input.labels[0].textContent + ' — ' + text;
    });
    const summary = ['Complete Studio booking request', ...lines].join('\n');
    const out = form.querySelector('output');
    try {
      await navigator.clipboard.writeText(summary);
      out.textContent = 'Request copied. Nothing has been sent.';
    } catch {
      const copy = document.createElement('textarea');
      copy.readOnly = true;
      copy.rows = 8;
      copy.value = summary;
      copy.setAttribute('aria-label','Booking request to copy');
      out.replaceChildren('Select and copy your request below.',copy);
      copy.select();
    }
  };
})();
