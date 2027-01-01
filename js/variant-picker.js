(function () {
  var picker = document.querySelector('[data-variant-picker]');
  if (!picker) return;
  var root = picker.closest('[data-product-id]') || document;

  function loadGalleryImages(gallery) {
    if (!gallery) return;
    var images = gallery.querySelectorAll('img.lazy[data-src]');
    Array.prototype.forEach.call(images, function (img) {
      if (!img.getAttribute('src')) img.setAttribute('src', img.getAttribute('data-src'));
      img.classList.add('loaded');
    });
  }

  function select(vid) {
    if (!vid) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-picker-select]'), function (btn) {
      var on = btn.getAttribute('data-picker-select') === vid;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-picker-panel]'), function (panel) {
      panel.classList.toggle('is-active', panel.getAttribute('data-picker-panel') === vid);
    });
    var activeGallery = null;
    Array.prototype.forEach.call(root.querySelectorAll('[data-picker-gallery]'), function (gallery) {
      var on = gallery.getAttribute('data-picker-gallery') === vid;
      gallery.classList.toggle('is-active', on);
      if (on) activeGallery = gallery;
    });
    loadGalleryImages(activeGallery);
  }

  Array.prototype.forEach.call(root.querySelectorAll('[data-picker-select]'), function (btn) {
    btn.addEventListener('click', function () {
      select(btn.getAttribute('data-picker-select'));
    });
  });

  var initial = picker.querySelector('[data-picker-select].is-selected');
  if (initial) select(initial.getAttribute('data-picker-select'));
})();
