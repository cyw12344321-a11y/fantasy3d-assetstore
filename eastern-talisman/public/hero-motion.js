const film = document.getElementById("archive-film");
const filmToggle = document.getElementById("archive-film-toggle");
const mobileFilm = window.matchMedia("(max-width: 760px)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function updateFilmToggle() {
  let english = "Play animation";
  let chinese = "播放动画";
  if (film.ended) {
    english = "Replay animation";
    chinese = "重播动画";
  } else if (!film.paused) {
    english = "Pause animation";
    chinese = "暂停动画";
  } else if (film.currentTime > 0) {
    english = "Resume animation";
    chinese = "继续播放动画";
  }
  filmToggle.dataset.en = english;
  filmToggle.dataset.zh = chinese;
  filmToggle.textContent = document.documentElement.lang.startsWith("zh") ? chinese : english;
}

async function playFilm() {
  if (film.error) film.load();
  if (film.ended) film.currentTime = 0;
  try {
    await film.play();
  } catch {
    updateFilmToggle();
  }
}

function selectFilm() {
  const source = mobileFilm.matches ? film.dataset.mobile : film.dataset.desktop;
  film.classList.remove("is-playing-film");
  film.preload = reducedMotion.matches ? "none" : "metadata";
  if (film.getAttribute("src") !== source) film.src = source;
  else if (reducedMotion.matches) film.load();
  if (!reducedMotion.matches) void playFilm();
  updateFilmToggle();
}

film.addEventListener("playing", () => {
  film.classList.add("is-playing-film");
  updateFilmToggle();
});
film.addEventListener("error", () => {
  film.classList.remove("is-playing-film");
  updateFilmToggle();
});
film.addEventListener("pause", updateFilmToggle);
film.addEventListener("ended", updateFilmToggle);
filmToggle.addEventListener("click", () => {
  if (film.paused || film.ended) void playFilm();
  else film.pause();
});
mobileFilm.addEventListener("change", selectFilm);
reducedMotion.addEventListener("change", selectFilm);

film.muted = true;
filmToggle.hidden = false;
selectFilm();
