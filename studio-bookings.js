(() => {
  'use strict';
  // Keep the private key out of URLs, form data, logs and persistent storage.
  let key = new URLSearchParams(location.hash.slice(1)).get('key') || '';
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (window.top !== window.self) return;

  const $ = id => document.getElementById(id);
  const views = () => document.querySelectorAll('[data-view]');
  const hour = h => h === 24 ? 'Midnight' : (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
  const date = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US',
    {weekday:'short', month:'short', day:'numeric', year:'numeric'});
  const period = item => Number(item.hours) === 24 ? 'All day' : hour(+item.start) + ' – ' + hour(+item.start + +item.hours);
  const groups = {pending:[], upcoming:[], history:[]};
  const empty = {pending:'No pending requests.', upcoming:'No upcoming bookings or blocks.', history:'No past or cancelled bookings.'};
  let view = 'pending', busy = false, current = false, mail = false, decision = null;
  let enabled = false, mailAvailable = false;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function note(id, text = '') {
    $(id).textContent = text;
    $(id).hidden = !text;
  }
  function signOut(reason) {
    key = '';
    decision = null;
    current = false;
    view = 'pending';
    for (const list of Object.values(groups)) list.length = 0;
    $('confirm').close();
    $('change').reset();
    $('settings').reset();
    $('preferences').open = false;
    $('key').value = '';
    $('entries').replaceChildren();
    views().forEach(b => { b.firstElementChild.textContent = ''; });
    for (const id of ['explain','notice','delivery','error','message']) note(id);
    $('access').hidden = false;
    $('desk').hidden = $('logout').hidden = true;
    note('login-error', reason);
  }
  function lock(value) {
    busy = value;
    document.querySelectorAll('button,input,select').forEach(el => {
      el.disabled = busy;
    });
    $('block').disabled = busy || !current;
    $('save').disabled = busy || !current;
    $('mail').disabled = busy || !mailAvailable;
    rateFields();
    $('entries').querySelectorAll('button').forEach(b => { b.disabled = busy || !current; });
    $('desk').setAttribute('aria-busy', String(busy));
    $('login').querySelector('button').textContent = busy ? 'Opening…' : 'Open booking desk';
    $('refresh').textContent = busy ? 'Updating…' : 'Refresh';
  }
  async function request(data) {
    const session = key;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const result = await fetch('booking-api.php', {
        method:'POST', credentials:'omit', cache:'no-store', mode:'same-origin', redirect:'error',
        referrer:location.origin + '/', referrerPolicy:'same-origin',
        headers:{'X-Studio-Key':session, 'Content-Type':'application/json'},
        body:JSON.stringify(data), signal:controller.signal
      });
      const response = await result.json();
      if (!session || session !== key) throw new Error('Signed out.');
      if (!result.ok || response.ok !== true) {
        if ([401,403].includes(result.status)) signOut('Check your private access key and try again.');
        throw new Error(response.error || 'Could not update bookings.');
      }
      return response;
    } finally {
      clearTimeout(timer);
    }
  }
  function contact(item) {
    const link = element('a',item.email);
    const at = item.email.lastIndexOf('@');
    if (at > 0 && /^[a-z0-9.-]+$/i.test(item.email.slice(at+1))) {
      link.href = 'mailto:' + encodeURIComponent(item.email.slice(0,at)) + item.email.slice(at)
        + '?subject=' + encodeURIComponent('Complete Studio · ' + item.id + ' · ' + date(item.date));
    }
    return link;
  }
  function action(item, status, title) {
    const btn = element('button', title, status === 'approved' ? 'primary' : '');
    btn.setAttribute('aria-haspopup','dialog');
    btn.onclick = () => {
      decision = {item,status};
      const block = item.kind === 'block';
      const label = block ? 'Private block' : item.name + ' · ' + item.project;
      const info = label + ' · ' + date(item.date) + ' · ' + period(item) + ' PT';
      let detail = '';
      if (block) detail = 'This returns the time to the studio calendar.';
      else {
        if (status === 'approved') detail = 'This reserves the full property. Confirm pricing with your guest first. No payment is collected here. ';
        if (status === 'cancelled') detail = 'This releases the time. Handle any refunds separately. ';
        detail += mail ? 'The studio will try to email the guest.' : 'Email is off. Contact the guest directly.';
      }
      note('explain', info);
      note('notice', detail);
      openDialog(title + '?', title);
    };
    return btn;
  }
  function card(item) {
    const article = element('article');
    const when = element('div', '', 'when');
    when.append(element('span',item.status,'badge ' + item.status),
      element('h3',date(item.date)), element('p',period(item)));
    const details = element('div', '', 'details');
    const commands = element('div', '', 'actions');
    if (item.kind === 'block') {
      details.append(element('h2','Private block'));
      if (view === 'upcoming') commands.append(action(item,'cancelled','Unblock'));
    } else {
      const people = item.people + (Number(item.people) === 1 ? ' person' : ' people');
      const pricing = item.price == null ? 'Custom quote' : '$' + item.price;
      details.append(element('p',item.project + ' · ' + people + ' · ' + pricing,'caption'),
        element('h2',item.name),contact(item));
      if (!item.notified) details.append(element('p','Guest email not sent. Follow up directly.','warning'));
      if (item.status === 'pending') {
        commands.append(action(item,'approved','Approve'),action(item,'declined','Decline'));
      } else if (view === 'upcoming') commands.append(action(item,'cancelled','Cancel booking'));
    }
    if (item.notes) details.append(element('p',item.notes,'notes'));
    details.append(element('p',item.id,'reference'));
    article.append(when,details,commands);
    return article;
  }
  function render() {
    views().forEach(btn => {
      const tab = btn.dataset.view;
      btn.setAttribute('aria-pressed', String(tab === view));
      btn.firstElementChild.textContent = groups[tab].length;
    });
    const rows = groups[view].map(card);
    $('entries').replaceChildren(...(rows.length ? rows : [element('p',empty[view],'empty')]));
    $('entries').querySelectorAll('button').forEach(b => { b.disabled = busy || !current; });
  }
  function rateFields() {
    $('rates').hidden = !$('fixed').checked;
    $('rates').querySelectorAll('input').forEach(input => {
      input.required = $('fixed').checked;
      input.disabled = busy || !input.required;
    });
  }
  function settings(data) {
    enabled = data.enabled === true;
    mailAvailable = data.mailAvailable === true;
    mail = mailAvailable && data.mailEnabled && !!data.recipient;
    $('recipient').value = data.recipient || '';
    $('recipient').required = $('mail').checked = !!mail;
    $('fixed').checked = !!data.rates;
    $('rates').querySelectorAll('input').forEach(input => {
      input.value = data.rates?.[input.dataset.hours] ?? '';
    });
    rateFields();
    note('mail-hint', mailAvailable
      ? 'The studio receives new request alerts. Guests receive a receipt and updates on their request.'
      : 'Email is unavailable on this host. Follow up with guests directly.');
    note('delivery', (enabled ? '' : 'Public bookings are paused. ') + (mail
      ? 'Booking alerts go to ' + data.recipient + '.'
      : 'Email is off. Check this desk regularly and follow up with guests directly.'));
  }
  async function save(e) {
    e.preventDefault();
    if (!current || busy) return;
    const recipient = $('recipient').value.trim();
    const mailEnabled = mailAvailable && $('mail').checked;
    const rates = $('fixed').checked ? {} : null;
    if (rates) {
      $('rates').querySelectorAll('input').forEach(input => {
        rates[input.dataset.hours] = input.valueAsNumber;
      });
    }
    lock(true);
    note('error');
    note('message');
    try {
      const saved = await request({action:'configure', enabled, recipient, mailEnabled, rates});
      note('message', mailEnabled && !saved.mailEnabled
        ? 'Settings saved, but email is unavailable. Follow up with guests directly.'
        : 'Booking settings saved.');
    } catch (error) {
      if (key) note('error',error instanceof TypeError || error.name === 'AbortError'
        ? 'Could not verify the change. Review the current settings before trying again.' : error.message);
    } finally {
      $('preferences').open = false;
      if (key) await refresh();
      lock(false);
    }
  }
  async function refresh() {
    current = false;
    try {
      const data = await request({action:'inbox'});
      settings(data);
      for (const list of Object.values(groups)) list.length = 0;
      const byTime = (a,b) => a.date.localeCompare(b.date) || a.start - b.start;
      for (const item of data.entries.sort(byTime)) {
        if (item.status === 'pending') groups.pending.push(item);
        else if (item.date >= data.today && ['approved','blocked'].includes(item.status)) groups.upcoming.push(item);
        else groups.history.push(item);
      }
      groups.history.reverse();
      $('date').min = data.today;
      $('date').max = String(Number(data.today.slice(0,4)) + 1) + data.today.slice(4);
      $('logout').hidden = $('desk').hidden = false;
      $('access').hidden = true;
      current = true;
      render();
    } catch (error) {
      if (!$('desk').hidden) note('error', 'Could not refresh. Refresh the list before making another change.');
      else if (key) signOut(error instanceof TypeError || error.name === 'AbortError' ? 'Could not connect to the booking desk.' : error.message);
    }
  }
  async function update() {
    if (busy || !key) return;
    lock(true);
    note('login-error');
    note('error');
    note('message');
    await refresh();
    lock(false);
  }
  function openDialog(title, label) {
    const blocking = !decision;
    $('schedule').hidden = !blocking;
    $('date').required = blocking;
    $('prompt').textContent = title;
    $('apply').textContent = label;
    $('confirm').showModal();
  }
  function showHours() {
    $('hours').hidden = $('all-day').checked;
    const end = Number($('end').value) || 18;
    const first = Number($('start').value)+1;
    $('end').replaceChildren();
    for (let h=first; h<=24; h++) $('end').add(new Option(hour(h),String(h)));
    $('end').value = Math.max(first,end);
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !current) return;
    const all = $('all-day').checked, start = all ? 0 : Number($('start').value);
    const payload = decision ? {action:'decision',id:decision.item.id,status:decision.status}
      : {action:'block',date:$('date').value,start,
      hours:all ? 24 : Number($('end').value) - start,notes:$('note').value.trim()};
    const blocking = payload.action === 'block';
    const releasing = decision?.item.kind === 'block';
    $('confirm').close();
    lock(true);
    note('error');
    note('message');
    try {
      const result = await request(payload);
      if (blocking) {
        view = 'upcoming';
        note('message','Blocked ' + date(payload.date) + ' · ' + period(payload) + '.');
      } else if (releasing) note('message','Time unblocked.');
      else {
        const saved = payload.id + ' ' + payload.status + '. ';
        note('message',saved + (result.notified ? 'Guest email queued.' : 'Guest email not sent. Follow up directly.'));
      }
    } catch (error) {
      if (key) note('error',error instanceof TypeError || error.name === 'AbortError'
        ? 'The update could not be verified. Check the list before trying again.' : error.message);
    } finally {
      if (key) await refresh();
      lock(false);
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    $('login').onsubmit = e => {
      e.preventDefault();
      if (busy) return;
      const entered = $('key').value.trim();
      $('key').value = '';
      if (!/^[a-f0-9]{64}$/.test(entered)) return note('login-error','Enter your full private access key.');
      key = entered;
      update();
    };
    $('logout').onclick = () => signOut();
    $('refresh').onclick = update;
    $('mail').onchange = () => { $('recipient').required = $('mail').checked; };
    $('fixed').onchange = rateFields;
    $('settings').onsubmit = save;
    views().forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
    for (let h=0; h<24; h++) $('start').add(new Option(hour(h),String(h)));
    $('start').onchange = $('all-day').onchange = showHours;
    $('block').onclick = () => {
      decision = null;
      $('change').reset();
      $('start').value = 8;
      $('date').value = $('date').min;
      $('end').replaceChildren();
      showHours();
      note('explain');
      note('notice');
      openDialog('Block time','Block time');
    };
    $('back').onclick = () => $('confirm').close();
    $('change').onsubmit = submit;
    window.addEventListener('pagehide', () => signOut());
    lock(false);
    if (/^[a-f0-9]{64}$/.test(key)) update();
    else key = '';
  });
})();
