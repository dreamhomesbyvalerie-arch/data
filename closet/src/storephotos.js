/* ───────────── store photos: the retailer's own product image for each piece ─────────────
   Order emails carry a product photo beside each item. Valet keeps the link to that photo
   (never a generated image). The stand-alone app shows it straight from the store. Inside Claude
   the page can't load outside images, so Claude copies them into Valet's own storage on request. */

// Brands sold mostly as clothing, shoes or accessories, keyed by the name in their email domain
const APPAREL_BRANDS = new Set(('stitchfix nordstrom nordstromrack shop gap gapfactory oldnavy bananarepublic bananarepublicfactory athleta jcrew jcrewfactory madewell ' +
  'anthropologie freepeople urbanoutfitters zara hm uniqlo lululemon everlane quince aritzia abercrombie hollisterco ae americaneagle aerie loft anntaylor ' +
  'talbots chicos whitehouseblackmarket whbm soma jjill landsend llbean patagonia thenorthface nike adidas newbalance converse vans allbirds rothys sezane ' +
  'thereformation reformation boden express macys bloomingdales saksfifthavenue saksoff5th neimanmarcus dillards kohls jcpenney poshmark therealreal thredup ' +
  'depop revolve shopbop netaporter farfetch ssense asos shein fashionnova lulus tuckernuck vince theory eileenfisher mango cos stories arket zappos dsw ' +
  'famousfootwear tjmaxx marshalls hautelook ruelala gilt vuori aloyoga outdoorvoices spanx skims goodamerican levi levis frye samedelman stuartweitzman coach ' +
  'katespade michaelkors toryburch cuyana mejuri kendrascott baublebar torrid lanebryant eloquii universalstandard renttherunway nuuly armoire wantable ' +
  'trunkclub evereve stevemadden clarks ugg birkenstock drmartens sorel hoka brooksrunning asics underarmour columbia carhartt bonobos ralphlauren calvinklein ' +
  'guess forever21 maurices cato rue21 pacsun lucky luckybrand jennikayne faherty buckmason toms keds naturalizer vionic sperry timberland marine layer ' +
  'marinelayer johnnywas tommybahama chaco teva ragandbone agolde motherdenim frame framestore staud ganni cotopaxi mackage canadagoose').split(/\s+/));
const MIXED_STORES = new Set('amazon target walmart costco ebay etsy samsclub qvc hsn wayfair belk bjs'.split(' '));
const APPAREL_WORDS = /\b(dress|top|tee|t-shirt|shirt|blouse|sweater|cardigan|jeans?|denim|pants?|trousers?|skirt|shorts|jacket|coat|blazer|boots?|booties|sneakers?|shoes?|sandals?|heels?|loafers?|flats|handbag|purse|tote|crossbody|necklace|earrings?|bracelet|leggings|bra|swim|hoodie|sweatshirt|jumpsuit|romper|scarf|belt)\b|\bsize[:\s]+(xx?[sl]|[sml]|\d{1,2}(\.5)?)\b/i;

function senderBrand(sender) {
  const host = (String(sender || '').toLowerCase().match(/@([a-z0-9.-]+)/) || [])[1] || '';
  const parts = host.split('.').filter(Boolean); if (parts.length < 2) return '';
  const two = parts.slice(-2).join('.'); const base = /^(co|com|org|net)\.[a-z]{2}$/.test(two) ? parts[parts.length - 3] : parts[parts.length - 2];
  return base || '';
}
function storeKind(sender) { const b = senderBrand(sender); return APPAREL_BRANDS.has(b) ? 'clothing' : MIXED_STORES.has(b) ? 'mixed' : 'unknown'; }

/* Is this <img> a product photo (not a logo, badge, icon, banner or tracking pixel)? */
function isProductImg(img) {
  const src = img.getAttribute('src') || ''; if (!/^https:\/\//i.test(src)) return false;
  const w = parseInt(img.getAttribute('width'), 10) || parseInt((img.getAttribute('style') || '').match(/width:\s*(\d+)px/i)?.[1], 10) || 0;
  const h = parseInt(img.getAttribute('height'), 10) || 0;
  if ((w && w < 50) || (h && h < 50) || w >= 450) return false;
  const words = `${img.getAttribute('alt') || ''} ${img.getAttribute('title') || ''} ${src}`.toLowerCase();
  if (/logo|icon|social|facebook|instagram|pinterest|twitter|tiktok|youtube|app ?store|google ?play|spacer|pixel|track|beacon|badge|banner|header|footer|divider|arrow|rating|stars?\b|qr|\.gif(\?|$)|1x1|blank|transparent/.test(words)) return false;
  let host = ''; try { host = new URL(src).hostname; } catch { return false; }
  if (/^(links?|click|clicks|ct|e|em|o|open|t|track|trk|r|mail|email)\.|doubleclick|getblueshift|sendgrid|mailchimp|list-manage|exacttarget|sailthru|braze|klaviyo.*open|google-analytics|facebook\.com/.test(host) && !/cloudinary|scene7|shopify|media|image|img|cdn|static|assets/.test(host)) return false;
  return true;
}
/* Ask the store's image server for a bigger copy where its URL says how (keeps the aspect ratio) */
function bigImage(u) {
  try {
    if (/res\.cloudinary\.com/.test(u)) { const m = u.match(/[,/]w_(\d+)/); if (!m || +m[1] >= 600) return u; const f = 800 / +m[1]; return u.replace(/([,/])w_(\d+)/, '$1w_800').replace(/([,/])h_(\d+)/, (x, p, n) => `${p}h_${Math.round(+n * f)}`); }
    const url = new URL(u); const W = ['w', 'width', 'wid', 'sw'].find((k) => url.searchParams.has(k)); const H = ['h', 'height', 'hei', 'sh'].find((k) => url.searchParams.has(k));
    if (W) { const w = +url.searchParams.get(W); if (w && w < 600) { const f = 800 / w; url.searchParams.set(W, '800'); if (H && +url.searchParams.get(H)) url.searchParams.set(H, String(Math.round(+url.searchParams.get(H) * f))); return url.href; } }
    const shop = u.replace(/_(\d{2,3})x(\d{2,3})?(@2x)?\.(jpe?g|png|webp)/i, (m, a, b, r, ext) => (+a < 600 ? `_800x${b ? Math.round(+b * 800 / +a) : ''}.${ext}` : m)); if (shop !== u) return shop;
  } catch { /* keep as is */ }
  return u;
}
/* HTML → text with ⟦n⟧ where product photo n sits, plus the photo list */
const IMG_MARK = /⟦(\d+)⟧/g;
function htmlToMarked(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'); doc.querySelectorAll('script,style,head,noscript,template').forEach((n) => n.remove());
  const BLOCK = /^(P|DIV|TR|LI|H[1-6]|TABLE|SECTION|ARTICLE|HEADER|FOOTER|UL|OL|DL|DT|DD|TBODY|THEAD|TFOOT|BLOCKQUOTE|CENTER|ADDRESS)$/;
  let out = ''; const images = [];
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/\s+/g, ' '); return; } if (n.nodeType !== 1) return;
    const t = n.tagName; if (t === 'BR') { out += '\n'; return; }
    if (t === 'IMG') { if (isProductImg(n)) { const src = n.getAttribute('src'); let k = images.indexOf(src); if (k < 0) { images.push(src); k = images.length - 1; } out += ` ⟦${k}⟧ `; } return; }
    for (const c of n.childNodes) walk(c);
    if (t === 'TD' || t === 'TH') out += '   '; else if (BLOCK.test(t)) out += '\n';
  };
  walk(doc.body || doc.documentElement);
  const text = out.split('\n').map((l) => l.replace(/ {3,}/g, '   ').trim()).filter(Boolean).join('\n');
  return { text, images };
}
/* Give each item the product photo printed next to its name: the nearest photo above it
   (and below the previous item), else the nearest one just below it. */
function attachImages(items, marked, images) {
  if (!images?.length || !items.length) return items;
  const marks = [...marked.matchAll(IMG_MARK)].map((m) => ({ k: +m[1], pos: m.index }));
  const flat = marked.toLowerCase();
  const posOf = (name) => {
    const words = normName(name).split(' ').filter((w) => w.length > 1).slice(0, 5); if (!words.length) return -1;
    for (let n = words.length; n >= 2; n--) { const re = new RegExp(words.slice(0, n).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-z0-9⟦]{1,12}'), 'i'); const m = flat.match(re); if (m) return m.index; }
    return -1;
  };
  const placed = items.map((it) => ({ it, pos: posOf(it.name) })).filter((x) => x.pos >= 0).sort((a, b) => a.pos - b.pos);
  const used = new Set();
  placed.forEach((x, i) => {
    const lo = i ? placed[i - 1].pos : -1, hi = i < placed.length - 1 ? placed[i + 1].pos : Infinity;
    const before = marks.filter((m) => m.pos > lo && m.pos < x.pos && !used.has(m.k)).pop();
    const after = before ? null : marks.find((m) => m.pos > x.pos && m.pos < hi && !used.has(m.k));
    const pick = before || after; if (!pick) return;
    used.add(pick.k); x.it.retailerImgOrig = images[pick.k]; x.it.retailerImg = bigImage(images[pick.k]);
    if (Store.mode === 'local') x.it.photo = { r: x.it.retailerImg, r2: x.it.retailerImgOrig };
  });
  return items;
}

/* web-found photos wait for a yes/no before they replace the drawing */
function photoCandidates() { return itemsArr((i) => i.photoCandidate && !i.photo); }
function openPhotoConfirm() {
  const el = openSheet({ title: 'Is this your piece?', wide: true, body: '' });
  el.refresh = () => {
    const list = photoCandidates();
    if (!list.length) { setSheet(el, { body: '<p class="muted">All found photos are confirmed.</p>', foot: '<button class="btn primary" data-close3>Done</button>' }); $('[data-close3]', el).onclick = el.close; return; }
    setSheet(el, { body: `<p class="small muted">Claude found these on store websites by searching each piece’s name. Keep the ones that match what you bought.</p>
      <div class="looks-grid">${list.map((i) => `<div class="look"><div class="piece tall"><img src="${esc(Store.photoSrc(i.photoCandidate))}" alt=""></div><strong>${esc(i.name)}</strong><span class="small muted">${esc([i.brand, i.store, (i.colors || []).map((c) => COLORS[c]?.label).join(' / '), i.size && 'Size ' + i.size].filter(Boolean).join(' · '))}</span>
        ${i.photoCandidate.page ? `<a class="small" href="${esc(i.photoCandidate.page)}" target="_blank" rel="noopener">See the store page</a>` : ''}
        <div class="row"><button class="btn sm primary" data-yes="${i.id}">${icon('check')}That’s it</button><button class="btn sm" data-no="${i.id}">Not mine</button></div></div>`).join('')}</div>`, foot: '' });
    $$('[data-yes]', el).forEach((b) => (b.onclick = () => { const it = S.items.get(b.dataset.yes); it.photo = { a: it.photoCandidate.a, u: it.photoCandidate.u, from: 'web', page: it.photoCandidate.page || '' }; it.photoCandidate = null; Store.put('items', it); el.refresh(); scheduleRender(); }));
    $$('[data-no]', el).forEach((b) => (b.onclick = () => { const it = S.items.get(b.dataset.no); it.photoRejected = [...(it.photoRejected || []), it.photoCandidate.page || it.photoCandidate.u].slice(-10); if (it.photoCandidate.a) Store.deletePhoto({ a: it.photoCandidate.a }); it.photoCandidate = null; Store.put('items', it); el.refresh(); scheduleRender(); }));
  };
  el.refresh();
}
