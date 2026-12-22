const $=s=>document.querySelector(s), dialog=$('dialog'), panel=$('#panel')
const products=[
 {id:'cap',name:'Create Infinitely Cap',category:'Headwear',images:[0,1,2,3,4],alts:['Black cap with a subtle reflection on polished black glass','Three-quarter view','Front embroidery','Infinity embroidery and buckle','Inside label'],details:'Soft, unstructured six-panel twill with a curved brim. White Create embroidery on the front and an infinity symbol above the adjustable strap. Brass-tone buckle.'},
 {id:'tee',name:'Black Heavyweight Tee',category:'T-shirts',images:[9,1,2,3,4,8],alts:['Collar, neck tag and chest logo','Front','Back','Collar label','Logo detail','Flat lay'],details:'Black heavyweight T-shirt with a ribbed crew neck, a white Complete logo centered on the chest and a plain back.'}
]
const arrow='<svg viewBox="0 0 24 24"><path d="M2 12h19m-8-8 8 8-8 8"/></svg>'
function modal(html,zoom=false){
 dialog.classList.toggle('zoom',zoom)
 panel.innerHTML=html
 if(!dialog.open)dialog.showModal()
}
const pad=n=>String(n).padStart(2,'0')
const close=()=>dialog.close()
$('.close').onclick=close
dialog.onclick=e=>{if(e.target===dialog)close()}
const plusBag='<svg viewBox="0 0 24 24"><path d="M4 7h16l1 15H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3M9 15h6m-3-3v6"/></svg>'
const expand='<svg viewBox="0 0 24 24"><path d="M3 10V3h7m4 0h7v7m0 4v7h-7m-4 0H3v-7"/></svg>'
const shrink='<svg viewBox="0 0 24 24"><path d="M10 3v7H3m18 0h-7V3m0 18v-7h7M3 14h7v7"/></svg>'
const catalog=$('.catalog')
const resetGallery=new Map()
$('.all-title sup').textContent=pad(products.length)
products.forEach(({id,name,category,images,alts,details},index)=>{
 const section=document.createElement('section')
 section.id=id
 section.setAttribute('aria-label',name)
 const files=images.map(n=>id==='cap'&&n===0?'realm':id==='tee'&&n===9?'neck':id+n)
 const cap=id==='cap'
 const next=products[(index+1)%products.length]
 const cover=cap?'realm':'tee1'
 const tile=document.createElement('article')
 tile.className='tile '+id+'-tile'
 tile.innerHTML=`
 <a class="open-item" href="#${id}" aria-label="View ${name}">
   <div class="tile-picture">
    <img class="cover" src="shop-assets/${cover}-720.webp" srcset="shop-assets/${cover}-720.webp 720w, shop-assets/${cover}-1280.webp 1280w" sizes="${cap?'90vw':'43vw'}" alt="${name}" fetchpriority="high">
   </div>
   <div class="tile-meta">
     <span class="eyebrow">${category}</span>
     <h2>${name}</h2>
     <span class="tile-price">${cap?'$36':'$63'} <small>USD</small></span>
   </div>
 </a>
 ${cap?'<button class="pill quick" aria-label="Buy Create Infinitely Cap now">Buy Now</button>':'<a class="sold" href="#tee" aria-label="View Black Heavyweight Tee, sold out">Sold out</a>'}`
 catalog.append(tile)
 section.hidden=true
 section.innerHTML=`
 <div class="stage">
  <div class="frame" role="group" aria-label="${name} photos">
  <img class="photo" draggable="false" ${cap?'fetchpriority="high"':'loading="lazy"'} alt="">
  <button class="lens"></button>
  <span class="sr" aria-live="polite"></span>
  </div>
  <div class="caption">
   <div class="heading">
    <div class="eyebrow"><span>${pad(index+1)} <b>/</b> ${pad(products.length)}</span> <i></i> ${category}</div>
    <h1>${name}</h1>
   </div>
   <div class="strip">
    <button class="prev" aria-label="Previous image">${arrow}</button>
    <div class="thumbs">${files.map((file,i)=>`<button aria-label="${alts[i]}"><img src="shop-assets/${file}-140.webp" alt="" loading="lazy"></button>`).join('')}</div>
    <button class="next" aria-label="Next image">${arrow}</button>
   </div>
  </div>
 </div>
 <div class="bar">
  <div class="spec"><span class="color">Black</span>${cap?'<span>One size</span>':''}<button class="details">Details <span>+</span></button></div>
  ${cap?`<div class="price">$36 <small>USD</small></div>
  <div class="actions"><button class="pill" id="buy">Buy Now</button><button class="add" aria-label="Add to bag" title="Add to bag">${plusBag}</button></div>`:'<div class="price">$63 <small>USD</small></div><span class="soon">Sold out</span>'}
  <button class="jump" aria-label="Go to ${next.name}" title="${next.name}">${arrow}</button>
 </div>`
 $('main').append(section)
 const q=s=>section.querySelector(s), frame=q('.frame'),photo=q('.photo'),lens=q('.lens'),thumbs=[...q('.thumbs').children]
 let current=0,detail=false,down=null
 function display(){
  const id=files[current]
  if(photo.dataset.id!==id){
   photo.dataset.id=id
   photo.srcset='shop-assets/'+id+'-720.webp 720w, shop-assets/'+id+'-1280.webp 1280w'+(id==='realm'?', shop-assets/realm-1536.webp 1536w':'')
   photo.sizes='(max-width: 600px) 195vw, 100vw'
   photo.src='shop-assets/'+id+'-1280.webp'
   photo.alt=name+' — '+alts[current]
  }
  frame.classList.toggle('detail',detail)
  lens.innerHTML=detail?expand+'Full view':shrink+'Close-up'
  lens.setAttribute('aria-label',detail?'Show full view':'Show close-up')
  q('.sr').textContent=alts[current]+', '+(current+1)+' of '+files.length+(detail?', close-up':'')
  thumbs.forEach((el,i)=>el.setAttribute('aria-current',i===current))
 }
 function show(i){current=(i+files.length)%files.length;detail=false;display()}
 function toggle(){detail=!detail;display()}
 thumbs.forEach((el,i)=>el.onclick=()=>show(i))
 lens.onclick=toggle
 q('.prev').onclick=()=>show(current-1)
 q('.next').onclick=()=>show(current+1)
 q('.details').onclick=()=>modal(`<div class="eyebrow">${category}</div><h2>${name}</h2><p>${details}</p><button class="pill">Back to product</button>`)
 q('.jump').onclick=()=>{location.hash=next.id}
 resetGallery.set(id,()=>show(0))
 section.onkeydown=e=>{
  if(dialog.open)return
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(current+(e.key==='ArrowRight'?1:-1))}
 }
 frame.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||e.target.closest('button'))return
  down={x:e.clientX,y:e.clientY,id:e.pointerId}
  frame.setPointerCapture(e.pointerId)
 }
 frame.onpointercancel=()=>down=null
 frame.onpointerup=e=>{
  if(!down||down.id!==e.pointerId)return
  const dx=e.clientX-down.x,dy=e.clientY-down.y
  down=null
  if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.3)show(current+(dx<0?1:-1))
  else if(Math.hypot(dx,dy)<7)toggle()
 }
})
let active=''
function route(){
 const product=products.find(item=>'#'+item.id===location.hash)
 const previous=active
 active=product?.id||''
 if(dialog.open)close()
 document.title=product?product.name+' — Complete Studio':'Shop — Complete Studio'
 catalog.hidden=!!active
 $('.all-title').hidden=!!active
 $('#back').hidden=!active
 document.body.classList.toggle('browsing',!active)
 products.forEach(({id})=>{document.getElementById(id).hidden=id!==active})
 if(active){
  resetGallery.get(active)()
  $('#back').focus({preventScroll:true})
 }else if(previous){
  $('.'+previous+'-tile a').focus({preventScroll:true})
 }
 window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
window.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&active&&!dialog.open)location.hash='shop'
})
route()
panel.addEventListener('click',e=>{if(e.target.textContent==='Back to product')close()})
let price=36, available=true
const money=n=>'$'+n.toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2})
let qty=0
try{qty=Math.max(0,Math.min(99,parseInt(localStorage.completeCapQty)||0))}catch{}
function count(){$('#count').textContent='('+qty+')'}
count()
function bag(change=0){
 qty=Math.max(0,Math.min(99,qty+change))
 try{localStorage.completeCapQty=qty}catch{}
 count()
 modal('<h2>Shopping bag</h2>'+(qty?`<div class="row"><img src="shop-assets/cap1-140.webp" alt="">Create Infinitely Cap <span>${money(price*qty)}</span></div><div class="row"><button aria-label="Decrease quantity">−</button>${qty}<button aria-label="Increase quantity">+</button><button>Remove</button></div><button class="pill">Checkout</button>`:'<p>Your bag is empty.</p><button class="pill">Continue shopping</button>'))
 const buttons=panel.querySelectorAll('button')
 if(!qty){buttons[0].onclick=()=>dialog.close();return}
 buttons[0].onclick=()=>bag(-1)
 buttons[1].onclick=()=>bag(1)
 buttons[2].onclick=()=>bag(-qty)
 buttons[3].disabled=!available
 buttons[3].onclick=()=>checkout(qty,buttons[3])
}
$('#bag').onclick=()=>bag()
$('.add').onclick=()=>bag(1)
function client(){
      return ShopifyBuy.buildClient({
        domain: 'checkout.completestudio.com',
        storefrontAccessToken: '262ad1cd88ad529927bb42ee97c0ec39',
      });
}
let sdkReady
async function loadSDK(){
 if(!window.ShopifyBuy) sdkReady ??= new Promise((resolve,reject)=>{
 const script=document.createElement('script')
 script.src='https://sdks.shopifycdn.com/buy-button/latest/buy-button-storefront.min.js'
 script.onload=resolve;script.onerror=reject;document.head.append(script)
 setTimeout(reject,8000)
 })
 try{await sdkReady}catch(err){sdkReady=null;throw err}
}
async function refresh(){
 try{
 await loadSDK()
 const collection=await client().collection.fetchWithProducts('gid://shopify/Collection/297266249801')
 const variant=collection.products.flatMap(p=>p.variants).find(v=>v.id==='gid://shopify/ProductVariant/42140413722697')
 available=!!variant && variant.available!==false
 if(variant && variant.price.currencyCode==='USD' && Number.isFinite(Number(variant.price.amount))){
 price=Number(variant.price.amount)
 $('#cap .price').innerHTML=$('.cap-tile .tile-price').innerHTML=money(price)+' <small>USD</small>'
 }
 if(!available){
 $('#buy').disabled=$('.quick').disabled=$('.add').disabled=true
 $('#buy').textContent=$('.quick').textContent='Unavailable'
 }
 if(panel.querySelector('h2')?.textContent==='Shopping bag')bag()
 }catch{console.warn('Shopify will verify stock at checkout.')}
}
if(location.protocol!=='file:')window.addEventListener('load',refresh)
let pending=false
async function checkout(quantity,btn){
 if(pending)return
 pending=true
 const original=btn.textContent
 btn.textContent='Opening checkout…'
 try{
 await loadSDK()
 if(!available)return
 const result=await client().checkout.create({lineItems:[{variantId:'gid://shopify/ProductVariant/42140413722697',quantity}]})
 const url=new URL(result.webUrl)
 if(!['https://checkout.completestudio.com','https://d3h61q-sk.myshopify.com'].includes(url.origin)||url.username||url.password||result.lineItems?.[0]?.quantity!==quantity)throw Error()
 url.hostname='checkout.completestudio.com'
 url.searchParams.set('channel','buy_button')
 location.assign(url.href)
 }catch{
 modal('<h2>Checkout unavailable</h2><p>Your bag is still here. Please try again.</p><button class="pill">Try again</button>')
 panel.querySelector('button').onclick=()=>{dialog.close();checkout(quantity,btn)}
 }finally{btn.textContent=original;pending=false}
}
$('#buy').onclick=()=>checkout(1,$('#buy'))
$('.quick').onclick=()=>checkout(1,$('.quick'))
if(location.pathname==='/shop'&&new URLSearchParams(location.search).get('buy')==='cap'){
 const shortcut=new URL(location.href);shortcut.searchParams.delete('buy');history.replaceState(history.state,'',shortcut.href)
 $('#buy').click()
}
