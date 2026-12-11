/* ==========================================================================
   Fuzuki Miki store — quick-buy modal, product page buy panel, filters, slider.
   Loaded ONLY by sections/fuzuki-header.liquid (Fuzuki Miki templates only).
   ========================================================================== */
(function () {
  'use strict';

  if (window.FuzukiStore) return;

  var STRINGS = { add: 'Add to bag', meta: '' };
  function loadStrings() {
    var el = document.getElementById('FuzukiStrings');
    if (!el) return;
    try {
      var data = JSON.parse(el.textContent);
      if (data.add) STRINGS.add = data.add;
      if (data.meta) STRINGS.meta = data.meta;
    } catch (e) {}
  }

  function money(cents) {
    try {
      if (window.theme && theme.Currency && theme.settings && theme.settings.moneyFormat) {
        return theme.Currency.formatMoney(cents, theme.settings.moneyFormat);
      }
    } catch (e) {}
    return '$' + (cents / 100).toFixed(2);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readJSON(el) {
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }

  function hasRealOptions(product) {
    return !(product.variants.length === 1 && /^default title$/i.test(product.variants[0].title));
  }

  /* ---------- Cart ---------- */
  function addToCart(variantId, quantity) {
    return fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: [{ id: Number(variantId), quantity: quantity || 1 }] })
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.description || data.message || 'Could not add to cart');
        return data;
      });
    });
  }

  function openCart() {
    if (document.getElementById('CartDrawer')) {
      document.dispatchEvent(new CustomEvent('cart:build'));
      document.dispatchEvent(new CustomEvent('cart:open'));
    } else {
      window.location.href = '/cart';
    }
  }

  /* ---------- Gallery (zoom + thumbnails) ---------- */
  function Gallery(root) {
    this.root = root;
    this.main = root.querySelector('[data-fz-gallery-main]');
    this.img = this.main && this.main.querySelector('img');
    if (!this.main || !this.img) return;

    var self = this;
    this.main.addEventListener('click', function (e) {
      self.main.classList.toggle('is-zoomed');
      self.pan(e);
    });
    this.main.addEventListener('mousemove', function (e) { self.pan(e); });
    this.main.addEventListener('mouseleave', function () { self.main.classList.remove('is-zoomed'); });

    root.querySelectorAll('[data-fz-thumb]').forEach(function (btn) {
      btn.addEventListener('click', function () { self.show(btn.getAttribute('data-fz-thumb')); });
    });
  }
  Gallery.prototype.pan = function (e) {
    if (!this.main.classList.contains('is-zoomed')) return;
    var r = this.main.getBoundingClientRect();
    var x = ((e.clientX - r.left) / r.width) * 100;
    var y = ((e.clientY - r.top) / r.height) * 100;
    this.img.style.transformOrigin = x + '% ' + y + '%';
  };
  Gallery.prototype.show = function (src) {
    if (!this.img || !src) return;
    this.main.classList.remove('is-zoomed');
    this.img.src = src;
    this.img.removeAttribute('srcset');
    this.root.querySelectorAll('[data-fz-thumb]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-fz-thumb') === src);
    });
  };

  /* ---------- Buy panel controller (modal + product page) ---------- */
  function BuyPanel(root, product, opts) {
    this.root = root;
    this.product = product;
    this.opts = opts || {};
    this.idInput = root.querySelector('[data-fz-variant-id]');
    this.priceEl = root.querySelector('[data-fz-price]');
    this.submit = root.querySelector('[data-fz-submit]');
    this.error = root.querySelector('[data-fz-error]');
    this.details = root.querySelector('[data-fz-details]');
    this.qty = root.querySelector('[data-fz-qty]');
    this.form = root.querySelector('[data-fz-form]');
    this.gallery = this.opts.gallery || null;

    var initial = null;
    var wanted = Number(this.opts.variantId);
    product.variants.forEach(function (v) { if (v.id === wanted) initial = v; });
    if (!initial) product.variants.forEach(function (v) { if (!initial && v.available) initial = v; });
    this.selected = (initial || product.variants[0]).options.slice();

    this.bind();
    this.update(true);
  }

  BuyPanel.prototype.bind = function () {
    var self = this;
    this.root.querySelectorAll('[data-fz-value]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-fz-index'));
        self.selected[idx] = btn.getAttribute('data-fz-value');
        self.update(false);
      });
    });

    this.root.querySelectorAll('[data-fz-qty-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var n = Math.max(1, (parseInt(self.qty.value, 10) || 1) + Number(btn.getAttribute('data-fz-qty-step')));
        self.qty.value = n;
      });
    });

    if (this.form) {
      this.form.addEventListener('submit', function (e) {
        e.preventDefault();
        self.add();
      });
    }
  };

  BuyPanel.prototype.current = function () {
    var sel = this.selected;
    var match = null;
    this.product.variants.forEach(function (v) {
      if (!match && v.options.every(function (o, i) { return o === sel[i]; })) match = v;
    });
    return match;
  };

  BuyPanel.prototype.update = function (isInitial) {
    var self = this;
    var variant = this.current();

    // Option buttons: active + unavailable state (given the other selections).
    this.root.querySelectorAll('[data-fz-value]').forEach(function (btn) {
      var idx = Number(btn.getAttribute('data-fz-index'));
      var val = btn.getAttribute('data-fz-value');
      var active = self.selected[idx] === val;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      var test = self.selected.slice();
      test[idx] = val;
      var ok = self.product.variants.some(function (v) {
        return v.available && v.options.every(function (o, i) { return o === test[i]; });
      });
      btn.classList.toggle('is-unavailable', !ok);
    });

    if (this.error) this.error.textContent = '';

    if (!variant) {
      if (this.priceEl) this.priceEl.innerHTML = '';
      this.setButton(false, 'Unavailable');
      return;
    }

    if (this.idInput) this.idInput.value = variant.id;
    if (this.priceEl) {
      var html = esc(money(variant.price));
      if (variant.compare_at_price && variant.compare_at_price > variant.price) {
        html += '<s>' + esc(money(variant.compare_at_price)) + '</s>';
      }
      this.priceEl.innerHTML = html;
    }
    this.setButton(variant.available, variant.available ? STRINGS.add : 'Sold out');

    if (this.details) {
      var base = this.details.getAttribute('data-fz-base');
      this.details.href = base + (base.indexOf('?') === -1 ? '?' : '&') + 'variant=' + variant.id;
    }

    if (!isInitial && variant.image && this.gallery) this.gallery.show(variant.image);

    if (this.opts.updateUrl && !isInitial && window.history && history.replaceState) {
      var url = new URL(window.location.href);
      url.searchParams.set('variant', variant.id);
      history.replaceState(null, '', url.toString());
    }
  };

  BuyPanel.prototype.setButton = function (enabled, label) {
    if (!this.submit) return;
    this.submit.disabled = !enabled;
    this.submit.textContent = label;
  };

  BuyPanel.prototype.add = function () {
    var self = this;
    var variant = this.current();
    if (!variant || !variant.available) return;
    var qty = this.qty ? Math.max(1, parseInt(this.qty.value, 10) || 1) : 1;

    this.setButton(false, 'Adding…');
    addToCart(variant.id, qty)
      .then(function () {
        self.setButton(true, STRINGS.add);
        if (self.opts.onAdded) self.opts.onAdded();
        openCart();
      })
      .catch(function (err) {
        self.setButton(true, STRINGS.add);
        if (self.error) self.error.textContent = err.message;
      });
  };

  /* ---------- Shared markup ---------- */
  function optionsHTML(product) {
    if (!hasRealOptions(product)) return '';
    return product.options.map(function (opt, i) {
      var values = [];
      product.variants.forEach(function (v) {
        if (values.indexOf(v.options[i]) === -1) values.push(v.options[i]);
      });
      return '<fieldset class="fz-buy__option">' +
        '<legend class="fz-buy__label">' + esc(opt) + '</legend>' +
        '<div class="fz-buy__values">' +
        values.map(function (val) {
          return '<button type="button" class="fz-buy__value" data-fz-value="' + esc(val) +
            '" data-fz-index="' + i + '" aria-pressed="false">' + esc(val) + '</button>';
        }).join('') +
        '</div></fieldset>';
    }).join('');
  }

  function galleryHTML(product) {
    var imgs = product.images || [];
    var main = imgs[0] || '';
    var thumbs = imgs.length > 1
      ? '<div class="fz-gallery__thumbs">' + imgs.map(function (src, i) {
          return '<button type="button" class="fz-gallery__thumb' + (i === 0 ? ' is-active' : '') +
            '" data-fz-thumb="' + esc(src) + '" aria-label="Show image ' + (i + 1) + '"><img src="' + esc(src) +
            '" alt="" loading="lazy"></button>';
        }).join('') + '</div>'
      : '';
    return '<div class="fz-gallery" data-fz-gallery>' +
      '<div class="fz-gallery__main" data-fz-gallery-main>' +
      (main ? '<img src="' + esc(main) + '" alt="' + esc(product.title) + '">' : '') +
      '<span class="fz-gallery__hint">Click to zoom</span></div>' + thumbs + '</div>';
  }

  /* ---------- Quick-buy modal ---------- */
  var modal = null;
  var lastTrigger = null;

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'fz fz-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = '<div class="fz-modal__panel" role="dialog" aria-modal="true" aria-labelledby="FuzukiModalTitle"></div>';
    document.body.appendChild(modal);

    modal.addEventListener('click', function (e) {
      if (e.target === modal || e.target.closest('[data-fz-close]')) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
    });
    return modal;
  }

  function openModal(product, trigger) {
    ensureModal();
    lastTrigger = trigger || null;
    var panel = modal.querySelector('.fz-modal__panel');
    var detailsUrl = product.details_url || product.url;

    panel.innerHTML =
      '<button type="button" class="fz-modal__close" data-fz-close aria-label="Close">&times;</button>' +
      galleryHTML(product) +
      '<form class="fz-modal__info" data-fz-form novalidate>' +
        '<div>' +
          (product.type ? '<span class="fz-buy__type">' + esc(product.type) + '</span>' : '') +
          '<h2 class="fz-buy__title" id="FuzukiModalTitle">' + esc(product.title) + '</h2>' +
          '<div class="fz-buy__price" data-fz-price></div>' +
        '</div>' +
        (product.description ? '<p class="fz-buy__desc">' + esc(product.description) + '</p>' : '') +
        optionsHTML(product) +
        '<input type="hidden" name="id" data-fz-variant-id>' +
        '<div class="fz-buy__row">' +
          '<div class="fz-qty"><button type="button" data-fz-qty-step="-1" aria-label="Decrease quantity">&minus;</button>' +
          '<input type="number" value="1" min="1" data-fz-qty aria-label="Quantity">' +
          '<button type="button" data-fz-qty-step="1" aria-label="Increase quantity">+</button></div>' +
          '<button type="submit" class="fz-btn fz-buy__submit" data-fz-submit>Add to bag</button>' +
        '</div>' +
        '<p class="fz-buy__error" data-fz-error role="alert"></p>' +
        '<div class="fz-buy__meta"><span>' + esc(STRINGS.meta) + '</span>' +
        '<a class="fz-buy__details" data-fz-details data-fz-base="' + esc(detailsUrl) + '" href="' + esc(detailsUrl) + '">View full details &rarr;</a></div>' +
      '</form>';

    var gallery = new Gallery(panel.querySelector('[data-fz-gallery]'));
    new BuyPanel(panel, product, { gallery: gallery, onAdded: closeModal });

    document.documentElement.classList.add('fz-scroll-lock');
    modal.setAttribute('aria-hidden', 'false');
    modal.classList.add('is-open');
    var close = panel.querySelector('[data-fz-close]');
    if (close) close.focus();
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('fz-scroll-lock');
    if (lastTrigger) lastTrigger.focus();
  }

  /* ---------- Init ---------- */
  function initCollection() {
    document.addEventListener('click', function (e) {
      var card = e.target.closest('[data-fz-quick]');
      if (!card) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // let new-tab clicks through
      var product = readJSON(document.getElementById(card.getAttribute('data-fz-quick')));
      if (!product) return; // fall back to the product page link
      e.preventDefault();
      openModal(product, card);
    });
  }

  function initProductPages() {
    document.querySelectorAll('[data-fz-product-page]').forEach(function (root) {
      var product = readJSON(root.querySelector('[data-fz-product-json]'));
      if (!product) return;
      var galleryRoot = root.querySelector('[data-fz-gallery]');
      var gallery = galleryRoot ? new Gallery(galleryRoot) : null;
      new BuyPanel(root, product, {
        gallery: gallery,
        variantId: root.getAttribute('data-fz-variant'),
        updateUrl: true
      });
    });
  }

  /* ---------- Product-type filter chips ---------- */
  function initFilters() {
    document.querySelectorAll('[data-fz-filters]').forEach(function (bar) {
      var grid = document.getElementById(bar.getAttribute('data-fz-filters'));
      if (!grid) return;
      bar.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-fz-filter]');
        if (!btn) return;
        var type = btn.getAttribute('data-fz-filter');
        bar.querySelectorAll('[data-fz-filter]').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        grid.querySelectorAll('[data-fz-type]').forEach(function (card) {
          card.classList.toggle('is-hidden', type !== '' && card.getAttribute('data-fz-type') !== type);
        });
        if (grid.scrollTo) grid.scrollTo({ left: 0, behavior: 'smooth' });
      });
    });
  }

  /* ---------- Slider arrows ---------- */
  function initSliders() {
    document.querySelectorAll('[data-fz-slider-nav]').forEach(function (nav) {
      var grid = document.getElementById(nav.getAttribute('data-fz-slider-nav'));
      if (!grid) return;
      nav.querySelectorAll('[data-fz-slide]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var dir = Number(btn.getAttribute('data-fz-slide'));
          grid.scrollBy({ left: dir * grid.clientWidth * 0.8, behavior: 'smooth' });
        });
      });
    });
  }

  function init() {
    loadStrings();
    initFilters();
    initSliders();
    initCollection();
    initProductPages();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.FuzukiStore = { openModal: openModal, closeModal: closeModal };
})();
