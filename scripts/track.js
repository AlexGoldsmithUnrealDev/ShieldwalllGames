/*
 * track.js — website analytics for brothervitus.co.uk and shieldwallgames.co.uk.
 *
 * Spec: docs/specs/website-analytics.md in the Vitus app repository. The event
 * shape MUST MATCH workers/analytics/webEventSchema.mts there. The same file is
 * used on both sites: keep the two copies identical.
 *
 * Layer 1 (every visitor): stores nothing on the device, and events carry no
 * visit ID. Layer 2 (after "Accept all", never with Global Privacy Control):
 * events also carry a visit ID (session storage, ends after 30 minutes without
 * activity), a returning-visitor ID (local storage, 12 months) and a sequence
 * number. Withdrawing consent deletes both IDs at once.
 *
 * Never sent: anything typed into a form, query parameters other than ref and
 * the utm_ campaign tags, the full address of another site.
 *
 * Load it with defer BEFORE consent.js, which tells it the visitor's choice
 * through the "sw-consent" event.
 */
(function () {
    'use strict';

    // Off on the public sites until the legal pages describe it (spec "Order of
    // work", step 5). The local previews always send to the test collector.
    var LIVE = false;

    var SITES = {
        'brothervitus.co.uk': 'brothervitus', 'www.brothervitus.co.uk': 'brothervitus',
        'shieldwallgames.co.uk': 'shieldwall', 'www.shieldwallgames.co.uk': 'shieldwall'
    };
    var PREVIEWS = { '127.0.0.1:8765': 'shieldwall', '127.0.0.1:8766': 'brothervitus' };

    var site = PREVIEWS[location.host];
    var url = 'https://test-analytics.brothervitus.co.uk/e';
    if (!site) {
        site = LIVE && location.protocol === 'https:' && SITES[location.hostname];
        url = 'https://analytics.brothervitus.co.uk/e';
    }
    if (!site || !navigator.sendBeacon || !window.JSON || !window.URL || !document.addEventListener) return;

    var VISIT_KEY = 'sw-visit';          // session storage, layer 2 only
    var RETURN_KEY = 'sw-returning';     // local storage, layer 2 only
    var VISIT_IDLE_MS = 30 * 60 * 1000;
    var RETURN_MS = 365 * 24 * 60 * 60 * 1000;
    var gpc = navigator.globalPrivacyControl === true;

    var queue = [];
    var human = false;
    var allow = false;                   // layer 2 allowed right now
    var opened = Date.now();

    /* ---------- Cleaning ---------- */

    function cut(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }

    function cleanPath(p) {
        p = String(p || '/').replace(/[^A-Za-z0-9._~%\/+-]/g, function (c) {
            var e = encodeURIComponent(c);
            return e !== c ? e : '%' + c.charCodeAt(0).toString(16).toUpperCase();
        });
        return p.slice(0, 200).replace(/%[0-9A-Fa-f]?$/, '') || '/';
    }

    // Lowercase key for ui controls and form names: must start with a letter or digit.
    function slug(s, n) { return cut(s, 200).toLowerCase().replace(/[^a-z0-9_:-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '').slice(0, n); }

    // The page's ref label and campaign tags travel on every event of this page.
    var tags = {};
    (function () {
        var q = new URLSearchParams(location.search);
        var ref = (q.get('ref') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
        if (ref) tags.ref = ref;
        ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
            var v = q.get(k);
            if (v && /^[A-Za-z0-9 ._+-]{1,64}$/.test(v)) tags[k] = v;
        });
    })();

    // The # part, only when it names a section or element on this page.
    function anchor() {
        var h = location.hash.slice(1);
        return /^[a-z0-9_-]{1,100}$/.test(h) && document.getElementById(h) ? h : '';
    }

    /* ---------- Layer 2 IDs (only with consent) ---------- */

    function randomId() {
        var c = window.crypto;
        if (!c || !c.getRandomValues) return '';
        var b = c.getRandomValues(new Uint8Array(16)), s = '';
        for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function ids() {
        if (!allow) return null;
        try {
            var now = Date.now(), fresh = false;
            var v = JSON.parse(sessionStorage.getItem(VISIT_KEY) || 'null');
            if (!v || !v.id || now - v.last > VISIT_IDLE_MS) { v = { id: randomId(), seq: 0 }; fresh = true; }
            var r = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null');
            if (!r || !r.id || now - r.at > RETURN_MS) {
                r = { id: randomId(), at: now };
                if (!r.id) return null;
                localStorage.setItem(RETURN_KEY, JSON.stringify(r));
            }
            if (!v.id) return null;
            var seq = Math.min(v.seq || 0, 100000);
            v.seq = seq + 1;
            v.last = now;
            sessionStorage.setItem(VISIT_KEY, JSON.stringify(v));
            return { visit_id: v.id, returning_id: r.id, seq: seq, fresh: fresh };
        } catch (e) {
            return null;
        }
    }

    function clearIds() {
        try { sessionStorage.removeItem(VISIT_KEY); } catch (e) { /* storage blocked */ }
        try { localStorage.removeItem(RETURN_KEY); } catch (e) { /* storage blocked */ }
    }

    /* ---------- Events and sending ---------- */

    function ev(type, fields) {
        var e = { type: type, layer: 1, path: cleanPath(location.pathname), ts: Date.now() }, k;
        var a = anchor();
        if (a) e.anchor = a;
        for (k in tags) e[k] = tags[k];
        for (k in fields) if (fields[k] !== undefined && fields[k] !== '') e[k] = fields[k];
        var id = ids();
        if (id) {
            e.layer = 2;
            e.visit_id = id.visit_id;
            e.returning_id = id.returning_id;
            e.seq = id.seq;
            if (type === 'pageview') e.is_entry = id.fresh;
        }
        queue.push(e);
        if (queue.length >= 50) flush();
    }

    function bytes(s) { return new Blob([s]).size; }

    // Nothing leaves the page before a human signal: the collector drops such batches as bots.
    function flush() {
        if (!human || !queue.length) return;
        var rest = queue.splice(0, queue.length);
        while (rest.length) {
            var n = Math.min(50, rest.length), body;
            for (;;) {
                body = JSON.stringify({ v: 1, site: site, h: true, w: Math.round(window.innerWidth), events: rest.slice(0, n) });
                if (n === 1 || bytes(body) <= 16384) break;
                n = Math.ceil(n / 2);
            }
            if (bytes(body) <= 16384) {
                try { navigator.sendBeacon(url, body); } catch (e) { /* blocked: drop */ }
            }
            rest = rest.slice(n);
        }
    }
    setInterval(flush, 8000);

    var SIGNALS = ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'];
    function onHuman(e) {
        // Browsers send still "moves" when the page changes under a resting pointer: not a person.
        if (e && e.type === 'pointermove' && !e.movementX && !e.movementY) return;
        human = true;
        SIGNALS.forEach(function (t) { window.removeEventListener(t, onHuman, true); });
        flush();
    }
    SIGNALS.forEach(function (t) { window.addEventListener(t, onHuman, { capture: true, passive: true }); });

    /* ---------- Page view, load time ---------- */

    var viewed = false;
    function loadMs() {
        var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
        return nav && nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd) : undefined;
    }
    function pageview() {
        if (viewed) return;
        viewed = true;
        var f = { load_ms: loadMs() };
        if (document.referrer) {
            try {
                var u = new URL(document.referrer);
                if (u.origin === location.origin) f.prev_path = cleanPath(u.pathname);
                else if (/^https?:$/.test(u.protocol)) f.ref_host = u.hostname.toLowerCase();
            } catch (e) { /* not an address */ }
        }
        ev('pageview', f);
        if (f.load_ms > 4000) ev('slow_load', { load_ms: f.load_ms });
    }
    if (document.readyState === 'complete') setTimeout(pageview, 0);
    else window.addEventListener('load', function () { setTimeout(pageview, 0); });

    /* ---------- Engagement: visible time, scroll depth, clicks ---------- */

    var visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
    var visibleMs = 0, clicks = 0, maxScroll = 0, hidden = false, quickDone = false, ticking = false;

    function scrollPct() {
        var d = document.documentElement, h = Math.max(d.scrollHeight, document.body ? document.body.scrollHeight : 0);
        return h ? Math.max(0, Math.min(100, Math.round((window.scrollY + window.innerHeight) / h * 100))) : 100;
    }
    function measureScroll() { ticking = false; maxScroll = Math.max(maxScroll, scrollPct()); }
    window.addEventListener('scroll', function () {
        if (!ticking) { ticking = true; requestAnimationFrame(measureScroll); }
    }, { passive: true });
    window.addEventListener('load', measureScroll);

    /* ---------- Sections in view for 1 s or more ---------- */

    var sections = [];
    function trackSections() {
        if (!('IntersectionObserver' in window)) return;
        var steps = [];
        for (var i = 0; i <= 20; i++) steps.push(i / 20);
        var io = new IntersectionObserver(function (list) {
            var now = Date.now();
            list.forEach(function (en) {
                var s = en.target.swSection;
                s.on = en.isIntersecting && (en.intersectionRatio >= 0.5 || en.intersectionRect.height >= window.innerHeight * 0.5);
                if (s.on && !s.since && !hidden) s.since = now;
                if (!s.on && s.since) { s.ms += now - s.since; s.since = 0; }
            });
        }, { threshold: steps });
        Array.prototype.forEach.call(document.querySelectorAll('[data-track-section]'), function (el) {
            var name = cut(el.getAttribute('data-track-section'), 60);
            if (!name) return;
            el.swSection = { name: name, on: false, since: 0, ms: 0 };
            sections.push(el.swSection);
            io.observe(el);
        });
    }

    function endSections(now) {
        sections.forEach(function (s) {
            if (s.since) { s.ms += now - s.since; s.since = 0; }
            if (s.ms >= 1000) { ev('section', { section: s.name, visible_ms: s.ms }); s.ms = 0; }
        });
    }

    /* ---------- Leaving or hiding the page ---------- */

    function hide() {
        if (hidden) return;
        hidden = true;
        var now = Date.now();
        pageview();
        if (visibleSince) { visibleMs += now - visibleSince; visibleSince = 0; }
        endSections(now);
        measureScroll();
        ev('engage', { visible_ms: visibleMs, scroll_pct: maxScroll, clicks: clicks });
        if (!quickDone && now - opened < 5000) ev('quick_exit', {});
        quickDone = true;
        visibleMs = 0;
        clicks = 0;
        flush();
    }
    function show() {
        if (!hidden) return;
        hidden = false;
        var now = Date.now();
        visibleSince = now;
        sections.forEach(function (s) { if (s.on) s.since = now; });
    }
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') hide(); else show();
    });
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', function (e) {
        if (!e.persisted) return;
        // Back from the browser's page cache: a new page view.
        opened = Date.now();
        viewed = false;
        quickDone = false;
        show();
        pageview();
    });

    /* ---------- Clicks ---------- */

    var CONTROLS = 'a[href],button,input,select,textarea,label,summary,video,audio,iframe,' +
        '[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],[role=menuitem],[role=option],' +
        '[tabindex],[contenteditable],[data-track]';
    var FIELDS = /^(input|select|textarea)$/i;

    function zone(el) {
        var s = el.closest('[data-track-section]');
        if (s) return s.getAttribute('data-track-section');
        if (el.closest('.cookie-banner')) return 'cookie-banner';
        if (el.closest('footer')) return 'footer';
        if (el.closest('header')) return 'header';
        return '';
    }

    function roleOf(el) {
        var tag = el.tagName.toLowerCase(), type = (el.getAttribute('type') || '').toLowerCase();
        if (tag === 'a') return 'link';
        if (tag === 'button' || (tag === 'input' && /^(button|submit|reset)$/.test(type))) return 'button';
        if (FIELDS.test(tag)) return 'field';
        if (tag === 'img') return 'image';
        return el.getAttribute('role') || tag;
    }

    // A label from the page's own text. Never what is typed into a field.
    function labelOf(el) {
        var aria = el.getAttribute('aria-label');
        if (aria) return aria;
        if (FIELDS.test(el.tagName)) {
            var l = el.labels && el.labels[0];
            return (l && l.textContent) || el.getAttribute('placeholder') || el.getAttribute('name') || '';
        }
        if (el.tagName === 'IMG') return el.getAttribute('alt') || '';
        return el.textContent || el.getAttribute('title') || el.getAttribute('alt') || '';
    }

    function elementKey(target, control) {
        var tagged = target.closest('[data-track]');
        if (tagged) return cut(tagged.getAttribute('data-track'), 80);
        var el = control || target, z = cut(zone(target), 19);
        return cut((z ? z + '/' : '') + roleOf(el) + ':' + cut(labelOf(el), 60), 80);
    }

    function linkTarget(a) {
        var u;
        try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { return null; }
        if (!/^https?:$/.test(u.protocol)) return null;
        if (u.host === location.host) return { same: true, value: cleanPath(u.pathname) };
        return { same: false, value: u.hostname.toLowerCase(), u: u };
    }

    function outbound(a, t) {
        var kind = a.getAttribute('data-track-outbound');
        if (!kind) {
            if (t.same) return;
            kind = /\.(exe|msi|dmg|zip)$/i.test(t.u.pathname) ? 'download'
                : t.value === 'play.brothervitus.co.uk' ? 'phone-app' : t.value;
        }
        ev('outbound', { target: cut(kind, 100) });
    }

    function pct(v, total) { return total > 0 ? Math.max(0, Math.min(100, Math.round(v / total * 100))) : undefined; }

    var burst = [];
    function rage(e, key) {
        var now = Date.now();
        burst = burst.filter(function (b) { return now - b.t <= 700; });
        burst.push({ t: now, x: e.clientX, y: e.clientY });
        var near = burst.filter(function (b) { return Math.abs(b.x - e.clientX) <= 40 && Math.abs(b.y - e.clientY) <= 40; });
        if (near.length === 3) ev('rage_click', { element: key });
    }

    function selecting() {
        var s = window.getSelection && window.getSelection();
        return !!(s && !s.isCollapsed && String(s).trim());
    }

    /* Menus, tabs, filters, accordions and switchers. */
    var UI = [
        ['[data-track-ui]', ''],
        ['[data-mega]', 'menu'],
        ['#mobileButton,.nav-toggle,.site-header__hamburger,.sw-hamburger,.ab-hamburger,.ms-hamburger', 'mobile-menu'],
        ['[role=tab]', 'tabs'],
        ['[data-filter]', 'filter'],
        ['[data-billing] button', 'billing'],
        ['[data-platform]', 'platform'],
        ['[data-role]', 'perspective'],
        ['[data-prev],[data-next]', 'carousel'],
        ['#toggleMotion', 'motion'],
        ['[data-list]', 'list'],
        ['summary', 'accordion']
    ];
    function ui(target) {
        for (var i = 0; i < UI.length; i++) {
            var el = target.closest(UI[i][0]);
            if (!el) continue;
            var name = UI[i][1] || el.getAttribute('data-track-ui'), option;
            if (name === 'accordion') {
                if (el.parentNode && el.parentNode.open) return;   // only count opening
                option = el.textContent;
            } else if (name === 'mobile-menu') {
                option = el.getAttribute('aria-expanded') === 'true' ? 'close' : 'open';
            } else if (name === 'carousel') {
                option = el.hasAttribute('data-prev') ? 'previous' : 'next';
            } else {
                option = el.getAttribute('data-track-option') || el.getAttribute('data-filter') ||
                    el.getAttribute('data-period') || el.getAttribute('data-platform') ||
                    el.getAttribute('data-role') || el.getAttribute('data-list') || el.textContent;
            }
            var z = slug(zone(el), 30), control = slug((z ? z + ':' : '') + name, 60);
            if (control) ev('ui', { control: control, option: cut(option, 60) });
            return;
        }
    }

    document.addEventListener('click', function (e) {
        var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
        if (!t || !t.closest) return;
        clicks++;
        var control = t.closest(CONTROLS), key = elementKey(t, control), f = { element: key };
        var a = t.closest('a[href]'), lt = a && linkTarget(a);
        if (lt) f.target = lt.value;
        if (e.detail > 0) {
            var d = document.documentElement;
            f.x_pct = pct(e.pageX, d.scrollWidth);
            f.y_pct = pct(e.pageY, Math.max(d.scrollHeight, document.body.scrollHeight));
        }
        ev('click', f);
        var sel = selecting();
        if (!control && !sel && getComputedStyle(t).cursor !== 'pointer') ev('dead_click', { element: key });
        if (!sel && e.detail > 0) rage(e, key);
        if (lt) outbound(a, lt);
        ui(t);
        var ch = t.closest('[data-track-chapter],.chapter[data-start]');
        if (ch) {
            var title = ch.getAttribute('data-track-chapter') || (ch.querySelector('.chapter-title') || ch).textContent;
            ev('video', { action: 'chapter', chapter: cut(title, 60), position_s: Math.round(parseFloat(ch.getAttribute('data-start')) || 0) || undefined });
        }
    }, true);

    // Searching: counted once per page, never what was typed.
    var searched = false;
    document.addEventListener('input', function (e) {
        var t = e.target;
        if (searched || !t || t.type !== 'search') return;
        searched = true;
        var z = slug(zone(t), 30);
        ev('ui', { control: slug((z ? z + ':' : '') + 'search', 60) });
    }, true);

    /* ---------- Sign-up forms: shown, started, sent. Never their values. ---------- */

    var forms = [];
    function trackForms() {
        Array.prototype.forEach.call(document.querySelectorAll('[data-track-form]'), function (box) {
            var state = { name: slug(box.getAttribute('data-track-form'), 40).replace(/:/g, '-'), shown: false };
            box.swForm = state;
            forms.push(state);
            var check = function () {
                if (state.shown || !box.querySelector('form')) return;
                state.shown = true;
                ev('form', { form: state.name, action: 'shown' });
            };
            check();
            if (window.MutationObserver) new MutationObserver(check).observe(box, { childList: true, subtree: true });
        });
    }
    function formOf(el) { var box = el && el.closest && el.closest('[data-track-form]'); return box && box.swForm; }
    document.addEventListener('focusin', function (e) {
        var s = formOf(e.target);
        if (!s || s.started || !FIELDS.test(e.target.tagName)) return;
        s.started = true;
        ev('form', { form: s.name, action: 'started' });
    }, true);
    document.addEventListener('submit', function (e) {
        var s = formOf(e.target);
        if (!s || s.sent) return;
        s.sent = true;
        ev('form', { form: s.name, action: 'sent' });
        flush();
    }, true);

    /* ---------- Video: start, pause, quarters ---------- */

    function trackVideo(v) {
        var started = false, reached = {};
        var at = function () { return Math.round(v.currentTime || 0); };
        v.addEventListener('play', function () {
            if (started) return;
            started = true;
            ev('video', { action: 'start', position_s: at() });
        });
        v.addEventListener('pause', function () { if (!v.ended) ev('video', { action: 'pause', position_s: at() }); });
        var quarters = function (end) {
            if (!v.duration) return;
            [25, 50, 75, 100].forEach(function (q) {
                if (reached[q] || !(end || v.currentTime / v.duration >= q / 100 - (q === 100 ? 0.01 : 0))) return;
                if (q === 100 && !end && v.currentTime < v.duration - 0.5) return;
                reached[q] = true;
                ev('video', { action: 'q' + q, position_s: at() });
            });
        };
        v.addEventListener('timeupdate', function () { quarters(false); });
        v.addEventListener('ended', function () { quarters(true); });
    }

    /* ---------- Script errors (up to five per page) ---------- */

    var errors = 0;
    window.addEventListener('error', function (e) {
        if (!e.message || errors++ >= 5) return;
        var f = { message: cut(e.message, 120) };
        if (e.filename) {
            try {
                var u = new URL(e.filename);
                f.file = u.host === location.host ? cleanPath(u.pathname) : u.hostname.toLowerCase();
            } catch (x) { /* not an address */ }
        }
        if (e.lineno) f.line = e.lineno;
        ev('error', f);
    });
    window.addEventListener('unhandledrejection', function (e) {
        if (errors++ >= 5) return;
        var r = e.reason;
        ev('error', { message: cut((r && r.message) || r || 'Unhandled promise rejection', 120) });
    });

    /* ---------- Cookie choice (from consent.js) ---------- */

    var CONSENT_ACTIONS = { shown: 1, accepted: 1, rejected: 1, settings: 1 };
    function onConsent(d) {
        if (!d) return;
        if (typeof d.analytics === 'boolean') {
            var was = allow;
            allow = d.analytics && !gpc;
            // Withdrawn, refused, or blocked by Global Privacy Control: delete the IDs.
            if (was && !allow || d.action === 'rejected' || (d.analytics && gpc)) clearIds();
        }
        if (CONSENT_ACTIONS[d.action]) ev('consent', { action: d.action });
    }
    document.addEventListener('sw-consent', function (e) { onConsent(e.detail); });
    if (window.swConsentState) onConsent({ analytics: window.swConsentState.analytics });

    /* ---------- Start ---------- */

    function start() {
        trackSections();
        trackForms();
        Array.prototype.forEach.call(document.querySelectorAll('video'), trackVideo);
        // If consent.js ran first, its "shown" event was missed: count the open banner here.
        var banner = document.querySelector('.cookie-banner');
        if (window.swConsentState && banner && !banner.hidden) ev('consent', { action: 'shown' });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
