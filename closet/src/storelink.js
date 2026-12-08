/* ───────────── add a piece from a store's website ─────────────
   Find the piece on the store's own site, then bring it back to Valet:
   - the product link alone gives the store and, for most stores, the product name;
   - the Valet button (a bookmark) reads the store page itself and copies its name, brand,
     price, color and the store's own product photo link. Nothing is generated. */

// [host, store name, home page]; a host also matches its subdomains, the longest match wins
const STORE_SITES = [
  ['nordstrom.com', 'Nordstrom'], ['nordstromrack.com', 'Nordstrom Rack'], ['stitchfix.com', 'Stitch Fix'],
  ['gap.com', 'Gap'], ['oldnavy.gap.com', 'Old Navy'], ['oldnavy.com', 'Old Navy'], ['bananarepublic.gap.com', 'Banana Republic'], ['bananarepublic.com', 'Banana Republic'],
  ['athleta.gap.com', 'Athleta'], ['athleta.com', 'Athleta'], ['gapfactory.com', 'Gap Factory'], ['bananarepublicfactory.gapfactory.com', 'Banana Republic Factory'],
  ['jcrew.com', 'J.Crew'], ['madewell.com', 'Madewell'], ['anthropologie.com', 'Anthropologie'], ['freepeople.com', 'Free People'], ['everlane.com', 'Everlane'],
  ['onequince.com', 'Quince'], ['lululemon.com', 'Lululemon'], ['zara.com', 'Zara'], ['hm.com', 'H&M'], ['uniqlo.com', 'Uniqlo'], ['target.com', 'Target'],
  ['amazon.com', 'Amazon'], ['loft.com', 'Loft'], ['anntaylor.com', 'Ann Taylor'], ['talbots.com', 'Talbots'], ['chicos.com', "Chico's"],
  ['whitehouseblackmarket.com', 'White House Black Market'], ['aritzia.com', 'Aritzia'], ['abercrombie.com', 'Abercrombie'], ['revolve.com', 'Revolve'],
  ['shopbop.com', 'Shopbop'], ['saksfifthavenue.com', 'Saks'], ['saksoff5th.com', 'Saks Off 5th'], ['bloomingdales.com', "Bloomingdale's"], ['macys.com', "Macy's"],
  ['kohls.com', "Kohl's"], ['evereve.com', 'Evereve'], ['vince.com', 'Vince'], ['sezane.com', 'Sézane'], ['thereformation.com', 'Reformation'],
  ['bodenusa.com', 'Boden'], ['express.com', 'Express'], ['dillards.com', "Dillard's"], ['tjmaxx.tjx.com', 'TJ Maxx'], ['marshalls.com', 'Marshalls'],
  ['zappos.com', 'Zappos'], ['dsw.com', 'DSW'], ['poshmark.com', 'Poshmark'], ['therealreal.com', 'The RealReal'], ['thredup.com', 'ThredUp'],
  ['levi.com', "Levi's"], ['ugg.com', 'UGG'], ['vuori.com', 'Vuori'], ['spanx.com', 'Spanx'], ['johnnywas.com', 'Johnny Was'], ['eileenfisher.com', 'Eileen Fisher'],
].map(([host, name]) => ({ host, name, home: `https://${host.split('.').length > 2 ? '' : 'www.'}${host}/` }));
const FEATURED_STORES = ['Nordstrom', 'Nordstrom Rack', 'Stitch Fix', 'Gap', 'Old Navy', 'Banana Republic', 'Athleta', 'J.Crew', 'Madewell', 'Anthropologie', 'Amazon', 'Zappos'];

function siteForHost(host) {
  const h = String(host || '').toLowerCase().replace(/^www\d?\./, '').replace(/^m\./, '');
  return STORE_SITES.filter((s) => h === s.host || h.endsWith('.' + s.host)).sort((a, b) => b.host.length - a.host.length)[0] || null;
}
function siteForStore(name) { const n = String(name || '').toLowerCase(); return STORE_SITES.find((s) => s.name.toLowerCase() === n) || null; }
/* The stores to offer first: the ones already in the closet, most used first, then the usual ones */
function shoppingSites(max = 12) {
  const count = new Map(); itemsArr().forEach((i) => { const s = siteForStore(i.store); if (s) count.set(s, (count.get(s) || 0) + 1); });
  const mine = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const out = [...mine]; FEATURED_STORES.forEach((n) => { const s = siteForStore(n); if (s && !out.includes(s)) out.push(s); });
  return out.slice(0, max);
}
function storeFromHost(host) {
  const parts = String(host || '').toLowerCase().split('.').filter(Boolean); if (parts.length < 2) return '';
  const base = /^(co|com|org|net)$/.test(parts[parts.length - 2]) && parts.length > 2 ? parts[parts.length - 3] : parts[parts.length - 2];
  return base.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ').slice(0, 40);
}
const safeHttps = (u) => { try { const x = new URL(String(u || '').trim()); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/* A product name from the words in a store link, e.g. /s/levis-501-curve-high-waist-straight-leg-jeans/7412345 */
const LINK_SKIP = new Set('s p dp ip product products item items shop browse women womens woman ladies clothing apparel shoes accessories en us en-us c cat category collections pd prd buy'.split(' '));
function nameFromLink(href) {
  let u; try { u = new URL(href); } catch { return ''; }
  let segs = u.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const dp = segs.findIndex((s) => s === 'dp' || s === 'gp'); if (dp > 0) segs = [segs[dp - 1]];
  const words = (seg) => seg.replace(/\.(html?|do|aspx?|php)$/i, '').split(/[-_+\s]+/).filter(Boolean);
  const isCode = (w) => /^\d{5,}$/.test(w) || (/\d/.test(w) && /[a-z]/i.test(w) && w.length >= 6 && !/^\d+(st|nd|rd|th|s)$/i.test(w)) || /^[a-z]{1,3}\d{3,}$/i.test(w);
  let best = '', score = 0;
  for (const seg of segs) {
    if (LINK_SKIP.has(seg.toLowerCase())) continue;
    const w = words(seg).filter((x) => !isCode(x)); const sc = w.filter((x) => /[a-z]{2,}/i.test(x)).length;
    if (sc >= 2 && sc > score) { best = w.join(' '); score = sc; }
  }
  if (!best) return '';
  const small = new Set(['and', 'with', 'in', 'of', 'the', 'a', 'to', 'for', 'on']);
  return best.split(' ').map((w, i) => (i && small.has(w.toLowerCase()) ? w.toLowerCase() : /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ').slice(0, 80);
}

/* Reads one product page. Runs inside Valet on a page it could load, and on the store's own page as
   the Valet button, so it stays self-contained: no outside names, no comments. */
function productFromPage(doc, href) {
  var meta = function (k) { var m = doc.querySelector('meta[property="' + k + '"],meta[name="' + k + '"],meta[itemprop="' + k + '"]'); return m ? (m.getAttribute('content') || '').trim() : ''; };
  var isType = function (o, t) { var x = o && o['@type']; return x === t || (Array.isArray(x) && x.indexOf(t) >= 0); };
  var prod = null, group = null;
  var walk = function (o, depth) {
    if (!o || typeof o !== 'object' || depth > 6 || prod) return;
    if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) walk(o[i], depth + 1); return; }
    if (isType(o, 'ProductGroup') && !group) group = o;
    if (isType(o, 'Product')) { prod = o; return; }
    ['@graph', 'mainEntity', 'hasVariant', 'itemListElement', 'item'].forEach(function (k) { if (o[k]) walk(o[k], depth + 1); });
  };
  var blocks = doc.querySelectorAll('script[type="application/ld+json"]');
  for (var b = 0; b < blocks.length; b++) { try { walk(JSON.parse(blocks[b].textContent), 0); } catch (e) { } }
  var first = function (v) {
    if (Array.isArray(v)) v = v[0];
    if (v && typeof v === 'object') v = v.url || v.contentUrl || v.name || v['@id'] || '';
    return v == null ? '' : String(v).trim();
  };
  var p = prod || group || {}, g = group || p;
  var offers = p.offers || g.offers || {};
  if (Array.isArray(offers)) offers = offers[0] || {};
  if (offers.offers) offers = Array.isArray(offers.offers) ? offers.offers[0] || {} : offers.offers;
  var price = first(offers.price) || first(offers.lowPrice) || (offers.priceSpecification ? first(offers.priceSpecification.price) : '') || meta('product:price:amount') || meta('og:price:amount');
  var brand = g.brand || p.brand;
  var abs = function (u) { try { return u ? new URL(u, href).href : ''; } catch (e) { return ''; } };
  var canon = doc.querySelector('link[rel="canonical"]');
  return {
    valet: 1, found: prod || group ? 'data' : meta('og:type').indexOf('product') >= 0 || meta('product:price:amount') || meta('og:price:amount') ? 'tags' : '',
    url: abs(canon && canon.getAttribute('href')) || href, site: meta('og:site_name'),
    name: first(g.name) || first(p.name) || (meta('og:title') || doc.title || '').split(' | ')[0].trim(),
    brand: first(brand) || meta('product:brand') || meta('og:brand'), price: price,
    currency: first(offers.priceCurrency) || meta('product:price:currency') || meta('og:price:currency'),
    color: first(p.color) || first(g.color) || meta('product:color'),
    image: abs(first(p.image) || first(g.image) || meta('og:image:secure_url') || meta('og:image') || meta('twitter:image')),
    sku: first(p.sku) || first(p.productID) || first(g.productGroupID),
    desc: (first(g.description) || first(p.description) || meta('og:description') || meta('description')).slice(0, 300)
  };
}

const PIECE_MARK = 'VALET-PIECE ';
/* The bookmark: read the page, copy the piece for Valet, and say so */
function valetButtonHref() {
  const done = 'Copied for Valet: \'+(d.name||\'this piece\')+\'. Go back to Valet and paste it into Add from a store website.';
  const code = `(function(){try{var d=(${productFromPage.toString()})(document,location.href);var t='${PIECE_MARK}'+JSON.stringify(d);var ok=function(){alert('${done}')};var ask=function(){prompt('Copy this, then paste it into Valet:',t)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok,ask)}else{ask()}}catch(e){alert('Valet could not read this page.')}})()`;
  const flat = code.replace(/\s*\n\s*/g, ' ');
  return 'javascript:' + encodeURIComponent(flat).replace(/%(2[1789A-C]|3[ABD]|40|5B|5D|7B|7D)/g, (m) => decodeURIComponent(m));
}

/* What was pasted: a piece from the Valet button, or a product link (with any title shared along with it) */
function readStorePaste(text) {
  const t = String(text || '').trim(); if (!t) return null;
  const k = t.indexOf(PIECE_MARK.trim());
  if (k >= 0) {
    const j = t.slice(k + PIECE_MARK.trim().length).trim(); const end = j.lastIndexOf('}');
    try { const d = JSON.parse(j.slice(0, end + 1)); if (d && typeof d === 'object' && d.valet) return { kind: 'piece', data: d }; } catch { /* fall through to a link */ }
  }
  const m = t.match(/https?:\/\/[^\s"'<>]+/i); if (!m) return null;
  const url = safeHttps(m[0].replace(/[).,;]+$/, '').replace(/^http:/i, 'https:')); if (!url) return null;
  const title = t.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^(check out|look at|see)\s+/i, '').replace(/\s*(at|on|from)\s*$/i, '').trim();
  return { kind: 'link', url, title: title.length > 3 && title.length < 160 ? title : '' };
}
/* Store page titles carry the store's name: "Levi's 501 Jeans | Nordstrom", "Amazon.com: …: Clothing" */
function cleanProductTitle(name, store, site) {
  let s = String(name || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^amazon\.com\s*:\s*/i, '').replace(/\s:\s(clothing|shoes|jewelry|amazon)[^:]*$/i, '');
  const shopNames = [store, site].filter(Boolean).map((x) => x.toLowerCase());
  const parts = s.split(/\s+[|–—]\s+|\s+-\s+/);
  if (parts.length > 1) { const tail = parts.slice(1).join(' ').toLowerCase(); if (s.includes(' | ') || shopNames.some((n) => tail.includes(n)) || /shop|free shipping|official|online/.test(tail)) s = parts[0]; }
  for (const n of shopNames) { const q = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); s = s.replace(new RegExp(`\\s+(at|from|on)\\s+${q}\\s*$`, 'i'), '').replace(new RegExp(`^${q}\\s*[:|–-]\\s+`, 'i'), ''); }
  return s.replace(/\s*\((women|womens|women's|regular|petite)\)\s*$/i, '').trim().slice(0, 80);
}
const toPrice = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null; };

/* A candidate piece for the review sheet, from what the store page or link said */
function pieceFromStore(d, link = '', title = '') {
  const url = safeHttps(d.url) || safeHttps(link); let host = ''; try { host = new URL(url).hostname; } catch { /* none */ }
  const site = siteForHost(host); const store = site?.name || String(d.site || '').trim().slice(0, 40) || detectStore(host) || storeFromHost(host);
  let brand = String(d.brand || '').trim().slice(0, 50); if (brand && store && brand.toLowerCase() === store.toLowerCase()) brand = '';
  let name = cleanProductTitle(d.name || title || nameFromLink(url), store, d.site);
  if (brand && name.toLowerCase().startsWith(brand.toLowerCase() + ' ')) name = name.slice(brand.length + 1);
  const color = String(d.color || '').trim().slice(0, 40); const desc = String(d.desc || '');
  const g = inferCategory(name).sure ? inferCategory(name) : inferCategory(`${name} ${desc}`);
  const fromColor = inferColors(color); const colors = fromColor.length ? fromColor : inferColors(name);
  const [w, f] = subDefaults(g.sub);
  const c = { name, brand, store, price: toPrice(d.price), purchased: '', size: '', cat: g.cat, sub: g.sub, colors: colors.length ? colors : ['black'],
    colorGuessed: !colors.length, pattern: inferPattern(`${name} ${color}`), material: inferMaterial(`${name} ${desc}`), warmth: w, formality: f,
    notes: color ? `Color: ${color}` : '', link: url, source: 'web', unsure: NON_APPAREL.test(name) };
  const img = safeHttps(d.image);
  if (img) { c.retailerImgOrig = img; c.retailerImg = bigImage(img); if (Store.mode === 'local') c.photo = { r: c.retailerImg, r2: img }; }
  return c;
}
/* Claude sorts the type and colors from the store's own words (never the photo) */
async function tagFromStoreText(c, d) {
  if (!AI.on) return;
  try {
    const r = await AI.json(`Tag this product from a store's website for a wardrobe app, using only the words below. ${AI.vocab()}
Product: ${c.name}${c.brand ? ` by ${c.brand}` : ''}. Store color name: ${d.color || 'not given'}. Description: ${String(d.desc || '').slice(0, 300) || 'none'}.
Reply with only JSON: {"cat":"category key","sub":"subtype from that category","colors":["1-2 colour keys, main first"],"pattern":"pattern","material":"material or empty","warmth":1-5,"formality":1-5,"seasons":[]}`, 'quick');
    if (r && typeof r === 'object') { delete r.name; applyTags(c, r); if (Array.isArray(r.colors) && r.colors.some((x) => COLORS[x])) c.colorGuessed = false; }
  } catch { /* the store's words alone are enough */ }
}
/* The stand-alone app can sometimes read the page directly (most stores don't allow it) */
async function readStorePage(url) {
  if (IN_CLAUDE) return null;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' }); if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return null;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html'); const d = productFromPage(doc, url);
    return d.found ? d : null;
  } catch { return null; } finally { clearTimeout(t); }
}

function openStoreLink(prefill = '') {
  const sites = shoppingSites(); const href = valetButtonHref();
  openSheet({ title: 'Add from a store website', wide: true, body: `
    <p class="small muted">Find the piece on the store’s website, then bring it back here. Valet keeps the link and, when the store page shares it, the store’s own photo.</p>
    <div class="field"><span>1 · Open a store</span><div class="chips">${sites.map((s) => `<a class="chip" href="${esc(s.home)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('')}</div></div>
    <label class="field"><span>2 · Paste the product page link</span><textarea class="input" id="sl-text" style="min-height:84px" placeholder="https://www.nordstrom.com/s/…">${esc(prefill)}</textarea></label>
    <p class="xs muted" style="margin-top:-6px">On a phone, tap Share on the product page, then Copy. On a computer, copy the address bar.</p>
    <details class="fold"><summary>${icon('sparkles')}<span><strong>Bring the photo, price and details too</strong><br><span class="small muted">Set up the Valet button once, then use it on any product page.</span></span></summary>
      <div class="stack" style="padding-top:10px">
        <p class="small"><strong>iPhone or iPad (Safari):</strong> tap <em>Copy the Valet button</em>. In Safari, bookmark any page (Share, then Add Bookmark) and name it <em>Add to Valet</em>. Open Bookmarks, tap Edit, open <em>Add to Valet</em> and replace its address with what you copied. On a product page, tap the address bar, type <em>Valet</em> and tap <em>Add to Valet</em>.</p>
        <p class="small"><strong>Computer:</strong> drag the <em>Add to Valet</em> button to your bookmarks bar, then click it on any product page.</p>
        <p class="small muted">The button reads the page you’re on, copies the piece and tells you when it’s ready. Come back and paste it in step 2. Open stores in Safari or Chrome, not inside another app, so the bookmark is there.</p>
        <div class="row wrap"><button class="btn sm" id="sl-copy">${icon('link')}Copy the Valet button</button><a class="btn sm" id="sl-drag" href="${esc(href)}" title="Drag me to your bookmarks bar">${icon('plus')}Add to Valet</a></div>
        <textarea class="input" id="sl-code" readonly hidden style="min-height:90px;font-size:11px">${esc(href)}</textarea>
      </div></details>`,
    foot: `<button class="btn" data-close2>Cancel</button><button class="btn primary" id="sl-go">Get the piece</button>`,
    onMount: (el, close) => {
      $('[data-close2]', el).onclick = close;
      $('#sl-drag', el).onclick = (e) => { e.preventDefault(); toast('Drag this button to your bookmarks bar, then click it on a store’s product page.'); };
      $('#sl-copy', el).onclick = async () => {
        const box = $('#sl-code', el);
        try { await navigator.clipboard.writeText(href); toast('Valet button copied. Paste it as a bookmark’s address.'); }
        catch { box.hidden = false; box.focus(); box.select(); toast('Select all of the text in the box and copy it.'); }
      };
      $('#sl-go', el).onclick = async (ev) => {
        const got = readStorePaste($('#sl-text', el).value);
        if (!got) { toast('Paste a product page link that starts with https://, or the piece the Valet button copied.'); return; }
        const btn = ev.currentTarget; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>Reading…';
        let d = got.kind === 'piece' ? got.data : await readStorePage(got.url); const full = !!d;
        if (!d) d = { url: got.url, name: got.title || '' };
        const c = pieceFromStore(d, got.url || '', got.title || ''); await tagFromStoreText(c, d);
        close();
        const notes = [];
        if (!full) notes.push(c.name ? 'Valet read the store and the product name from the link. Check the type and color, and add the price and size.' : 'This store’s links don’t include the product name. Type the name, check the type and color, and add the price.');
        if (!full) notes.push('The Valet button can bring the store’s photo and details too.');
        if (full && c.retailerImg && Store.mode === 'cloud') notes.push('The store’s photo is saved with this piece. Claude copies it into Valet when you ask it to “sync my Valet store photos”.');
        if (full && !c.retailerImg) notes.push('This store page didn’t share a photo.');
        if (full && c.price) notes.push('The price is the store’s current price. Change it if you paid something different.');
        reviewSheet([c], { title: 'Check this piece', source: 'web', note: notes.join(' ') });
      };
    } });
}
