const catalog = document.querySelector("#catalog");
const count = document.querySelector("#count");
const language = document.querySelector("#language");
const filters = document.querySelectorAll("[data-filter]");
let items = [];
let lang = "en";
let filter = "All";
let catalogReady = false;

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => entities[char]);

function renderCatalog() {
  if (!catalogReady) return;
  const rows = filter === "All" ? items : items.filter(item => item.category === filter);
  count.textContent = lang === "zh" ? rows.length + " 项候选" : rows.length + " reference entries";
  catalog.innerHTML = rows.map(item => {
    const chinese = lang === "zh";
    return `<article class="card"><div class="art"><span>${chinese ? "原始图样待核验" : "Original image under review"}</span></div>
      <div class="meta"><span>${escapeHtml(item.id)}</span><span>${chinese ? "核验中" : "Under review"}</span></div>
      <h3>${escapeHtml(chinese ? item.nameZh : item.nameEn)}<small>${escapeHtml(chinese ? item.nameEn : item.nameZh)}</small></h3>
      <p><b>${chinese ? "传统作用" : "Traditional purpose"}</b>${escapeHtml(chinese ? item.purposeZh : item.purposeEn)}</p>
      <p><b>${chinese ? "针对事物" : "Associated concern"}</b>${escapeHtml(chinese ? item.targetZh : item.targetEn)}</p>
      <a href="/designs/${encodeURIComponent(item.id)}">${chinese ? "查看详情 ↗" : "View details ↗"}</a></article>`;
  }).join("") || `<div class="loading">${lang === "zh" ? "暂无此分类条目" : "No entries in this category"}</div>`;
}

function applyLanguage() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.querySelectorAll("[data-en][data-zh]").forEach(element => {
    element.textContent = element.dataset[lang];
  });
  language.textContent = lang === "zh" ? "English" : "中文";
  renderCatalog();
}

if (language) {
  try {
    if (localStorage.getItem("archive-language") === "zh") lang = "zh";
  } catch {
    // Language switching still works when site storage is disabled.
  }
  applyLanguage();
  language.addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    try { localStorage.setItem("archive-language", lang); } catch {}
    applyLanguage();
  });
}

const checkout = document.querySelector("#edition-checkout");
const copyPayee = document.querySelector("#copy-payee");
if (copyPayee && navigator.clipboard?.writeText) {
  copyPayee.hidden = false;
  const copyAddress = async () => {
    const status = document.querySelector("#copy-result");
    try {
      await navigator.clipboard.writeText(document.querySelector("#payee-email").textContent);
      status.textContent = lang === "zh" ? "已复制" : "Copied";
    } catch {
      status.textContent = lang === "zh" ? "请选中上方邮箱手动复制" : "Select the email address to copy it.";
    }
  };
  copyPayee.addEventListener("click", copyAddress);
  document.querySelectorAll("[data-copy-payee]").forEach(link => link.addEventListener("click", copyAddress));
}
if (checkout) {
  fetch("/api/available-editions").then(response => {
    if (response.ok) return response.json();
  }).then(data => {
    if (data?.items?.some(item => item.id === "T-002")) {
      document.querySelector("#edition-status").hidden = true;
      checkout.hidden = false;
    }
  }).catch(() => {});
}

if (catalog && count) {
  filters.forEach(button => button.addEventListener("click", () => {
    filter = button.dataset.filter;
    filters.forEach(option => option.classList.toggle("selected", option === button));
    renderCatalog();
  }));
  fetch("/api/catalog").then(response => {
    if (!response.ok) throw new Error("Catalogue unavailable");
    return response.json();
  }).then(data => {
    items = data.items || [];
    catalogReady = true;
    renderCatalog();
  }).catch(() => {
    catalog.textContent = "目录暂时无法载入 / Catalogue unavailable";
  });
}
