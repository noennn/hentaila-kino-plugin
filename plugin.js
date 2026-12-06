const BASE = "https://hentaila.com";
const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:154.0) Gecko/20100101 Firefox/154.0";
const LANG = "es-MX,es;q=0.9,en-US;q=0.8,en;q=0.7";

function clean(s) {
  if (!s) return "";
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&#0?38;|&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\\\//g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function absUrl(u) {
  if (!u) return u;
  u = clean(u);
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("http") === 0) return u;
  return BASE + (u.charAt(0) === "/" ? u : "/" + u);
}

function originOf(url) {
  const m = String(url).match(/^https?:\/\/[^/]+/i);
  return m ? m[0] : BASE;
}

function resolveAgainst(url, baseUrl) {
  url = clean(url);
  if (!url) return url;
  if (url.indexOf("//") === 0) return "https:" + url;
  if (url.indexOf("http") === 0) return url;
  const origin = originOf(baseUrl);
  return origin + (url.charAt(0) === "/" ? url : "/" + url);
}

async function fetchText(pathOrUrl) {
  const r = await kino.fetch(absUrl(pathOrUrl), {
    maxBytes: 2000000,
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": LANG,
      "Referer": BASE + "/",
    },
  });
  if (!r.ok) throw kino.error("unavailable", "http " + r.status);
  return r.text();
}

async function fetchEmbed(url) {
  const r = await kino.fetch(url, {
    maxBytes: 2000000,
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": LANG,
      "Referer": BASE + "/",
    },
  });
  if (!r.ok) throw kino.error("unavailable", "embed http " + r.status);
  return r.text();
}

function streamHeaders(embedUrl) {
  return {
    "Referer": embedUrl,
    "User-Agent": UA,
    "Accept-Language": LANG,
  };
}

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const articles = html.match(/<article[^>]*>([\s\S]*?)<\/article>/gi) || [];
  for (const block of articles) {
    const hrefM = block.match(/href="\/media\/([^"/?#]+)"/i);
    if (!hrefM) continue;
    const slug = hrefM[1];
    if (seen.has(slug)) continue;
    seen.add(slug);
    const titleM = block.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    let title = titleM ? clean(titleM[1]) : "";
    if (!title) {
      const altM = block.match(/alt="([^"]+)"/i);
      title = altM ? clean(altM[1]).replace(/^(Portada|Póster|Poster) de\s+/i, "").replace(/\s+(Backdrop|BackDrop)$/i, "") : slug;
    }
    const coverM = block.match(/src="(https:\/\/cdn\.hentaila\.com\/covers\/[^"]+)"/i);
    const imgM = coverM || block.match(/<img[^>]+src="([^"]+)"/i);
    const item = { id: slug, ref: "/media/" + slug, title, kind: "series" };
    if (imgM) item.poster = clean(imgM[1]);
    item.open = { screen: { route: "media", args: { slug } } };
    out.push(item);
  }
  return out;
}

export async function search(query) {
  const q = query && typeof query === "object" ? query.q : query;
  if (!q || !String(q).trim()) return [];
  const html = await fetchText("/catalogo?search=" + encodeURIComponent(String(q).trim()));
  return parseCards(html);
}

export async function home() {
  const html = await fetchText("/");
  const items = parseCards(html).slice(0, 24);
  return items.length ? [{ id: "latest", title: "Últimos agregados", ref: "/catalogo", items }] : [];
}

export async function categories() {
  return [
    { id: "catalogo", title: "Catálogo", ref: "/catalogo" },
    { id: "tetonas", title: "Tetonas", ref: "/catalogo?genre=tetonas" },
    { id: "milfs", title: "MILFs", ref: "/catalogo?genre=milfs" },
    { id: "escolares", title: "Escolares", ref: "/catalogo?genre=escolares" },
    { id: "harem", title: "Harem", ref: "/catalogo?genre=harem" },
    { id: "romance", title: "Romance", ref: "/catalogo?genre=romance" },
    { id: "vanilla", title: "Vanilla", ref: "/catalogo?genre=vanilla" },
    { id: "yuri", title: "Yuri", ref: "/catalogo?genre=yuri" },
  ];
}

export async function browse(ref, cursor) {
  let base = typeof ref === "string" && ref ? ref : "/catalogo";
  if (base.indexOf("http") === 0) {
    try {
      const u = new URL(base);
      base = u.pathname + u.search;
    } catch (e) {}
  }
  const cleanBase = base.replace(/([?&])page=\d+/i, "$1").replace(/[?&]$/, "");
  const p = cursor ? Math.max(1, parseInt(cursor)) : 1;
  const sep = cleanBase.indexOf("?") !== -1 ? "&" : "?";
  const html = await fetchText(cleanBase + (p > 1 ? sep + "page=" + p : ""));
  const items = parseCards(html);
  const next = new RegExp("[?&]page=" + (p + 1) + "(?![0-9])").test(html) ? String(p + 1) : null;
  return { items, next };
}

function slugFromRef(ref) {
  let s = String(ref || "");
  if (s.indexOf("http") === 0) {
    try { s = new URL(s).pathname; } catch (e) {}
  }
  s = s.replace(/^\/?media\//, "").replace(/\/+$/, "");
  return s.split("/").filter(Boolean)[0] || "";
}

export async function episodes(ref) {
  const slug = slugFromRef(ref);
  if (!slug) throw kino.error("unavailable", "no slug");
  const html = await fetchText("/media/" + encodeURIComponent(slug));
  const titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<meta property="og:title" content="([^"]+)"/i);
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const series = {
    title: clean(titleM ? titleM[1] : slug).replace(/\s+Online.*$/i, "").trim() || slug,
    poster: posterM ? clean(posterM[1]) : undefined,
  };
  const related = relationsFromData(html);
  if (related.length) {
    series.overview = "🔗 Relacionados: " + related.join(", ");
    series.title += " 🔗 " + related[0];
  }
  const byNumber = new Map();
  const articles = html.match(/<article[^>]*>([\s\S]*?)<\/article>/gi) || [];
  for (const block of articles) {
    const hrefM = block.match(/href="\/media\/[^"/?#]+\/(\d+)"/i);
    if (!hrefM) continue;
    const number = parseInt(hrefM[1], 10);
    if (!number || byNumber.has(number)) continue;
    const imgM = block.match(/<img[^>]+src="([^"]+)"/i);
    byNumber.set(number, {
      season: 1,
      number,
      ref: "/media/" + slug + "/" + number,
      title: "Episodio " + number,
      still: imgM ? clean(imgM[1]) : undefined,
    });
  }
  const list = Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
  if (!list.length) {
    list.push({ season: 1, number: 1, ref: "/media/" + slug + "/1", title: "Episodio 1" });
  }
  return { series, episodes: list };
}

function relationsFromData(html) {
  const out = [];
  const seen = new Set();
  const idx = html.indexOf("relations:[");
  if (idx === -1) return out;
  const slice = html.slice(idx, idx + 4000);
  const end = slice.indexOf("]");
  const inner = end >= 0 ? slice.slice(0, end) : slice;
  const re = /(?:title|name):"([^"]+)"/g;
  let m;
  while ((m = re.exec(inner)) !== null) {
    const name = clean(m[1]);
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
    if (out.length >= 5) break;
  }
  return out;
}

function relatedItemsFromHtml(html, ownSlug) {
  const out = [];
  const seen = new Set();
  const re = /<a href="\/media\/([^"/]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const slug = m[1];
    if (!slug || slug === ownSlug || seen.has(slug)) continue;
    seen.add(slug);
    const inner = m[2] || "";
    const altM = inner.match(/alt="([^"]+)"/i);
    const name = clean(inner) || (altM ? clean(altM[1]) : "") || slug;
    const imgM = inner.match(/src="([^"]+)"/i);
    out.push({ slug, name, poster: imgM ? clean(imgM[1]) : "" });
    if (out.length >= 8) break;
  }
  return out;
}

export async function screen({ route, args } = {}) {
  const p = (route && route.params) || {};
  const slug =
    p.slug || p.ref ||
    (p.args && (p.args.slug || p.args.ref)) ||
    (args && (args.slug || args.ref)) ||
    ((route && route.args && (route.args.slug || route.args.ref)) || "");
  const html = await fetchText("/media/" + encodeURIComponent(slug));
  const titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<meta property="og:title" content="([^"]+)"/i);
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const baseTitle = clean(titleM ? titleM[1] : slug).replace(/\s+Online.*$/i, "").trim() || slug;
  const children = [{ type: "Text", text: baseTitle, style: "h1" }];
  if (posterM) children.push({ type: "Image", url: clean(posterM[1]), width: 200, height: 320, borderRadius: "small" });
  children.push({
    type: "Button",
    label: "▶ Ver episodios",
    variant: "primary",
    onTap: { go: { title: { ref: slug, kind: "series", id: slug, title: baseTitle } } },
  });
  const related = relatedItemsFromHtml(html, slug);
  const railItems = [];
  for (const rel of related.slice(0, 4)) {
    let poster = rel.poster || "";
    if (!poster) {
      try {
        const rh = await fetchText("/media/" + encodeURIComponent(rel.slug));
        const pm = rh.match(/<meta property="og:image" content="([^"]+)"/i);
        if (pm) poster = clean(pm[1]);
      } catch (e) {}
    }
    railItems.push({
      id: rel.slug,
      ref: rel.slug,
      title: rel.name,
      kind: "series",
      poster: poster || undefined,
      open: { screen: { route: "media", args: { slug: rel.slug } } },
    });
  }
  if (railItems.length) {
    children.push({ type: "titleRail", title: "Relacionados", items: railItems });
  }
  return { type: "SingleChildScrollView", children: [{ type: "Column", padding: 16, gap: 12, children }] };
}

export async function screenEvent() {
  return null;
}

export async function details(ref) {
  const slug = slugFromRef(ref);
  if (!slug) throw kino.error("unavailable", "no slug");
  const html = await fetchText("/media/" + encodeURIComponent(slug));
  const titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<meta property="og:title" content="([^"]+)"/i);
  const posterM = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const related = relationsFromData(html);
  const baseTitle = clean(titleM ? titleM[1] : slug).replace(/\s+Online.*$/i, "").trim() || slug;
  const out = {
    title: baseTitle + (related.length ? " 🔗 " + related[0] : ""),
    poster: posterM ? clean(posterM[1]) : undefined,
  };
  if (related.length) out.overview = "🔗 Relacionados: " + related.join(", ");
  return out;
}

function parseEmbeds(html) {
  const start = html.indexOf("embeds:{");
  const end = start >= 0 ? html.indexOf("},downloads:{", start) : -1;
  const slice = start >= 0 ? html.slice(start, end > start ? end : undefined) : html;
  const out = [];
  const seen = new Set();
  const re = /\{server:"([^"]+)",url:"([^"]+)"\}/g;
  let m;
  while ((m = re.exec(slice)) !== null) {
    const server = clean(m[1]);
    const url = clean(m[2]);
    const key = server + "|" + url;
    if (!server || !url || seen.has(key)) continue;
    seen.add(key);
    out.push({ server, url });
  }
  return out;
}

function unpack(p, a, c, k) {
  while (c--) {
    if (k[c]) p = p.replace(new RegExp("\\b" + c.toString(a) + "\\b", "g"), k[c]);
  }
  return p;
}

function unpackedSource(html) {
  const packed = html.match(/\}\('((?:\\.|[^'\\])*)',(\d+),(\d+),'((?:\\.|[^'\\])*)'\.split\('\|'\)/);
  if (!packed) return html;
  const p = packed[1].replace(/\\'/g, "'").replace(/\\"/g, '"');
  const k = packed[4].replace(/\\'/g, "'").replace(/\\"/g, '"');
  return unpack(p, parseInt(packed[2], 10), parseInt(packed[3], 10), k.split("|"));
}

function packedMedia(html, embedUrl) {
  const source = unpackedSource(html);
  for (const key of ["hls4", "hls2", "hls3"]) {
    const m = source.match(new RegExp('"' + key + '"\\s*:\\s*"([^"]+)"'));
    if (m) return resolveAgainst(m[1], embedUrl);
  }
  const m = source.match(/https?:\/\/[^"'<>\\\s]+(?:\.m3u8|master\.txt)(?:\?[^"'<>\\\s]*)?/i);
  return m ? m[0] : null;
}

function mp4Media(html) {
  const source = html.replace(/\\\//g, "/");
  const og = source.match(/property="og:video"\s+content="([^"]+)"/i);
  if (og) {
    const u = clean(og[1]);
    if (/^https?:\/\/[^/"'\s]+\/[^"'\s]*\.mp4(?:\?[^"'\s]*)?$/i.test(u)) return u;
  }
  const m = source.match(/https?:\/\/[^"'<>\\\s\/]+\/[^"'<>\\\s]*?\.mp4(?:\?[^"'<>\\\s]*)?/i);
  return m ? m[0] : null;
}

function rot13(s) {
  return s.replace(/[a-zA-Z]/g, (c) => {
    const o = c.charCodeAt(0);
    const b = o <= 90 ? 65 : 97;
    return String.fromCharCode(((o - b + 13) % 26) + b);
  });
}

function b64utf8(s) {
  const bin = atob(s);
  try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
}

function voeDecode(raw) {
  let obf = raw;
  try {
    const d = JSON.parse(raw);
    if (Array.isArray(d) && typeof d[0] === "string") obf = d[0];
    else return d;
  } catch (e) {}
  let s = rot13(obf);
  for (const p of ["@$", "^^", "~@", "%?", "*~", "!!", "#&"]) s = s.split(p).join("");
  s = b64utf8(s);
  s = Array.from(s).map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).join("");
  s = s.split("").reverse().join("");
  s = b64utf8(s);
  try { return JSON.parse(s); } catch (e) { return s; }
}

async function voeExtract(embedUrl) {
  let current = embedUrl;
  let html = await fetchEmbed(current);
  const redir = html.match(/window\.location\.href\s*=\s*'([^']+)'/i) || html.match(/window\.location\.href\s*=\s*"([^"]+)"/i);
  if (redir) {
    current = resolveAgainst(redir[1], current);
    try { html = await fetchEmbed(current); } catch (e) {}
  }
  if (/confirme que es humano|verify (?:that )?you are human|are you human/i.test(html)) {
    throw kino.error("blocked", "human check");
  }
  let raw = null;
  const m = html.match(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/i);
  if (m) raw = m[1].trim();
  else {
    const m2 = html.match(/\["([^"]{40,})"\]/);
    if (m2) raw = '["' + m2[1] + '"]';
  }
  if (!raw) return null;
  const data = voeDecode(raw);
  if (data && typeof data === "object") {
    const u = data.source || data.direct_access_url || (data.sources && data.sources[0] && data.sources[0].url);
    if (u) return { url: u, headers: streamHeaders(current) };
  }
  return null;
}

async function directExtract(srv) {
  const name = (srv.server || "").toLowerCase();
  const embedUrl = srv.url;
  if (name === "mega") return null;
  if (name === "vip" || /dotanborito\.net/i.test(embedUrl)) {
    const m = embedUrl.match(/\/play\/([^/?#]+)/i);
    if (!m) return null;
    return {
      url: originOf(embedUrl) + "/m3u8/" + m[1],
      headers: streamHeaders(embedUrl),
      mime: "application/x-mpegURL",
    };
  }
  if (name === "voe" || /(^|\/\/)(www\.)?voe\./i.test(embedUrl)) {
    return await voeExtract(embedUrl);
  }
  const html = await fetchEmbed(embedUrl);
  if (name === "mp4upload" || name === "yourupload") {
    const mp4 = mp4Media(html);
    return mp4 ? { url: mp4, headers: streamHeaders(embedUrl), mime: "video/mp4" } : null;
  }
  if (name === "streamwish" || name === "vidhide") {
    const media = packedMedia(html, embedUrl);
    return media ? { url: media, headers: streamHeaders(embedUrl), mime: "application/x-mpegURL" } : null;
  }
  const packed = packedMedia(html, embedUrl);
  if (packed) return { url: packed, headers: streamHeaders(embedUrl), mime: "application/x-mpegURL" };
  const mp4 = mp4Media(html);
  return mp4 ? { url: mp4, headers: streamHeaders(embedUrl), mime: "video/mp4" } : null;
}

function mediaScore(item) {
  const u = ((item && item.url) || "").toLowerCase();
  if (u.indexOf("master.m3u8") !== -1) return 0;
  if (u.indexOf(".m3u8") !== -1) return 1;
  if (u.indexOf("master.txt") !== -1) return 2;
  if (u.indexOf(".mp4") !== -1) return 3;
  if (u.indexOf("/stream/") !== -1) return 4;
  return 5;
}

function mediaStream(page) {
  const media = (page && page.media) ? page.media : [];
  if (!media.length) throw kino.error("timeout", "no media");
  const first = media.slice().sort((a, b) => mediaScore(a) - mediaScore(b))[0];
  const stream = { url: first.url, headers: first.headers || {} };
  if (first.mime) stream.mime = first.mime;
  if (page.subtitles && page.subtitles.length) {
    stream.subtitles = page.subtitles.map((s) => ({ url: s.url, lang: s.lang || "es" }));
  }
  return stream;
}

async function resolveServer(srv, deadline) {
  if ((srv.server || "").toLowerCase() === "mega") throw kino.error("unavailable", "mega not supported");
  let direct = null;
  let directErr = null;
  try {
    direct = await directExtract(srv);
  } catch (e) {
    directErr = e;
  }
  if (direct) return direct;
  if (!(kino.browser && typeof kino.browser.capture === "function")) {
    if (directErr) throw directErr;
    throw kino.error("unavailable", "no direct media");
  }
  const left = Math.max(1000, Math.min(25000, deadline - Date.now()));
  return mediaStream(await kino.browser.capture(srv.url, { timeoutMs: left }));
}

function serverPriority(srv) {
  const n = (srv.server || "").toLowerCase();
  if (n === "vip") return 0;
  if (n === "streamwish") return 1;
  if (n === "vidhide") return 2;
  if (n === "voe") return 3;
  if (n === "mp4upload") return 4;
  if (n === "yourupload") return 5;
  if (n === "mega") return 99;
  return 50;
}

function label(srv) {
  return srv.server;
}

function episodeRef(ref) {
  let s = String(ref || "");
  if (s.indexOf("http") === 0) {
    try {
      const u = new URL(s);
      s = u.pathname + u.search;
    } catch (e) {}
  }
  if (s.indexOf("/media/") === 0 && !/\/media\/[^/]+\/\d+/.test(s)) {
    s = s.replace(/\/+$/, "") + "/1";
  } else if (s.indexOf("/") === -1 && s) {
    s = "/media/" + s + "/1";
  }
  return absUrl(s);
}

export async function resolve(ref) {
  const deadline = Date.now() + 60000;
  let baseRef = String(ref || "");
  let chosen = null;
  const bar = baseRef.indexOf("|");
  if (bar !== -1) {
    chosen = parseInt(baseRef.slice(bar + 1), 10);
    baseRef = baseRef.slice(0, bar);
  }
  const html = await fetchText(episodeRef(baseRef));
  const servers = parseEmbeds(html).filter((s) => s.server.toLowerCase() !== "mega");
  if (!servers.length) throw kino.error("unavailable", "no servers");

  if (chosen !== null && !isNaN(chosen)) {
    const srv = servers[chosen] || servers[0];
    return await resolveServer(srv, deadline);
  }

  const ordered = servers.slice().sort((a, b) => serverPriority(a) - serverPriority(b));
  for (const srv of ordered) {
    if (Date.now() >= deadline) break;
    try {
      const stream = await resolveServer(srv, deadline);
      const idx = servers.indexOf(srv);
      const alternatives = servers
        .filter((s, j) => j !== idx)
        .slice(0, 12)
        .map((s) => ({ label: label(s), ref: ref + "|" + servers.indexOf(s) }));
      const ret = {
        url: stream.url,
        headers: stream.headers,
        label: label(srv),
        alternatives,
      };
      if (stream.mime) ret.mime = stream.mime;
      if (stream.subtitles) ret.subtitles = stream.subtitles;
      return ret;
    } catch (e) {}
  }
  throw kino.error("unavailable", "no server answered");
}
