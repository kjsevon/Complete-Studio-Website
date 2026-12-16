(() => {
  const $ = s => document.querySelector(s);
  const gallery = $('#gallery'), photo = $('#photo'), lightbox = $('#lightbox'), tour = $('#tour');
  const photos = [
    ['tour/yard.webp', photo.alt],
    ['optimized/IMG_6816-960.jpg', 'Wide view of the studio with a paper backdrop and softbox'],
    ['optimized/012A1100-960.jpg', 'Lighting equipment and a white seamless backdrop'],
    ['optimized/IMG_6822-960.jpg', 'Blue seats and wood coffee tables in the studio lounge'],
    ['optimized/IMG_6828-960.jpg', 'Brick walls, murals and the open yard under the canopy'],
    ['optimized/IMG_8448-960.jpg', 'Afternoon sun on the plants by the yard murals'],
    ['optimized/IMG_8781-960.jpg', 'Portrait mural lit in violet and blue'],
    ['optimized/IMG_9101-960.jpg', 'Motorcycle in the spotlight during an event']
  ];
  let index = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function changePhoto(step) {
    index = (index + step + photos.length) % photos.length;
    const [src, alt] = photos[index];
    for (const img of [photo, lightbox.querySelector('img')]) {
      img.src = src;
      img.alt = alt;
      if (!reduced.matches && img.animate) img.animate([{opacity:.5},{opacity:1}], {duration:300});
    }
    $('#number').textContent = String(index + 1).padStart(2,'0');
    $('.counter').style.setProperty('--progress', (index + 1) / photos.length);
  }
  $('.enlarge').onclick = () => { changePhoto(0); lightbox.showModal(); };
  for (const area of [gallery, lightbox]) {
    area.querySelector('.prev').onclick = () => changePhoto(-1);
    area.querySelector('.next').onclick = () => changePhoto(1);
    area.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        changePhoto(e.key === 'ArrowRight' ? 1 : -1);
      }
    });
    let start;
    area.addEventListener('pointerdown', e => {
      if (!e.target.closest('button,a') && e.isPrimary) start = e;
    });
    area.addEventListener('pointercancel', () => start = null);
    area.addEventListener('pointerup', e => {
      if (start && e.pointerId === start.pointerId) {
        const dx = e.clientX - start.clientX;
        if (Math.abs(dx) > Math.max(48, Math.abs(e.clientY - start.clientY)*1.5)) changePhoto(dx>0 ? -1 : 1);
        start = null;
      }
    });
  }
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
