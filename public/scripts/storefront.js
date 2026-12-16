(function () {
  const apiUrl = ['localhost', '127.0.0.1'].includes(location.hostname)
    ? 'http://localhost:8081'
    : 'https://api.unicornextermination.info';
  const stripeKey = (window.STOREFRONT_CONFIG && window.STOREFRONT_CONFIG.stripePublishableKey) || '';
  const placeholder = '/images/shop.png';

  function escapeHtml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function country() {
    const saved = localStorage.getItem('shipping_country');
    return saved && /^[A-Z]{2}$/.test(saved) ? saved : 'US';
  }

  function initCountry(onChange) {
    const form = document.getElementById('shipping-country-form');
    const input = document.getElementById('shipping-country');
    input.value = country();
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = input.value.trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(value)) {
        input.setCustomValidity(window.i18n.t('store_country_invalid'));
        input.reportValidity();
        return;
      }
      input.setCustomValidity('');
      input.value = value;
      if (value !== country()) {
        localStorage.setItem('shipping_country', value);
        onChange();
      }
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
  }

  async function fetchProducts(id) {
    const params = new URLSearchParams({
      lang: window.i18n.getLocale(),
      country: country()
    });
    const path = id === undefined ? '/store/products' : '/store/products/' + encodeURIComponent(id);
    const response = await fetch(apiUrl + path + '?' + params);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || window.i18n.t(id === undefined ? 'err_load_products' : 'err_load_product'));
    return id === undefined ? data.products : data.product;
  }

  function hasPrice(product) {
    return Number.isSafeInteger(product.amount_minor) && product.amount_minor >= 0 &&
      typeof product.currency === 'string' && /^[A-Z]{3}$/.test(product.currency);
  }

  function formatMoney(amount, currency) {
    const formatter = new Intl.NumberFormat(window.i18n.getLocale(), { style: 'currency', currency });
    const exponent = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(amount / Math.pow(10, exponent));
  }

  function price(product) {
    return hasPrice(product) ? formatMoney(product.amount_minor, product.currency) : window.i18n.t('store_price_unavailable');
  }

  function image(product) {
    return (product.images && product.images[0] && product.images[0].image_url) || product.image_url || placeholder;
  }

  function cart() {
    return JSON.parse(localStorage.getItem('shopping_cart') || '[]');
  }

  const LOW_STOCK = 5;

  // Missing stock fields (older API) are treated as available with no cap.
  function stockInfo(product) {
    const raw = [product.stock_quantity, product.stock].find(value => typeof value === 'number' && Number.isFinite(value));
    const quantity = raw === undefined ? null : Math.max(0, Math.floor(raw));
    const flag = [product.in_stock, product.available].find(value => typeof value === 'boolean');
    const available = flag !== undefined ? flag && (quantity === null || quantity > 0) : (quantity === null || quantity > 0);
    return {
      available,
      max: !available ? 0 : quantity === null ? Infinity : quantity,
      low: available && quantity !== null && quantity <= LOW_STOCK,
      quantity
    };
  }

  function stockText(product) {
    const stock = stockInfo(product);
    const t = (key, params) => window.i18n.t(key, params);
    if (!stock.available) return t('shop_sold_out');
    return stock.low ? t('shop_low_stock', { count: stock.quantity }) : t('shop_in_stock');
  }

  function cartQuantity(productId) {
    const existing = cart().find(item => String(item.product_id) === String(productId));
    return existing ? existing.quantity : 0;
  }

  function saveCart(items) {
    localStorage.setItem('shopping_cart', JSON.stringify(items));
  }

  // Adds up to the remaining stock; returns the number actually added (0 if the cart already holds all of it).
  function addToCart(product, quantity) {
    const items = cart();
    const existing = items.find(item => String(item.product_id) === String(product.id));
    const room = stockInfo(product).max - (existing ? existing.quantity : 0);
    const added = Math.min(quantity, room);
    if (!(added > 0)) return 0;
    if (existing) existing.quantity += added;
    else items.push({ product_id: product.id, quantity: added });
    saveCart(items);
    location.href = '/cart.html';
    return added;
  }

  // Clamps cart lines to current stock and drops sold-out ones; returns what changed.
  function reconcileCart(products) {
    const adjustments = [];
    const kept = [];
    cart().forEach(item => {
      const product = products.find(candidate => String(candidate.id) === String(item.product_id));
      if (!product) { kept.push(item); return; }
      const stock = stockInfo(product);
      const name = product.name || window.i18n.t('store_product_unavailable');
      if (!stock.available) adjustments.push({ name, removed: true, count: 0 });
      else if (item.quantity > stock.max) {
        kept.push(Object.assign({}, item, { quantity: stock.max }));
        adjustments.push({ name, removed: false, count: stock.max });
      } else kept.push(item);
    });
    if (adjustments.length) saveCart(kept);
    return adjustments;
  }

  function adjustmentMessage(adjustment) {
    return window.i18n.t(adjustment.removed ? 'cart_stock_removed' : 'cart_stock_reduced', { name: adjustment.name, count: adjustment.count });
  }

  function updateCartCount() {
    document.getElementById('cart-count').textContent = cart().reduce((total, item) => total + item.quantity, 0);
  }

  window.storefront = { apiUrl, stripeKey, escapeHtml, initCountry, fetchProducts, hasPrice, formatMoney, price, image, cart, saveCart, cartQuantity, stockInfo, stockText, addToCart, reconcileCart, adjustmentMessage, updateCartCount };
})();
