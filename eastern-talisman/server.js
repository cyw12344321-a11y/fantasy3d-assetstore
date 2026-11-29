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
<nav><a href="/collection-preview.html" data-en="Collection" data-zh="典藏">典藏</a><a href="/#about" data-en="About" data-zh="关于">关于</a><button id="language" type="button">English</button></nav></header>`;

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
  <p class="edition-feature"><a href="/designs/T-002" data-en="Wellbeing Talisman · preview the printable edition ↗" data-zh="安康符 · 查看可打印版本预览 ↗">安康符 · 查看可打印版本预览 ↗</a></p>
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

const wellbeingPreview = () => html("Wellbeing Talisman · 安康符 | Eastern Talisman Archive", `
${shell()}
<main class="detail wellbeing">
  <a class="wellbeing-back" href="/collection-preview.html" data-en="← Browse the collection" data-zh="← 浏览典藏">← 浏览典藏</a>
  <div class="wellbeing-intro">
    <figure class="wellbeing-art">
      <img src="/t-002-preview.webp" width="256" height="768" alt="黄纸上的朱砂红符纹与方印" fetchpriority="high">
      <figcaption data-en="AI-assisted contemporary design" data-zh="AI 辅助创作的当代设计">AI 辅助创作的当代设计</figcaption>
    </figure>
    <div>
      <p class="eyebrow" data-en="T-002 · EDITION PREVIEW" data-zh="T-002 · 版本预览">T-002 · 版本预览</p>
      <h1 data-en="Wellbeing Talisman" data-zh="安康符">安康符</h1>
      <p class="wellbeing-wish" data-en="By brush and seal, may you be well." data-zh="朱笔落，方印成，愿君安康。">朱笔落，方印成，愿君安康。</p>
      <p data-en="A red-and-gold design for sharing a wish for health and peace. The square seal reads an kang, a Chinese wish for wellbeing." data-zh="朱砂红与纸黄相衬，方印写着「安康」，适合送给想念的人，表达平安与健康的祝愿。">朱砂红与纸黄相衬，方印写着「安康」，适合送给想念的人，表达平安与健康的祝愿。</p>
    </div>
  </div>
  <section class="wellbeing-details">
    <div>
      <h2 data-en="What the edition includes" data-zh="版本内容">版本内容</h2>
      <p data-en="One A4 PDF with the artwork, trim marks and an English display guide. Print in colour, keep the full sheet or trim the design to slip into a card." data-zh="一张 A4 可打印 PDF，内含符面、裁切标记与英文说明。彩色打印后可保留整页，也可以裁下符面夹入问候卡。">一张 A4 可打印 PDF，内含符面、裁切标记与英文说明。彩色打印后可保留整页，也可以裁下符面夹入问候卡。</p>
    </div>
    <div>
      <h2 data-en="Price and availability" data-zh="售价与开售状态">售价与开售状态</h2>
      <p class="wellbeing-price">US$9.90 <span data-en="per digital PDF" data-zh="每件数字 PDF">每件数字 PDF</span></p>
      <p id="edition-status" data-en="Orders have not opened." data-zh="尚未开放下单。">尚未开放下单。</p>
      <a id="edition-checkout" href="/editions/T-002" data-en="Order the printable PDF" data-zh="购买可打印 PDF" hidden>购买可打印 PDF</a>
    </div>
  </section>
  <section class="wellbeing-source">
    <h2 data-en="Historical reference" data-zh="古籍参照">古籍参照</h2>
    <p data-en="The Wanfa guizong records an upper-body talisman under the heading 治上部諸病靈符. The Waseda copy is a reference for the historical context. The edition expresses a traditional wish for wellbeing and has no medical use." data-zh="《万法归宗》记载了题为「治上部諸病靈符」的符式。早稻田大学馆藏用于理解古籍中的语境。这个版本表达安康祝愿，没有医疗用途。">《万法归宗》记载了题为「治上部諸病靈符」的符式。早稻田大学馆藏用于理解古籍中的语境。这个版本表达安康祝愿，没有医疗用途。</p>
    <a href="https://www.wul.waseda.ac.jp/kotenseki/html/bunko19/bunko19_f0293/index.html" data-en="View the Waseda University Library record ↗" data-zh="查看早稻田大学图书馆馆藏记录 ↗">查看早稻田大学图书馆馆藏记录 ↗</a>
  </section>
</main>
<footer>© 2026 EASTERN TALISMAN ARCHIVE</footer>`,
"<link rel=\"stylesheet\" href=\"/edition-preview.css\">");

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
    if (id === "T-002") {
      res.writeHead(200, {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"});
      return res.end(wellbeingPreview());
    }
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
