/**
 * Checkout page: render the cart, collect Grow-required customer fields,
 * then POST to /api/checkout/ which creates a Green Invoice payment form.
 */
(function () {
  function init() {
    var form = document.getElementById('checkout-form');
    if (!form) return;

  var messageEl = document.getElementById('checkout-form-message');
  var installmentsNote = document.getElementById('checkout-installments-note');
  var linesEl = document.getElementById('checkout-lines');
  var emptyEl = document.getElementById('checkout-empty');
  var subtotalRow = document.getElementById('checkout-subtotal-row');
  var subtotalEl = document.getElementById('checkout-subtotal');
  var discountRow = document.getElementById('checkout-discount-row');
  var discountEl = document.getElementById('checkout-discount');
  var afterDiscountRow = document.getElementById('checkout-after-discount-row');
  var afterDiscountEl = document.getElementById('checkout-after-discount');
  var grandEl = document.getElementById('checkout-grand-total');
  var formSection = document.getElementById('checkout-form-section');
  var couponInput = document.getElementById('checkout-coupon-code');
  var couponApply = document.getElementById('checkout-coupon-apply');
  var couponClear = document.getElementById('checkout-coupon-clear');
  var couponMessage = document.getElementById('checkout-coupon-message');

  var appliedCoupon = null;

  var shippingConfig = { methods: {} };
  var shippingEl = document.getElementById('store-cart-shipping');
  if (shippingEl) {
    try {
      shippingConfig = JSON.parse(shippingEl.textContent);
    } catch (e) {
      /* keep defaults */
    }
  }

  function track(method, a, b, c) {
    if (!window.Analytics || typeof Analytics[method] !== 'function') return;
    Analytics[method](a, b, c);
  }

  /* Hebrew labels make the Mixpanel drop-off reports readable without a lookup. */
  var FIELD_LABELS = {
    firstName: 'שם פרטי',
    lastName: 'שם משפחה',
    phone: 'טלפון',
    email: 'אימייל',
    address: 'כתובת',
    city: 'עיר',
    zip: 'מיקוד',
    country: 'מדינה',
    shipping: 'משלוח',
    acceptTerms: 'אישור תקנון',
  };

  function fieldLabel(name) {
    return FIELD_LABELS[name] || name;
  }

  function invalidFields() {
    var seen = {};
    var names = [];
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.willValidate === false || el.validity.valid || seen[el.name]) return;
      seen[el.name] = true;
      names.push(fieldLabel(el.name));
    });
    return names;
  }

  function filledCount() {
    var seen = {};
    var filled = 0;
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || seen[el.name]) return;
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (!el.checked) return;
      } else if (!String(el.value || '').trim()) {
        return;
      }
      seen[el.name] = true;
      filled += 1;
    });
    return filled;
  }

  function escapeHtml(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function isSafePaymentUrl(url) {
    try {
      var parsed = new URL(url, window.location.origin);
      if (parsed.username || parsed.password) return false;
      var host = parsed.hostname.toLowerCase();
      var https = parsed.protocol === 'https:';
      var local = host === 'localhost' || host === '127.0.0.1';
      if (!https && !local) return false;
      if (host === window.location.hostname) {
        return parsed.pathname === '/thanks' || parsed.pathname === '/thanks/';
      }
      if (host === 'greeninvoice.co.il' || host.slice(-20) === '.greeninvoice.co.il') return https;
      if (host === 'morning.co' || host.slice(-11) === '.morning.co') return https;
      if (host === 'morning.dev' || host.slice(-12) === '.morning.dev') return https;
      if (host === 'meshulam.co.il' || host.slice(-15) === '.meshulam.co.il') return https;
      if (host === 'mrng.to' || host === 'pay.grow.link') return https;
      return false;
    } catch (e) {
      return false;
    }
  }

  function showMessage(text, type) {
    if (!messageEl) return;
    messageEl.textContent = text;
    messageEl.className = 'checkout-form__message checkout-form__message--' + type;
    messageEl.style.display = text ? 'block' : 'none';
    if (text) messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* Morning's payment form takes the actual number of installments, so the
     shopper picks the count here and we send it with the order. */
  var installmentsGroup = document.getElementById('checkout-installments-group');
  var installmentsSelect = document.getElementById('checkout-installments');

  function showInstallmentOptions(maxPayments) {
    var count = Number(maxPayments);
    if (!Number.isInteger(count) || count < 2) return;
    if (!installmentsGroup || !installmentsSelect) return;
    installmentsSelect.innerHTML = '';
    for (var i = 1; i <= count; i++) {
      var option = document.createElement('option');
      option.value = String(i);
      option.textContent = i === 1 ? 'תשלום אחד' : i + ' תשלומים';
      installmentsSelect.appendChild(option);
    }
    installmentsSelect.selectedIndex = 0;
    installmentsSelect.value = '1';
    installmentsGroup.hidden = false;
    if (installmentsNote) {
      installmentsNote.textContent =
        'אפשר לפרוס לעד ' + count + ' תשלומים, בכפוף לאישור חברת האשראי.';
      installmentsNote.hidden = false;
    }
  }

  function loadPaymentOptions() {
    fetch('/api/checkout/', { headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (body) {
        if (body) showInstallmentOptions(body.maxPayments);
      })
      .catch(function () {
        /* keep the picker hidden if checkout config is unavailable */
      });
  }

  function showCouponMessage(text, type) {
    if (!couponMessage) return;
    if (!text) {
      couponMessage.hidden = true;
      couponMessage.textContent = '';
      return;
    }
    couponMessage.hidden = false;
    couponMessage.textContent = text;
    couponMessage.className =
      'checkout-coupon__message checkout-coupon__message--' + (type || 'info');
  }

  function persistCoupon(coupon) {
    appliedCoupon = coupon;
    if (window.StoreCart) {
      if (coupon) StoreCart.saveCoupon(coupon);
      else StoreCart.clearCoupon();
    }
    if (couponClear) couponClear.hidden = !coupon;
    if (couponInput && coupon) couponInput.value = coupon.code;
  }

  function loadPersistedCoupon() {
    if (window.StoreCart && StoreCart.loadCoupon) {
      var saved = StoreCart.loadCoupon();
      if (saved && saved.code) {
        appliedCoupon = saved;
        if (couponInput) couponInput.value = saved.code;
        if (couponClear) couponClear.hidden = false;
      }
    }
  }

  function couponPayloadItems(items) {
    return items.map(function (item) {
      var row = { id: item.id, quantity: item.quantity };
      if (item.amount) row.amount = item.amount;
      if (item.variant) row.variant = item.variant;
      return row;
    });
  }

  function applyCouponCode(code, items) {
    var clean = String(code || '').trim();
    if (!clean) {
      showCouponMessage('יש להזין קוד קופון', 'error');
      return Promise.resolve(null);
    }
    showCouponMessage('בודקת…', 'info');
    var shipping = needsShipping(items) ? selectedShipping() : 'none';
    return fetch('/api/checkout/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'preview-coupon',
        code: clean,
        items: couponPayloadItems(items),
        shipping: shipping,
      }),
    })
      .then(function (res) {
        return res.text().then(function (text) {
          var body = {};
          if (text) {
            try {
              body = JSON.parse(text);
            } catch (e) {
              body = {};
            }
          }
          if (!res.ok || !body.ok) {
            throw new Error(body.error || 'קוד הקופון לא תקין');
          }
          return body;
        });
      })
      .then(function (body) {
        persistCoupon({ code: body.code, discount: body.discount });
        showCouponMessage('הוחל קוד ' + body.code + ' (−₪' + body.discount + ')', 'ok');
        renderSummary();
        return body;
      })
      .catch(function (err) {
        persistCoupon(null);
        showCouponMessage(err.message || 'קוד הקופון לא תקין', 'error');
        renderSummary();
        return null;
      });
  }

  function shippingCost(method, subtotal) {
    var methods = shippingConfig.methods || {};
    var row = methods[method];
    var fallbackPrice = method === 'registered' ? 25 : method === 'courier' ? 40 : 0;
    var fallbackUpgrade = method === 'courier' ? 15 : 0;
    return window.BinushkaShipping.cost(
      {
        price: row ? Number(row.price) || 0 : fallbackPrice,
        upgradeOverFree: row ? Number(row.upgradeOverFree) || 0 : fallbackUpgrade,
        freeOver: Number(shippingConfig.freeOver) || 0,
      },
      subtotal
    );
  }

  function selectedShipping() {
    var checked = form.querySelector('input[name="shipping"]:checked');
    return checked ? checked.value : 'courier';
  }

  /* Workshop places are not shipped, so a workshop-only order skips the picker. */
  function needsShipping(items) {
    return items.some(function (item) {
      return item.requiresShipping !== false;
    });
  }

  /* Pickup and workshop-only carts do not need a delivery address. */
  function requiresAddress(method) {
    return method !== 'pickup' && method !== 'none';
  }

  function syncAddressVisibility(shippingNeeded) {
    var wrap = document.getElementById('checkout-address-fields');
    if (!wrap) return;
    var method = shippingNeeded ? selectedShipping() : 'none';
    var need = requiresAddress(method);
    wrap.hidden = !need;
    ['address', 'city', 'country'].forEach(function (name) {
      var el = form.elements[name];
      if (!el) return;
      if (need) el.setAttribute('required', '');
      else el.removeAttribute('required');
    });
  }

  function syncShippingVisibility(items) {
    var shipping = needsShipping(items);
    var fieldset = document.getElementById('checkout-shipping');
    var note = document.getElementById('checkout-no-shipping');
    var reuseGroup = document.getElementById('checkout-reuse-carton-group');
    if (fieldset) {
      fieldset.hidden = !shipping;
      form.querySelectorAll('input[name="shipping"]').forEach(function (radio) {
        radio.disabled = !shipping;
      });
    }
    if (note) note.hidden = shipping;
    /* Reused carton only makes sense when something is being shipped. */
    if (reuseGroup) {
      reuseGroup.hidden = !shipping;
      if (!shipping) {
        var cartonCb = form.elements.reuseCarton;
        if (cartonCb) cartonCb.checked = false;
      }
    }
    syncAddressVisibility(shipping);
    return shipping;
  }

  function syncParticipantsVisibility(items) {
    var group = document.getElementById('checkout-participants-group');
    if (!group) return;
    group.hidden = !items.some(function (item) {
      return item.kind === 'workshop';
    });
  }

  function syncVoucherForVisibility(items) {
    var group = document.getElementById('checkout-voucher-for-group');
    if (!group) return;
    group.hidden = !items.some(function (item) {
      return item.id === 'voucher-gift';
    });
  }

  /** Scrunchie fabric note — only relevant when סקראנצ'יז are in the cart. */
  function syncVariantNoteVisibility(items) {
    var group = document.getElementById('checkout-variant-note-group');
    if (!group) return;
    group.hidden = !items.some(function (item) {
      return item.id === 'scrunchies';
    });
  }

  function renderSummary() {
    if (!window.StoreCart) return [];
    var items = StoreCart.items();
    var subtotal = StoreCart.subtotal();

    if (!items.length) {
      if (emptyEl) emptyEl.hidden = false;
      if (subtotalRow) subtotalRow.hidden = true;
      if (discountRow) discountRow.hidden = true;
      if (afterDiscountRow) afterDiscountRow.hidden = true;
      if (formSection) formSection.hidden = true;
      if (linesEl) linesEl.innerHTML = '';
      syncVariantNoteVisibility(items);
      syncParticipantsVisibility(items);
      syncVoucherForVisibility(items);
      return [];
    }

    if (emptyEl) emptyEl.hidden = true;
    if (subtotalRow) subtotalRow.hidden = false;
    if (formSection) formSection.hidden = false;
    if (subtotalEl) subtotalEl.textContent = '₪' + subtotal;

    if (linesEl) {
      linesEl.innerHTML = items
        .map(function (item) {
          var img = item.image
            ? '<img class="checkout-lines__thumb" src="' +
              escapeHtml(item.image) +
              '" alt="">'
            : '<span class="checkout-lines__thumb checkout-lines__thumb--empty" aria-hidden="true"></span>';
          return (
            '<li class="checkout-lines__item checkout-lines__item--product">' +
            img +
            '<span class="checkout-lines__info"><span class="checkout-lines__name">' +
            escapeHtml(item.name) +
            '</span><span class="checkout-lines__qty">× ' +
            escapeHtml(item.quantity) +
            '</span></span><span class="checkout-lines__price">₪' +
            escapeHtml(item.price * item.quantity) +
            '</span></li>'
          );
        })
        .join('');
    }

    syncVariantNoteVisibility(items);
    syncParticipantsVisibility(items);
    syncVoucherForVisibility(items);
    var shipping = syncShippingVisibility(items);
    var ship = shipping ? shippingCost(selectedShipping(), subtotal) : 0;
    var discount = appliedCoupon && appliedCoupon.discount ? Number(appliedCoupon.discount) : 0;
    if (discountRow) {
      discountRow.hidden = !(discount > 0);
      if (discountEl && discount > 0) discountEl.textContent = '−₪' + discount;
    }
    if (afterDiscountRow) {
      afterDiscountRow.hidden = !(discount > 0);
      if (afterDiscountEl && discount > 0) {
        afterDiscountEl.textContent = '₪' + Math.max(0, subtotal - discount);
      }
    }
    if (grandEl) grandEl.textContent = '₪' + Math.max(0, subtotal + ship - discount);
    return items;
  }

  var CUSTOMER_KEY = 'binushka-checkout-customer-v1';
  var CUSTOMER_FIELDS = [
    'firstName',
    'lastName',
    'phone',
    'email',
    'address',
    'city',
    'zip',
    'country',
    'shipping',
    'variantNote',
    'participantsNote',
    'voucherFor',
    'packAsGift',
    'giftMessage',
    'orderNote',
    'reuseCarton',
  ];

  function loadCustomer() {
    try {
      var raw = localStorage.getItem(CUSTOMER_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch (e) {
      return null;
    }
  }

  function fieldValue(name) {
    var el = form.elements[name];
    if (!el) return '';
    if (el.type === 'checkbox') return el.checked ? el.value || '1' : '';
    if (el.length && el[0] && el[0].type === 'radio') return el.value || '';
    return el.value || '';
  }

  function setFieldValue(name, value) {
    if (name === 'packAsGift') {
      var giftCb = form.elements.packAsGift;
      if (giftCb) giftCb.checked = Boolean(value);
      syncGiftMessageVisibility();
      return;
    }
    if (name === 'reuseCarton') {
      var cartonCb = form.elements.reuseCarton;
      if (cartonCb) cartonCb.checked = Boolean(value);
      return;
    }
    if (value == null || value === '') return;
    if (name === 'shipping' && ['pickup', 'registered', 'courier'].indexOf(String(value)) === -1) return;
    if (name === 'variantNote' || name === 'giftMessage' || name === 'participantsNote' || name === 'voucherFor') {
      value = String(value).slice(0, 200);
    }
    if (name === 'orderNote') {
      value = String(value).slice(0, 500);
    }
    var el = form.elements[name];
    if (!el) return;
    if (el.length && el[0] && el[0].type === 'radio') {
      var radios = form.querySelectorAll('input[name="' + name + '"]');
      for (var i = 0; i < radios.length; i++) {
        if (radios[i].value === value) radios[i].checked = true;
      }
      return;
    }
    el.value = String(value);
  }

  function syncGiftMessageVisibility() {
    var cb = form.elements.packAsGift;
    var group = document.getElementById('checkout-gift-message-group');
    if (!group || !cb) return;
    group.hidden = !cb.checked;
  }

  function saveCustomer() {
    var data = {};
    CUSTOMER_FIELDS.forEach(function (name) {
      data[name] = fieldValue(name);
    });
    try {
      localStorage.setItem(CUSTOMER_KEY, JSON.stringify(data));
    } catch (e) {
      /* private mode / quota */
    }
  }

  function restoreCustomer() {
    var data = loadCustomer();
    if (!data) return;
    CUSTOMER_FIELDS.forEach(function (name) {
      setFieldValue(name, data[name]);
    });
    syncGiftMessageVisibility();
  }

  restoreCustomer();
  syncGiftMessageVisibility();
  loadPersistedCoupon();
  /* Address visibility depends on restored shipping; renderSummary also syncs. */
  syncAddressVisibility(true);

  if (couponApply) {
    couponApply.addEventListener('click', function () {
      var items = renderSummary();
      applyCouponCode(couponInput && couponInput.value, items);
    });
  }
  if (couponClear) {
    couponClear.addEventListener('click', function () {
      persistCoupon(null);
      if (couponInput) couponInput.value = '';
      showCouponMessage('');
      renderSummary();
    });
  }
  if (couponInput) {
    couponInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (couponApply) couponApply.click();
      }
    });
  }

  /* Drop-off state: what the visitor reached before leaving the page. */
  var formStarted = false;
  var lastField = '';
  var submitted = false;
  var shippingReported = '';

  function noteField(el) {
    if (!el || !el.name || el.name === 'shipping') return;
    lastField = fieldLabel(el.name);
  }

  form.addEventListener('focusin', function (event) {
    noteField(event.target);
    if (formStarted) return;
    formStarted = true;
    track('track', 'checkout_form_start', {
      items_count: window.StoreCart ? StoreCart.items().length : 0,
    });
  });

  form.addEventListener('input', function (event) {
    noteField(event.target);
    saveCustomer();
  });
  form.addEventListener('change', function (event) {
    noteField(event.target);
    syncGiftMessageVisibility();
    saveCustomer();
    var items = renderSummary();
    if (event.target && event.target.name === 'shipping') {
      reportShipping(items, event.target.value);
      if (appliedCoupon && appliedCoupon.code) {
        applyCouponCode(appliedCoupon.code, items);
      }
    }
  });

  /* "Courier" is pre-selected, so a submit without a change still reports it. */
  function reportShipping(items, tier) {
    if (!tier || tier === shippingReported) return;
    shippingReported = tier;
    track('addShippingInfo', items, window.StoreCart ? StoreCart.subtotal() : 0, tier);
  }
  window.addEventListener('binushka:prices', renderSummary);

  /* Fires when someone leaves checkout without reaching the payment page. */
  window.addEventListener('pagehide', function () {
    if (submitted) return;
    var items = window.StoreCart ? StoreCart.items() : [];
    if (!items.length) return;
    track('track', 'checkout_abandoned', {
      currency: 'ILS',
      value: window.StoreCart ? StoreCart.subtotal() : 0,
      items_count: items.length,
      form_started: formStarted,
      fields_filled: filledCount(),
      last_field: lastField || 'none',
    });
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var items = renderSummary();
    if (!items.length) {
      showMessage('הסל ריק', 'error');
      track('track', 'checkout_error', { stage: 'validation', reason: 'empty_cart' });
      return;
    }
    if (!form.checkValidity()) {
      form.reportValidity();
      var missing = invalidFields();
      track('track', 'checkout_error', {
        stage: 'validation',
        reason: 'invalid_fields',
        invalid_fields: missing.join(', '),
        first_invalid_field: missing[0] || '',
      });
      return;
    }

    var data = Object.fromEntries(new FormData(form).entries());
    var subtotal = window.StoreCart ? StoreCart.subtotal() : 0;
    var shipping = needsShipping(items);
    var shippingMethod = shipping ? data.shipping : 'none';
    var ship = shipping ? shippingCost(shippingMethod, subtotal) : 0;
    var discount = appliedCoupon && appliedCoupon.discount ? Number(appliedCoupon.discount) : 0;
    var needAddress = requiresAddress(shippingMethod);
    var payload = {
      items: items.map(function (item) {
        var row = { id: item.id, quantity: item.quantity };
        if (item.amount) row.amount = item.amount;
        if (item.variant) row.variant = item.variant;
        return row;
      }),
      shipping: shippingMethod,
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      email: data.email,
      address: needAddress ? data.address : '',
      city: needAddress ? data.city : '',
      zip: needAddress ? data.zip || '' : '',
      country: needAddress ? data.country : data.country || 'IL',
    };
    if (installmentsSelect && installmentsGroup && !installmentsGroup.hidden) {
      payload.installments = Number(installmentsSelect.value) || 1;
    }
    if (appliedCoupon && appliedCoupon.code) payload.couponCode = appliedCoupon.code;
    else if (data.couponCode) payload.couponCode = String(data.couponCode).trim();
    var hasScrunchie = items.some(function (item) {
      return item.id === 'scrunchies';
    });
    var hasVoucher = items.some(function (item) {
      return item.id === 'voucher-gift';
    });
    if (hasScrunchie && data.variantNote) {
      payload.variantNote = String(data.variantNote).trim();
    }
    if (data.participantsNote) payload.participantsNote = String(data.participantsNote).trim();
    if (hasVoucher && data.voucherFor) {
      payload.voucherFor = String(data.voucherFor).trim().slice(0, 200);
    }
    if (data.packAsGift) {
      payload.packAsGift = true;
      if (data.giftMessage) payload.giftMessage = String(data.giftMessage).trim().slice(0, 200);
    }
    if (data.orderNote) payload.orderNote = String(data.orderNote).trim().slice(0, 500);
    if (data.reuseCarton) payload.reuseCarton = true;
    saveCustomer();
    submitted = true;
    reportShipping(items, shippingMethod);
    /* Mixpanel dedupes purchase by this ref ($insert_id), so it must stay stable. */
    var orderRef =
      'BNK-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    track('addPaymentInfo', items, Math.max(0, subtotal + ship - discount), 'grow');

    var submitBtn = form.querySelector('[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'מעבירה לתשלום…';
    }
    showMessage('', 'info');
    if (messageEl) messageEl.style.display = 'none';

    fetch('/api/checkout/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (res) {
        return res.text().then(function (text) {
          var body = {};
          if (text) {
            try {
              body = JSON.parse(text);
            } catch (e) {
              body = {};
            }
          }
          if (!res.ok || !body.url || !isSafePaymentUrl(body.url)) {
            throw new Error(body.error || 'לא הצלחנו לפתוח תשלום. נסי שוב.');
          }
          return body;
        });
      })
      .then(function (body) {
        try {
          sessionStorage.setItem(
            'binushka-last-order-v1',
            JSON.stringify({
              items: items,
              orderRef: orderRef,
              shipping: shippingMethod,
              shippingCost: ship,
              subtotal: subtotal,
              discount: discount,
              couponCode: (appliedCoupon && appliedCoupon.code) || '',
              total: Math.max(0, subtotal + ship - discount),
              email: data.email,
              packAsGift: Boolean(data.packAsGift),
              giftMessage: data.packAsGift && data.giftMessage
                ? String(data.giftMessage).trim().slice(0, 200)
                : '',
            })
          );
        } catch (e) {
          /* private mode / quota */
        }
        window.location.href = body.url;
      })
      .catch(function (err) {
        submitted = false;
        showMessage(err.message || 'לא הצלחנו לפתוח תשלום. נסי שוב.', 'error');
        track('track', 'checkout_error', {
          stage: 'payment',
          reason: 'payment_form_failed',
          error_message: String((err && err.message) || 'unknown').slice(0, 100),
          currency: 'ILS',
          value: Math.max(0, subtotal + ship - discount),
        });
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'המשך לתשלום מאובטח';
        }
      });
  });

    var initialItems = renderSummary();
    if (appliedCoupon && appliedCoupon.code && initialItems.length) {
      applyCouponCode(appliedCoupon.code, initialItems);
    }
    if (initialItems.length) {
      track('beginCheckout', initialItems, window.StoreCart ? StoreCart.subtotal() : 0);
      loadPaymentOptions();
    } else {
      track('track', 'checkout_error', { stage: 'arrival', reason: 'empty_cart' });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
