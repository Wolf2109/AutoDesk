/*
 * AutoDesk – pomoćni deo za animacije. Ne dira podatke ni logiku aplikacije:
 *  1) senka zaglavlja kada se sadržaj skroluje ispod njega,
 *  2) blagi talas pri dodiru dugmeta (samo kada kretanje nije smanjeno i uređaj nije slab),
 *  3) pauziranje beskonačnih animacija dok je aplikacija u pozadini.
 */
(() => {
    'use strict';
    const root = document.documentElement;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');

    // 1) Senka zaglavlja
    const header = document.querySelector('header');
    let stuck = false, queued = false;
    const onScroll = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            const now = (window.scrollY || document.documentElement.scrollTop || 0) > 4;
            if (now !== stuck) { stuck = now; header?.classList.toggle('ad-stuck', now); }
        });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // 3) Pozadina
    const syncHidden = () => root.classList.toggle('ad-hidden', document.hidden);
    document.addEventListener('visibilitychange', syncHidden);
    syncHidden();

    // 2) Talas na dugmadima
    const SELECTOR = 'button.primary, button.secondary, button.danger, button.ghost';
    document.addEventListener('pointerdown', e => {
        if (e.button > 0 || reduce.matches || root.classList.contains('ad-lite')) return;
        const btn = e.target.closest && e.target.closest(SELECTOR);
        if (!btn || btn.disabled || btn.closest('.fuQrModal')) return;
        const r = btn.getBoundingClientRect();
        if (r.width < 28 || r.height < 28) return;

        const size = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
        const dot = document.createElement('span');
        dot.className = 'ad-ripple';
        dot.setAttribute('aria-hidden', 'true');
        dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;

        // Privremeno: dugme mora da bude ishodište i da odseca talas; posle se vraća kako je bilo.
        if (!btn._adRipples) {
            btn._adRipples = 0;
            btn._adPrev = { position: btn.style.position, overflow: btn.style.overflow };
            if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
            btn.style.overflow = 'hidden';
        }
        btn._adRipples++;
        btn.appendChild(dot);

        const done = () => {
            dot.remove();
            if (!btn._adPrev) return;
            if (--btn._adRipples <= 0) {
                btn.style.position = btn._adPrev.position;
                btn.style.overflow = btn._adPrev.overflow;
                btn._adRipples = 0; btn._adPrev = null;
                if (!btn.getAttribute('style')) btn.removeAttribute('style');
            }
        };
        const anim = dot.animate(
            [{ transform: 'scale(0)', opacity: .2 }, { transform: 'scale(1)', opacity: 0 }],
            { duration: 560, easing: 'cubic-bezier(.2,.7,.2,1)' }
        );
        anim.onfinish = anim.oncancel = done;
    }, { passive: true });
})();
