// Non-destructive presentation masks. Coordinates follow each photo at 720px wide.
// The source photos are unchanged. The same frames apply to the index and bag.
{
 const frames={
  tee1:[873,'M18 349 Q72 280 138 213 Q174 183 295 135 Q363 166 428 135 Q548 186 582 216 Q629 267 697 347 Q640 395 586 453 L561 436 L566 805 L146 805 L148 436 L125 449 Z'],
  tee2:[900,'M19 359 Q68 296 138 220 Q179 190 297 139 Q363 166 424 139 Q540 192 585 225 Q642 289 700 357 L589 467 L564 453 L567 830 L146 830 L147 452 L125 463 Z'],
  tee8:[900,'M106 199 L277 124 Q300 116 410 128 L434 127 Q475 173 547 181 Q635 268 648 296 Q672 377 698 439 L561 509 L541 484 L452 815 Q394 805 31 675 L153 375 Q166 336 185 315 L145 316 Z'],
  tee3:[360,'M0 43 L57 9 Q360 118 660 10 L720 44 L720 360 H0 Z'],
  cap1:[720,'M54 319 C69 248 101 200 143 162 C185 126 228 124 285 111 C283 84 346 80 344 107 C421 120 487 148 524 208 C567 272 573 344 568 419 Q607 475 661 567 Q674 586 638 588 C484 568 364 652 269 630 Q198 610 129 455 Q55 448 51 422 Z'],
  cap2:[720,'M94 382 Q83 273 118 207 Q143 154 196 103 Q236 68 339 60 C331 39 391 39 382 60 Q486 70 540 126 Q620 213 623 359 Q630 400 597 406 Q621 613 570 641 Q553 662 448 644 Q362 633 240 652 Q159 668 135 628 Q98 550 116 398 Z'],
  cap3:[720,'M64 519 Q41 436 56 348 C120 180 155 135 330 108 C327 80 393 81 393 106 C561 125 586 164 654 349 Q676 433 654 517 Q585 636 189 608 Q106 591 64 519 Z'],
  cap4:[720,'M10 353 L35 283 L51 274 Q135 125 284 127 C461 140 519 241 560 379 L701 474 C731 500 635 631 499 576 Q449 553 383 496 Q171 478 110 431 Q43 401 10 353 Z M40 344 Q51 312 113 297 Q159 333 126 404 Q83 398 40 344 Z']
 }
 const defs=document.createElementNS('http://www.w3.org/2000/svg','svg')
 defs.style.cssText='position:absolute;width:0;height:0;pointer-events:none'
 defs.setAttribute('aria-hidden','true')
 defs.innerHTML='<defs>'+Object.entries(frames).map(([id,[h,path]])=>
  `<clipPath id="edge-${id}" clipPathUnits="objectBoundingBox"><path clip-rule="evenodd" transform="scale(${1/720} ${1/h})" d="${path}"/></clipPath>`).join('')+'</defs>'
 document.body.prepend(defs)
 const style=document.createElement('style')
 style.textContent=Object.keys(frames).map(id=>`img[src*="/${id}-"]{clip-path:url(#edge-${id});}`).join('\n')
 document.head.append(style)
}
