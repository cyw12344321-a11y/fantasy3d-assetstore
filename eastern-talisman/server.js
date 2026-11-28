import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 10000);
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".webp":"image/webp", ".mp4":"video/mp4" };

const html = (title, body) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111614"><meta name="description" content="A considered bilingual digital collection of traditional Eastern talisman imagery and printable editions.">
<meta property="og:title" content="The Eastern Talisman Archive | 东方符藏"><meta property="og:description" content="Traditional imagery, carefully presented.">
<title>${title}</title><link rel="stylesheet" href="/style.css"></head><body>${body}<script src="/app.js" defer></script></body></html>`;

const shell = (active="") => `
<header class="nav"><a class="brand" href="/"><span class="seal">東</span><span><b>東方符藏</b><small>THE EASTERN TALISMAN ARCHIVE</small></span></a>
<nav><a href="/#collection">典藏 / Collection</a><a href="/#about">关于 / About</a><button id="language" type="button">EN / 中文</button></nav></header>`;

const home = () => html("东方符藏 | The Eastern Talisman Archive", `
${shell()}
<main>
<section class="hero">
<div class="scroll-scene"><div class="moon"></div><div class="scroll"><div class="roller"></div><div class="paper"><div class="inkline one"></div><div class="inkline two"></div><div class="redseal">東</div></div><div class="roller bottom"></div></div></div>
<div class="hero-copy"><p class="eyebrow">THE EASTERN TALISMAN ARCHIVE</p><h1 data-en="A quieter kind of archive" data-zh="东方符箓的数字典藏">东方符箓的数字典藏</h1><p data-en="A considered digital collection of traditional talisman imagery, presented with clarity and care." data-zh="以清晰、克制的方式，呈现传统符箓图样及其民俗用途。">以清晰、克制的方式，呈现传统符箓图样及其民俗用途。</p><a class="cta" href="#collection" data-en="Enter the archive ↗" data-zh="进入典藏 ↗">进入典藏 ↗</a><a class="cta preview-link" href="/collection-preview.html" data-en="English collection preview" data-zh="English collection preview">English collection preview</a></div>
<div class="hero-foot"><span>01 / THE COLLECTION</span><span>SCROLL TO EXPLORE</span></div>
</section>
<section id="about" class="intro"><p class="eyebrow">IMAGE · MEANING · DIGITAL EDITION</p><h2 data-en="Every mark has a context." data-zh="每一张图样，都有它的传统语境。">每一张图样，都有它的传统语境。</h2><p data-en="Each design is presented individually, with its name, customary purpose and associated concern. Bilingual editions are prepared for viewing, collecting and home printing." data-zh="每张图样独立展示名称、传统作用与对应事物，并以中英文整理，供浏览、收藏与自行打印。">每张图样独立展示名称、传统作用与对应事物，并以中英文整理，供浏览、收藏与自行打印。</p></section>
<section id="collection" class="collection"><div class="section-top"><div><p class="eyebrow">THE DIGITAL CABINET</p><h2 data-en="The collection" data-zh="符箓典藏">符箓典藏</h2></div><span id="count">目录核验中 / INDEX REVIEW</span></div>
<div class="filters"><button data-filter="All" class="selected">全部 / All</button><button data-filter="Protection">护佑 / Protection</button><button data-filter="Wellbeing">安康 / Wellbeing</button><button data-filter="Ritual">仪式 / Ritual</button><button data-filter="Communication">和合 / Harmony</button><button data-filter="Symbolic">象征 / Symbolic</button></div>
<div id="catalog" class="grid"><div class="loading">正在载入典藏目录…</div></div>
<p class="notice" data-en="Traditional-purpose descriptions reflect customary beliefs and do not imply scientifically established effects. No item is offered for sale until its original image, wording, rights and print file have been verified." data-zh="传统作用描述反映民俗信仰，不代表经科学验证的效果。原始图样、文字、权利和打印文件完成核验前，不开放销售。">传统作用描述反映民俗信仰，不代表经科学验证的效果。原始图样、文字、权利和打印文件完成核验前，不开放销售。</p></section>
<section class="steps"><p class="eyebrow">DIGITAL EDITIONS</p><h2 data-en="Browse. Understand. Print." data-zh="浏览。了解。自行打印。">浏览。了解。自行打印。</h2><div class="stepgrid"><article><i>01</i><h3>选择图样 / Choose</h3><p>查看名称、传统作用和针对事物。</p></article><article><i>02</i><h3>获取电子版 / Download</h3><p>核验完成后开放高清 PDF 与图像下载。</p></article><article><i>03</i><h3>自行打印 / Print</h3><p>提供纸张尺寸及打印说明，不邮寄实体商品。</p></article></div></section>
</main><footer><a class="brand" href="/"><span class="seal">東</span><span><b>東方符藏</b><small>THE EASTERN TALISMAN ARCHIVE</small></span></a><span>© 2026 EASTERN TALISMAN ARCHIVE</span><span>Digital editions only</span></footer>`);

const products = JSON.parse(await readFile(join(root,"catalog.json"),"utf8"));

const api = async (req,res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/healthz") { res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"}); return res.end(JSON.stringify({ok:true,service:"eastern-talisman-archive"})); }
  if (url.pathname === "/api/catalog") { res.writeHead(200,{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=60"}); return res.end(JSON.stringify({items:products,total:products.length,saleable:0})); }
  if (url.pathname === "/api/checkout" && req.method === "POST") { res.writeHead(503,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}); return res.end(JSON.stringify({error:"Checkout is not open yet. Verified original images, print files and merchant payment configuration are required."})); }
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
  try { const data=await readFile(join(root,"public",safe)); res.writeHead(200,{"content-type":mime[extname(safe)]||"application/octet-stream","cache-control":safe.endsWith(".mp4")||safe.endsWith(".webp")?"public,max-age=86400":"public,max-age=300","x-content-type-options":"nosniff"}); return res.end(data); }
  catch { res.writeHead(404,{"content-type":"text/plain"}); return res.end("Not found"); }
};

http.createServer((req,res)=>{ Promise.resolve(api(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end("Internal server error");}); }).listen(port,"0.0.0.0",()=>console.log("Eastern Talisman Archive listening on",port));
