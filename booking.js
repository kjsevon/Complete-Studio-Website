(() => {
  'use strict';
  const root = document.getElementById('complete-reservations');
  const el = id => root.querySelector('#cs-' + id);
  const all = selector => [...root.querySelectorAll(selector)];
  const text = (id, value) => { el(id).textContent = value; };
  const cta = el('continue');
  const pad = n => String(n).padStart(2,'0');
  const dateAt = (month, day=1) => new Date(Math.floor(month/12), month%12, day, 12);
  const monthOf = date => date.getFullYear()*12+date.getMonth();
  const dateKey = date => [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-');
  const parse = iso => new Date(iso+'T12:00:00');
  const fmt = (date,options) => date.toLocaleDateString('en-US',options);
  const displayDate = iso => fmt(parse(iso),{weekday:'short',month:'short',day:'numeric',year:'numeric'});
  const hour = n => (n%12||12)+(n<12?' AM':' PM');
  const range = (start,hours) => hour(start)+' – '+hour(start+hours)+' PT';
  const rate = value => value == null ? 'Custom quote' : '$'+value.toLocaleString('en-US');
  const shoot = {hours:4,start:10,notes:''}, event = {hours:6,start:16,notes:''};
  let schedule, month, selected='', kind='shoot', step='choose', sending=false, chooseDay=false;
  let token='', sentPayload='', statusToken='', refreshing=false;
  const isEvent = () => kind==='event';
  const choice = () => isEvent()?event:shoot;
  const quote = () => isEvent()?null:schedule.rates?.[shoot.hours]??null;
  const statusFromURL = () => location.hash.match(/^#booking\/([a-f0-9]{48})$/)?.[1];
  const busy = new Map();

  async function api(action, payload={}) {
    const ctrl = new AbortController();
    const timer = setTimeout(()=>ctrl.abort(),20000);
    try {
      const r = await fetch('booking-api.php',{
        method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'same-origin',
        headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,...payload}), signal:ctrl.signal
      });
      const result = await r.json();
      if (!r.ok || result.ok!==true) {
        const error = new Error(result.error || 'Unable to reach the booking desk.');
        error.status = r.status;
        throw error;
      }
      return result;
    } finally { clearTimeout(timer); }
  }
  function warn(message='') {
    text('error',message);
    el('error').hidden=!message;
    if(message) el('error').focus();
  }
  function scrollToStep() {
    root.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  const starts = () => isEvent()?Array.from(el('event-time').options,o=>Number(o.value)):schedule.shootTimes;
  function free(day, start, hours) {
    return day>=schedule.first && day<=schedule.last && start>=schedule.opens && start+hours<=schedule.closes &&
      !(busy.get(day)||[]).some(b=>start < b.start+b.hours && start+hours > b.start);
  }
  const possible = day => starts().filter(t=>free(day,t,choice().hours));
  function selectTime() {
    const item=choice();
    const open=possible(selected);
    if(!open.includes(item.start))item.start=open[0]??null;
  }
  function calendar() {
    const start=dateAt(month);
    const end=dateAt(month+1,0).getDate();
    const dates=Array.from({length:end},(_,i)=>dateKey(dateAt(month,i+1)));
    const open=dates.filter(day=>possible(day).length);
    // Changing duration must not silently move a booking to a different day.
    chooseDay=!!open.length && dates.includes(selected) && !open.includes(selected);
    if(!open.includes(selected))selected=chooseDay?'':open[0]||'';
    selectTime();
    text('month',fmt(start,{month:'long',year:'numeric'}));
    el('prev').disabled=month<=monthOf(parse(schedule.first));
    el('next-month').disabled=month>=monthOf(parse(schedule.last));
    const grid=el('days');
    grid.replaceChildren();
    dates.forEach((day,i)=>{
      const b=document.createElement('button');
      b.type='button'; b.textContent=i+1; b.dataset.day=day;
      b.disabled=!open.includes(day);
      b.setAttribute('aria-label',displayDate(day)+(b.disabled?', unavailable':''));
      if(!i)b.style.gridColumnStart=start.getDay()+1;
      b.onclick=()=>{
        selected=day;chooseDay=false;
        selectTime(); refreshOptions();
      };
      grid.append(b);
    });
    refreshOptions();
  }
  function refreshOptions() {
    all('[data-day]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.day===selected)));
    all('[data-hours]').forEach(b=>{
      b.setAttribute('aria-pressed',String(Number(b.dataset.hours)===shoot.hours));
      const price=schedule.rates?.[b.dataset.hours];
      b.querySelector('span').textContent=price==null?'':rate(price);
      b.querySelector('span').hidden=price==null;
    });
    const open=possible(selected);
    all('[data-slot]').forEach(b=>{
      b.disabled=!open.includes(Number(b.dataset.slot));
      b.setAttribute('aria-pressed',String(Number(b.dataset.slot)===shoot.start));
    });
    all('#cs-event-time option').forEach(o=>o.disabled=!open.includes(Number(o.value)));
    el('event-time').value=event.start??'';
    el('run').value=event.hours;
    text('total-label',quote()===null?'Pricing':'Shoot price');
    text('price',rate(quote()));
    text('date',selected?displayDate(selected):chooseDay?'Select another day':'No open times');
    text('time',selected?range(choice().start,choice().hours):chooseDay?'No matching times':'Try another month or duration');
    cta.disabled=sending||!selected;
  }
  function installSchedule(data) {
    schedule=data;
    busy.clear();
    for(const row of data.busy) {
      if(!busy.has(row.date))busy.set(row.date,[]);
      busy.get(row.date).push({start:+row.start,hours:+row.hours});
    }
    const first=monthOf(parse(data.first)), last=monthOf(parse(data.last));
    if(!month || month<first || month>last)month=first;
    el('times').replaceChildren();
    for(const t of data.shootTimes){
      const b=document.createElement('button');
      b.type='button';b.textContent=hour(t);b.dataset.slot=t;
      b.onclick=()=>{shoot.start=t;refreshOptions()};
      el('times').append(b);
    }
    el('event-time').replaceChildren();
    for(let t=data.opens;t<=data.closes-2;t++)el('event-time').add(new Option(hour(t),String(t)));
    calendar();
  }
  function review() {
    const table=el('summary');
    table.replaceChildren();
    const details=payload();
    const rows=[
      ['Complete Studio','Photo studio, basketball court and covered yard'],
      ['Date and time',displayDate(selected)+' · '+range(details.start,details.hours)],
      [isEvent()?'Experience':'Shoot',details.project+' · '+details.people+(details.people===1?' person':' people')],
      ['Contact',details.name+' · '+details.email]
    ];
    if(details.notes)rows.push(['Notes',details.notes]);
    for(const [key,value] of rows) {
      const row=document.createElement('div'), title=document.createElement('dt'), body=document.createElement('dd');
      title.textContent=key;body.textContent=value;row.append(title,body);table.append(row);
    }
    text('review-title',isEvent()?'Review your inquiry':'Review your shoot');
    text('terms',quote()===null?'The studio will review your plans and quote the full space. No payment is due now.':
      'The price includes '+details.hours+' hours for your shoot, setup and cleanup. No payment is due now.');
  }
  function show(next,scroll=false) {
    step=next;
    root.dataset.step=step;
    warn();
    el('flow').hidden=false;
    const complete=step==='complete';
    ['choose','details','review','complete'].forEach(id=>el(id).hidden=step!==id);
    el('load').hidden=el('retry').hidden=true;
    el('bottom').hidden=complete;
    root.querySelector('.cs-switch').hidden=complete;
    root.querySelector('.cs-disclosure').hidden=complete;
    el('event').hidden=!isEvent();el('shoot').hidden=isEvent();
    el('crew-label').hidden=el('project-label').hidden=isEvent();
    text('form-title',isEvent()?'Tell us about your experience':'Tell us about your shoot');
    el('notes-label').querySelector('span').textContent=isEvent()?'Setup and event plans (optional)':'Project notes (optional)';
    el('notes').placeholder=isEvent()?'Tell us about music, catering or layout needs.':'What are you creating?';
    all('[data-path]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.path===kind)));
    all('[data-scene]').forEach(img=>img.hidden=img.dataset.scene!==(isEvent()?'Yard':'Mural'));
    cta.querySelector('span').textContent=step==='choose'?(isEvent()?'Get a quote':'Continue'):
      step==='details'?'Review request':isEvent()?'Send inquiry':'Request booking';
    if(step==='review')review();
    if(!complete)refreshOptions();
    if(scroll) {
      const heading=step==='details'?el('form-title'):step==='review'?el('review-title'):complete?el('done-title'):el('month');
      heading.tabIndex=-1;heading.focus({preventScroll:true});scrollToStep();
    }
  }
  function valid(fields) {
    warn();
    for(const id of fields) {
      const input=el(id);
      if(!input.value.trim()||!input.checkValidity()){
        warn(({name:'Enter your name.',email:'Enter a valid email address.',guests:'Enter the number of guests, starting at 1.',crew:'Enter the total cast and crew, starting at 1.'})[id]);
        input.focus();return false;
      }
    }
    return true;
  }
  function payload(){
    return {kind,date:selected,start:choice().start,hours:choice().hours,price:quote(),
      project:el(isEvent()?'kind':'project').value,people:Number(el(isEvent()?'guests':'crew').value),
      name:el('name').value.trim(),email:el('email').value.trim(),notes:el('notes').value.trim()};
  }
  function receipt(res,secret,scroll) {
    statusToken=secret;
    kind=res.kind;
    const states={
      pending:[isEvent()?'Inquiry received':'Request received','Your request is awaiting review. The date is not reserved yet.'],
      approved:['Booking confirmed','Complete Studio has confirmed your reservation.'],
      declined:['Request declined','The studio could not confirm this request. You can request another date.'],
      cancelled:['Booking cancelled','This time is no longer reserved.']
    };
    const [title,message]=states[res.status];
    text('done-title',title);
    const price=res.price==null?'':' · '+rate(res.price);
    text('done-copy',res.id+' · '+displayDate(res.date)+' · '+range(res.start,res.hours)+price+'. '+message+' Save this private link to check for updates.');
    el('done-mark').hidden=res.status==='declined'||res.status==='cancelled';
    el('url').hidden=true; text('copy','Copy status link');
    history.replaceState(null,'','#booking/'+secret);
    el('url').value=location.href;
    show('complete',scroll);
  }
  function clearFields(){
    ['name','email','guests','crew','notes'].forEach(id=>el(id).value='');
    shoot.notes=event.notes='';
    sentPayload=token='';
  }
  async function send(){
    if(sending||!selected)return;
    const params=payload();
    // Reuse the same private receipt key for an identical retry after a timeout.
    if(!token||JSON.stringify(params)!==sentPayload){
      token=[...crypto.getRandomValues(new Uint8Array(24))].map(v=>v.toString(16).padStart(2,'0')).join('');
      sentPayload=JSON.stringify(params);
    }
    sending=true;
    warn();
    el('flow').setAttribute('aria-busy','true');
    el('flow').inert=true;
    cta.disabled=true;
    cta.querySelector('span').textContent='Sending…';
    try {
      const result=await api('request',{...params,token});
      receipt(result,token,true);
      clearFields();
    }catch(error){
      if(error.status===409){
        try {
          installSchedule(await api('availability'));
          show('choose',true);
        } catch {show('review')}
      }else show('review');
      warn(error.status?error.message:'We couldn’t verify receipt. Retry with the same details to check your request.');
    }finally{
      el('flow').inert=false;
      el('flow').removeAttribute('aria-busy');
      sending=false;
      cta.disabled=!selected;
      if(step==='complete')el('done-title').focus({preventScroll:true});
      else if(!el('error').hidden)el('error').focus();
    }
  }
  async function init(){
    if(refreshing||sending)return;
    refreshing=true;
    el('flow').hidden=el('retry').hidden=true;
    el('load').hidden=false;
    const secret=statusFromURL();
    text('load',secret?'Checking your request…':'Loading the studio calendar…');
    try {
      if(secret){
        const res=await api('status',{token:secret});
        if(secret===statusFromURL())receipt(res,secret,true);
      }else{
        installSchedule(await api('availability'));
        const anchored=location.hash==='#booking'&&Math.abs(root.getBoundingClientRect().top)<3;
        show('choose');
        if(anchored)root.scrollIntoView({block:'start',behavior:'instant'});
      }
    }catch(error){
      text('load',error.status?error.message:'The calendar couldn’t load. Check your connection and try again.');
      if(secret){
        root.scrollIntoView({block:'start',behavior:'instant'});
        const back=document.createElement('a');back.href='#booking';back.textContent=' Return to booking.';el('load').append(back);
      }
      el('retry').hidden=false;
    }finally{refreshing=false;}
  }
  el('retry').onclick=init;
  el('prev').onclick=()=>{--month;calendar()};
  el('next-month').onclick=()=>{++month;calendar()};
  all('[data-path]').forEach(b=>b.onclick=()=>{
    if(kind!==b.dataset.path){
      choice().notes=el('notes').value;
      kind=b.dataset.path;
      el('notes').value=choice().notes;
    }
    calendar();show('choose');
  });
  all('[data-hours]').forEach(b=>b.onclick=()=>{shoot.hours=Number(b.dataset.hours);calendar()});
  el('run').onchange=()=>{event.hours=Number(el('run').value);calendar()};
  el('event-time').onchange=()=>{event.start=Number(el('event-time').value);refreshOptions()};
  all('[data-return]').forEach(b=>b.onclick=()=>{
    if(step==='complete'){
      statusToken='';
      history.replaceState(null,'','#booking');
      clearFields();init();root.scrollIntoView();
    }else show(b.dataset.return,true);
  });
  cta.onclick=()=>{
    if(sending||!selected)return;
    if(step==='choose'){
      if(!isEvent()||valid(['guests']))show('details',true);
    }else if(step==='details'){
      if(valid(isEvent()?['name','email']:['name','email','crew']))show('review',true);
    }else if(step==='review')send();
  };
  el('copy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(el('url').value);
      text('copy','Status link copied');
    }catch{
      el('url').hidden=false;el('url').select();
    }
  };
  el('refresh').onclick=async()=>{
    el('refresh').disabled=true;
    try{receipt(await api('status',{token:statusToken}),statusToken,false)}
    catch{warn('Couldn’t refresh this request. Try again.')}
    finally{el('refresh').disabled=false}
  };
  window.addEventListener('hashchange',()=>{
    if(statusFromURL()||step==='complete'&&location.hash==='#booking')init();
  });
  init();
})();
