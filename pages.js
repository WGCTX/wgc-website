/* Phone menu for the service, area, project, guide and company pages. */
(() => {
  const nav = document.querySelector(".nav"), btn = document.querySelector(".menu");
  btn?.addEventListener("click", () => btn.setAttribute("aria-expanded", nav.classList.toggle("open")));
})();
