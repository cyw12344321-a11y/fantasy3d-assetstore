import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { configureCommerce } from "./commerce.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 10000);
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".webp":"image/webp", ".mp4":"video/mp4" };

const html = (title, body, head = "") => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111614"><meta name="description" content="A considered bilingual digital collection of traditional Eastern talisman imagery and printable editions.">
<meta property="og:title" content="The Eastern Talisman Archive | 东方符藏"><meta property="og:description" content="Traditional imagery, carefully presented.">
<title>${title}</title><link rel="stylesheet" href="/style.css">${head}</head><body>${body}<script src="/app.js" defer></script></body></html>`;

const shell = (active="") => `
<header class="nav"><a class="brand" href="/"><span class="seal">東</span><span><b>東方符藏</b><small>THE EASTERN TALISMAN ARCHIVE</small></span></a>
<nav><a href="/#collection">典藏 / Collection</a><a href="/#about">关于 / About</a><button id="language" type="button">EN / 中文</button></nav></header>`;

const featuredEditions = [
  { id: "ET-001", plate: "ET-001", zh: "和合符", en: "Harmony Talisman", copy: "A slender column of characters from a design traditionally associated with harmony." },
  { id: "ET-004", plate: "ET-004", zh: "震雷符", en: "Thunder Talisman", copy: "Rounded loops meet angular rising strokes in this thunder-themed design." },
  { id: "ET-008", plate: "ET-008-A", zh: "护坛符式", en: "Altar-Guarding Talisman", copy: "Discover five related ritual forms across two source pages." },
  { id: "ET-014", plate: "ET-014-A", zh: "追神符", en: "Spirit-Summoning Talisman", copy: "Compare two historical versions from separate pages of the same volume." },
  { id: "ET-022", plate: "ET-022", zh: "太陽符", en: "Sun Talisman", copy: "Small circles and horizontal bands give this solar design its rhythm." },
  { id: "ET-023", plate: "ET-023", zh: "太陰符", en: "Moon Talisman", copy: "A lunar design to explore alongside its solar counterpart." },
];

const featuredCard = ({ id, plate, zh, en, copy }) => `
<article class="featured-edition">
  <a href="/collection-preview.html#${id}">
    <div class="featured-image"><img src="/collection-images/${plate}.webp" alt="" loading="lazy" decoding="async"></div>
    <div class="featured-caption"><span class="featured-id">${id}</span><h3 data-en="${en}" data-zh="${zh}">${zh}</h3><span class="featured-title-en" lang="en">${en}</span></div>
  </a>
  <p lang="en">${copy}</p>
</article>`;

const home = () => html("东方符藏 | The Eastern Talisman Archive", `
${shell()}
<main>
<section class="hero">
<div class="hero-copy"><p class="eyebrow">THE EASTERN TALISMAN ARCHIVE</p><h1 data-en="The art of Chinese talismans" data-zh="东方符箓的数字典藏">东方符箓的数字典藏</h1><p data-en="Explore traditional Chinese talisman designs through details from the source scans. Open any entry to see the artwork up close and trace it back to its page." data-zh="从古籍原始扫描走近传统符箓。打开图样可放大查看，并追溯到出处。">从古籍原始扫描走近传统符箓。打开图样可放大查看，并追溯到出处。</p><a class="cta hero-catalogue" href="#collection" data-en="Explore the artwork ↓" data-zh="查看首页符图 ↓">查看首页符图 ↓</a><a class="cta hero-catalogue" href="/collection-preview.html" data-en="Browse all 30 editions ↗" data-zh="浏览 30 件典藏 ↗">浏览 30 件典藏 ↗</a></div>
<div class="hero-film">
<picture aria-hidden="true"><source media="(max-width: 760px)" srcset="/hero-media/archive-film-mobile-poster.webp"><img src="/hero-media/archive-film-poster.webp" fetchpriority="high" alt=""></picture>
<video id="archive-film" aria-hidden="true" muted playsinline preload="none" disablepictureinpicture
  data-desktop="/hero-media/archive-film.mp4" data-mobile="/hero-media/archive-film-mobile.mp4"></video>
<button id="archive-film-toggle" type="button" aria-controls="archive-film" data-en="Play animation" data-zh="播放动画" hidden>播放动画</button>
</div>
</section>
<section id="collection" class="collection featured-collection">
  <div class="featured-heading"><h2 data-en="From the archive" data-zh="精选符图">精选符图</h2><a href="/collection-preview.html" data-en="View all 30 editions ↗" data-zh="查看全部 30 件 ↗">查看全部 30 件 ↗</a></div>
  <div class="featured-grid">${featuredEditions.map(featuredCard).join("")}</div>
</section>
<section id="about" class="intro"><p class="eyebrow">IMAGE · MEANING · DIGITAL EDITION</p><h2 data-en="Every mark has a context." data-zh="每一张图样，都有它的传统语境。">每一张图样，都有它的传统语境。</h2><p data-en="Each design is presented individually, with its name, customary purpose and associated concern. Bilingual editions are prepared for viewing, collecting and home printing." data-zh="每张图样独立展示名称、传统作用与对应事物，并以中英文整理，供浏览、收藏与自行打印。">每张图样独立展示名称、传统作用与对应事物，并以中英文整理，供浏览、收藏与自行打印。</p></section>
<details class="collection reference-catalogue"><summary data-en="Historical reference index" data-zh="古籍候选索引">古籍候选索引</summary><div class="section-top"><span id="count">目录核验中 / INDEX REVIEW</span></div>
<div class="filters"><button data-filter="All" class="selected">全部 / All</button><button data-filter="Protection">护佑 / Protection</button><button data-filter="Wellbeing">安康 / Wellbeing</button><button data-filter="Ritual">仪式 / Ritual</button><button data-filter="Communication">和合 / Harmony</button><button data-filter="Symbolic">象征 / Symbolic</button></div>
<div id="catalog" class="grid"><div class="loading">正在载入典藏目录…</div></div>
<p class="notice" data-en="Traditional-purpose descriptions reflect customary beliefs and do not imply scientifically established effects. No item is offered for sale until its original image, wording, rights and print file have been verified." data-zh="传统作用描述反映民俗信仰，不代表经科学验证的效果。原始图样、文字、权利和打印文件完成核验前，不开放销售。">传统作用描述反映民俗信仰，不代表经科学验证的效果。原始图样、文字、权利和打印文件完成核验前，不开放销售。</p></details>
<section class="steps"><p class="eyebrow">DIGITAL EDITIONS</p><h2 data-en="Browse. Understand. Print." data-zh="浏览。了解。自行打印。">浏览。了解。自行打印。</h2><div class="stepgrid"><article><i>01</i><h3>选择图样 / Choose</h3><p>查看名称、传统作用和针对事物。</p></article><article><i>02</i><h3>获取电子版 / Download</h3><p>核验完成后开放高清 PDF 与图像下载。</p></article><article><i>03</i><h3>自行打印 / Print</h3><p>提供纸张尺寸及打印说明，不邮寄实体商品。</p></article></div></section>
</main><footer><a class="brand" href="/"><span class="seal">東</span><span><b>東方符藏</b><small>THE EASTERN TALISMAN ARCHIVE</small></span></a><span>© 2026 EASTERN TALISMAN ARCHIVE</span><span>Digital editions only</span></footer>`,
"<link rel=\"stylesheet\" href=\"/hero.css\"><script src=\"/hero-motion.js\" defer></script>");

const products = JSON.parse(await readFile(join(root,"catalog.json"),"utf8"));
const commerce = await configureCommerce(process.env);

function sendVideo(req, res, data, headers) {
  const responseHeaders = { ...headers, "accept-ranges": "bytes", "content-length": data.length };
  const range = req.method === "GET" && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (!range || (!range[1] && !range[2])) {
    res.writeHead(200, responseHeaders);
    return res.end(req.method === "HEAD" ? undefined : data);
  }
  const last = data.length - 1;
  const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(last, Number(range[2])) : last;
  if (start > end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    res.writeHead(416, { ...responseHeaders, "content-range": `bytes */${data.length}`, "content-length": 0 });
    return res.end();
  }
  res.writeHead(206, { ...responseHeaders, "content-range": `bytes ${start}-${end}/${data.length}`, "content-length": end - start + 1 });
  return res.end(data.subarray(start, end + 1));
}

const api = async (req,res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/healthz") { res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"}); return res.end(JSON.stringify({ok:true,service:"eastern-talisman-archive"})); }
  if (url.pathname === "/api/catalog") { res.writeHead(200,{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=60"}); return res.end(JSON.stringify({items:products,total:products.length,saleable:0})); }
  if (await commerce(req, res, url)) return;
  if (url.pathname.startsWith("/designs/")) {
    const id = url.pathname.split("/").pop().toUpperCase();
    const p = products.find(x=>x.id.toUpperCase()===id);
    if (!p) { res.writeHead(404,{"content-type":"text/plain; charset=utf-8"}); return res.end("Not found"); }
    const body = `${shell()}<main class="detail"><a href="/#collection">← 返回典藏 / Back to collection</a><div class="detail-art"><span>原始图样待核验<br>ORIGINAL IMAGE PENDING REVIEW</span></div><p class="eyebrow">${p.id} / DIGITAL COLLECTION</p><h1>${p.nameZh}</h1><p class="enname">${p.nameEn}</p><h2>传统作用 / Traditional purpose</h2><p>${p.purposeZh}</p><p>${p.purposeEn}</p><h2>针对事物 / Associated concern</h2><p>${p.targetZh}</p><p>${p.targetEn}</p><div class="status">原始图样、权利状态、打印文件仍在核验。此项目目前不能购买。<br>Original image, rights and print files are under review. Not available for purchase yet.</div><p class="notice">传统用途描述反映民俗信仰，不代表经科学验证的效果。 Traditional purposes reflect customary beliefs, not scientifically established effects.</p></main><footer>© 2026 EASTERN TALISMAN ARCHIVE</footer>`;
    res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}); return res.end(html(p.nameEn+" | Eastern Talisman Archive",body));
  }
  if (url.pathname === "/" || url.pathname === "/index.html") { res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}); return res.end(home()); }
  const safe = url.pathname.replace(/^\/+/, "");
  if (!safe || safe.includes("..") || safe.includes("\\")) { res.writeHead(400); return res.end("Bad request"); }
  try {
    const data = await readFile(join(root, "public", safe));
    const extension = extname(safe);
    const cachedMedia = extension === ".mp4" || extension === ".webp";
    const headers = {
      "content-type": mime[extension] || "application/octet-stream",
      "cache-control": cachedMedia ? "public,max-age=86400" : "public,max-age=300",
      "x-content-type-options": "nosniff",
    };
    if (extension === ".mp4") return sendVideo(req, res, data, headers);
    res.writeHead(200, headers);
    return res.end(data);
  }
  catch { res.writeHead(404,{"content-type":"text/plain"}); return res.end("Not found"); }
};

http.createServer((req,res)=>{ Promise.resolve(api(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end("Internal server error");}); }).listen(port,"0.0.0.0",()=>console.log("Eastern Talisman Archive listening on",port));
