// Fades each .reveal block in once it scrolls into view, so the page
// becomes available piece by piece instead of all at once. The .js class
// on <html> (set inline, in <head>, before this file ever loads) is the
// progressive-enhancement switch: without it .reveal has no hidden state
// at all, so a page where this script fails to run simply shows
// everything, instead of leaving content permanently invisible.
(function () {
  var targets = Array.prototype.slice.call(document.querySelectorAll(".reveal"));

  function revealAll() {
    targets.forEach(function (el) { el.classList.add("is-visible"); });
  }

  if (!("IntersectionObserver" in window)) {
    revealAll();
    return;
  }

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: "0px 0px -5% 0px" });

  targets.forEach(function (el) { observer.observe(el); });

  // Safety net: a fast scroll (a fling, the End key, a nav-link jump, or
  // landing on a URL with a #hash) can land past a block before the
  // browser ever samples it mid-transit, which would otherwise leave that
  // block stuck invisible forever since the observer only fires on an
  // actual intersection event. Anything whose top edge is already above
  // the bottom of the viewport has been seen (or skipped past) — reveal
  // it immediately rather than let it hide the rest of the page forever.
  var ticking = false;
  function catchUp() {
    ticking = false;
    var vh = window.innerHeight;
    targets.forEach(function (el) {
      if (!el.classList.contains("is-visible") && el.getBoundingClientRect().top < vh) {
        el.classList.add("is-visible");
        observer.unobserve(el);
      }
    });
  }
  function onScroll() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(catchUp);
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  catchUp(); // covers loading the page already scrolled, e.g. a deep link
})();
