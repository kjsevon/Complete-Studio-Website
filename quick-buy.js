// Leave Shopify's native cart and quantity controls available for larger orders.
window.completeQuickBuy = function (client) {
  const capId = 'gid://shopify/ProductVariant/42140413722697';

  const checkoutHost = 'checkout.completestudio.com';
  const checkoutOrigins = new Set(['https://' + checkoutHost, 'https://d3h61q-sk.myshopify.com']);

  function afterRender(product) {
    const root = product.node;
    const cart = root?.querySelector?.('button.shopify-buy__btn');
    if (!cart || cart.disabled || root.querySelector('.complete-buy') ||
        product.selectedVariant?.id !== capId || typeof client.checkout?.create !== 'function') return;

    const doc = cart.ownerDocument;
    if (!doc.getElementById('complete-actions')) {
      const style = doc.createElement('style');
      style.id = 'complete-actions';
      style.textContent = `
        .complete-buy {
          display: block; margin: 0 auto; width: min(100%, 210px); min-height: 48px;
          background: #fff; color: #000; border: none; border-radius: 999px;
          font: 500 16px Jost, sans-serif; letter-spacing: .08em; cursor: pointer;
        }
        .complete-buy:hover { background: #eaeaea; }
        .complete-buy:focus-visible, .complete-buy + button:focus-visible {
          outline: 2px solid white; outline-offset: 2px;
        }
        .complete-buy + button.shopify-buy__btn {
          display: block; margin: 3px auto 0; padding: 12px 22px; min-height: 44px;
          color: #ddd; background: transparent; font-size: 14px; letter-spacing: .05em;
        }
        .complete-buy + button.shopify-buy__btn:hover { color: #fff; text-decoration: underline; }
      `;
      doc.head.append(style);
    }
    const buy = doc.createElement('button');
    buy.type = 'button';
    buy.className = 'complete-buy';
    buy.textContent = 'Buy now';
    cart.before(buy);

    // A standalone checkout leaves the shopper's existing cart intact.
    async function startCheckout() {
      if (buy.disabled || cart.disabled || product.selectedVariant?.id !== capId) return;
      buy.disabled = true;
      buy.textContent = 'Opening checkout…';
      try {
        const checkout = await client.checkout.create({
          lineItems: [{ variantId: capId, quantity: 1 }]
        });
        const url = new URL(checkout.webUrl);
        if (!checkoutOrigins.has(url.origin) || url.username || url.password || !checkout.lineItems?.length) {
          throw new Error('Checkout unavailable');
        }
        // Shopify can return the store's original domain. Preserve the checkout path and cart key.
        url.hostname = checkoutHost;
        url.searchParams.set('channel', 'buy_button');
        window.addEventListener('pagehide', () => {
          buy.disabled = false;
          buy.textContent = 'Buy now';
        }, { once: true });
        window.location.assign(url.href);
      } catch {
        // The standard Shopify cart can still be used if quick checkout fails.
        buy.hidden = true;
        buy.style.display = 'none';
        const hint = doc.createElement('p');
        hint.setAttribute('role', 'status');
        hint.style.cssText = 'color:white;font:14px/1.4 sans-serif;';
        hint.textContent = 'Please use Add to cart to check out.';
        cart.before(hint);
      }
    }
    buy.addEventListener('click', startCheckout);

    // Strip the shortcut before navigating so Back returns to the store.
    const page = new URL(window.location.href);
    if (page.pathname === '/shop' && page.searchParams.get('buy') === 'cap') {
      page.searchParams.delete('buy');
      window.history.replaceState(window.history.state, '', page.href);
      startCheckout();
    }
  }
  return { afterRender };
};
