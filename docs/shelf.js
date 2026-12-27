// ZERO — Appshelf の動き（/ZeroIchiba-Appshelf/）
//   ・アプリを開く・閉じる: アドレスは #アプリの名前。上から波が通り、ページ全体がそのアプリの色に置きかわる
//   ・カードの扇（スマホは指で送る）、見本を止めるボタン、Android / Windows の絞りこみ
//   ・Soniva と MverseXR の画面の見本の動き
// F Launcher と DroidHub の見本の動きは apps.js（window.appDemos）にある。
(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (selector, host = document) => host.querySelector(selector);
  const $$ = (selector, host = document) => [...host.querySelectorAll(selector)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const main = $('#main');
  const store = $('#store');
  const fan = $('.fan');
  const TITLE = document.title;

  /* ---------- 画面の見本 ---------- */
  // Soniva: 曲が進み、終わると次の曲へ（色もその曲の色に変わる）。左のスマホは、ホームと検索を行き来する
  const soniva = (host) => {
    const song = $('.sn-progress i', host).animate({scale: ['0 1', '1 1']}, {duration: 8000, fill: 'both'});
    let timer = 0;
    song.pause();
    song.currentTime = 3900;
    song.onfinish = () => {
      host.dataset.track = String((Number(host.dataset.track) + 1) % 4);
      song.play();
    };
    const turn = () => {
      host.dataset.tab = host.dataset.tab === 'home' ? 'search' : 'home';
      timer = setTimeout(turn, 5200);
    };
    return {
      start() { if (timer) return; host.classList.remove('is-paused'); song.play(); timer = setTimeout(turn, 5200); },
      stop() { clearTimeout(timer); timer = 0; song.pause(); host.classList.add('is-paused'); },
    };
  };
  // MverseXR: ヘッドセットがつながり、ランタイム、VR アプリの順に動き出す。そのたびに「最近の動き」の上に1行入る
  const mversexr = (host) => {
    const WAITS = [1900, 1600, 1600, 4200];
    const log = $('.mv-log', host);
    let timer = 0;
    const wait = () => { timer = setTimeout(next, WAITS[Number(host.dataset.step)]); };
    const next = () => {
      host.dataset.step = String((Number(host.dataset.step) + 1) % 4);
      log.prepend(log.lastElementChild);
      if (!reduced.matches) [...log.children].forEach((row, index) => row.animate({translate: ['0 -100%', '0 0'], opacity: [index ? 1 : 0, 1]}, {duration: 420, easing: 'cubic-bezier(.2,0,0,1)'}));
      wait();
    };
    return {
      start() { if (!timer) wait(); },
      stop() { clearTimeout(timer); timer = 0; },
    };
  };

  /* ---------- アプリ ---------- */
  const {showcase, dhShowcase} = window.appDemos;
  const MAKERS = {phone: showcase, window: dhShowcase, soniva, mversexr};
  const APPS = $$('.app').map((page) => {
    const card = $(`.fan [href="#${page.id}"]`);
    const demo = $('[data-demo]', card);
    return {
      id: page.id, page, card, demo,
      name: $('h1', page).textContent,
      art: $('.art', card), panel: $('.panel', page), row: $(`.all [href="#${page.id}"]`),
      home: MAKERS[demo.dataset.demo](demo), visible: false, opener: null,
    };
  });
  const byId = (id) => APPS.find((app) => app.id === id) || null;
  const current = () => root.dataset.app || null;
  // アドレスの # のアプリ。# がなければ店先（null）。ほかの # なら undefined（何もしない）
  const fromHash = () => (location.hash ? byId(location.hash.slice(1))?.id : null);

  /* ---------- 見本: 見えているものだけ動く。ボタンで止められる ---------- */
  let paused = reduced.matches;
  let moving = null;
  const syncDemos = () => {
    APPS.forEach((app) => (!paused && !moving && app.visible && !document.hidden ? app.home.start() : app.home.stop()));
    $$('[data-pause]').forEach((button) => {
      button.classList.toggle('is-paused', paused);
      button.setAttribute('aria-label', paused ? '見本を動かす' : '見本を止める');
    });
  };
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { APPS.find((app) => app.demo === entry.target).visible = entry.isIntersecting; });
    syncDemos();
  });
  APPS.forEach((app) => seen.observe(app.demo));
  document.addEventListener('visibilitychange', syncDemos);

  // そのカードが真ん中に来るスクロールの位置
  const middleOf = (slide) => slide.offsetLeft + slide.offsetWidth / 2 - fan.clientWidth / 2;

  /* ---------- 画面を入れかえる ---------- */
  let storeTop = 0;
  const show = (id) => {
    if (!current()) storeTop = scrollY;
    APPS.forEach((app) => {
      const slot = app.id === id ? app.panel : app.art;
      app.page.hidden = app.id !== id;
      if (app.demo.parentElement !== slot) slot.append(app.demo);
    });
    store.hidden = Boolean(id);
    if (id) root.dataset.app = id; else delete root.dataset.app;
    document.title = id ? `${byId(id).name} — Appshelf` : TITLE;
    $('.brand').setAttribute('aria-label', id ? 'Appshelf の一覧へ戻る' : 'Appshelf');
    scrollTo({top: id ? 0 : storeTop, behavior: 'instant'});
    $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  };

  const waveColor = (card) => { const style = getComputedStyle(card); return style.getPropertyValue('--t-wave') || style.getPropertyValue('--t-accent'); };
  // 波: 新しい画面を波の形に切りぬいて動かす。開くときは上から下へ、閉じるときは下から上へ
  const wave = (up) => {
    const width = innerWidth;
    const height = innerHeight;
    const amplitude = Math.max(12, Math.min(28, height * 0.032));
    const length = Math.max(260, width / 2.6);
    const band = Math.max(12, Math.min(22, height * 0.024));
    const edge = (base, phase, reverse) => {
      const points = Array.from({length: 49}, (_, index) => (width * index) / 48);
      if (reverse) points.reverse();
      return points.map((x) => `${x.toFixed(1)}px ${(base + amplitude * Math.sin((x / length) * Math.PI * 2 + phase)).toFixed(1)}px`).join(',');
    };
    const above = (base, phase) => `polygon(0px -2px,${width}px -2px,${edge(base, phase, true)})`;
    const below = (base, phase) => `polygon(${edge(base, phase, false)},${width}px ${height + 2}px,0px ${height + 2}px)`;
    const margin = (amplitude + band) * 1.6;
    const fresh = [];
    const stale = [];
    for (let frame = 0; frame <= 18; frame += 1) {
      const t = frame / 18;
      const line = -margin + (height + margin * 2) * (up ? 1 - t : t);
      const phase = t * Math.PI * 3;
      fresh.push({clipPath: up ? below(line + band, phase + 0.45) : above(line, phase)});
      stale.push({clipPath: up ? above(line, phase) : below(line + band, phase + 0.45)});
    }
    const timing = {duration: up ? 720 : 860, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both'};
    root.animate(fresh, {...timing, pseudoElement: '::view-transition-new(root)'});
    root.animate(stale, {...timing, pseudoElement: '::view-transition-old(root)'});
  };

  // 開け閉めの前と後で同じものに名前を付けると、ブラウザがその間をつないで動かす
  let named = [];
  const unname = () => { named.forEach((element) => { element.style.viewTransitionName = ''; }); named = []; };
  const setName = (element, name) => { if (element) { element.style.viewTransitionName = name; named.push(element); } };
  const nameLink = (link) => {
    if (!link) return;
    setName($('.icon', link), 'shelf-icon');
    setName($('.name', link), 'shelf-name');
    if (link.matches('.card')) setName(link, 'shelf-panel');
  };
  const namePage = (app, withPanel) => {
    setName($('.app-lead .icon', app.page), 'shelf-icon');
    setName($('h1', app.page), 'shelf-name');
    if (withPanel) setName(app.panel, 'shelf-panel');
  };

  // 選んでいるアプリ。画面（data-app）は波の準備ができてから変わるので、続けて押されたときのために別に覚えておく
  let chosen = null;
  const go = (id, {link = null, instant = false} = {}) => {
    const before = byId(chosen);
    const after = byId(id);
    if (before === after) return;
    chosen = id;
    // 閉じたときは、開いたところ（カードか一覧の行）へ戻る
    if (after) after.opener = link?.closest('#store') ? link : after.opener || after.card;
    const back = after ? null : before.opener || before.card;
    const update = () => {
      show(id);
      // 扇では、開いていたアプリのカードを真ん中に
      if (back?.matches('.card')) fan.scrollTo({left: middleOf(back.parentElement), behavior: 'instant'});
      (after ? $('h1', after.page) : back).focus({preventScroll: true});
    };
    unname();
    moving?.skipTransition();
    if (instant || reduced.matches || document.hidden || !document.startViewTransition) { update(); syncDemos(); return; }

    const withPanel = Boolean((after ? link : back)?.matches('.card'));
    if (after) nameLink(link); else namePage(before, withPanel);
    root.dataset.wave = after ? 'down' : 'up';
    root.style.setProperty('--wave-color', waveColor((after || before).card));
    const transition = document.startViewTransition(() => {
      unname();
      update();
      if (after) namePage(after, withPanel); else nameLink(back);
    });
    moving = transition;
    syncDemos();
    transition.ready.then(() => wave(!after)).catch(() => {});
    transition.finished.catch(() => {}).finally(() => {
      if (moving !== transition) return;
      moving = null;
      unname();
      delete root.dataset.wave;
      syncDemos();
    });
  };

  /* ---------- アドレスと「戻る」 ---------- */
  history.scrollRestoration = 'manual';
  const open = (id, link) => {
    if (id === chosen) return;
    history.pushState({from: chosen || 'store'}, '', `#${id}`);
    go(id, {link});
  };
  const close = () => {
    if (!chosen) return;
    if (history.state?.from === 'store') { history.back(); return; }
    history.pushState(null, '', location.pathname + location.search);
    go(null);
  };
  addEventListener('popstate', (event) => {
    const id = fromHash();
    if (id !== undefined) go(id, {instant: event.hasUAVisualTransition});
  });
  // 読み直したときに、同じ場所から見られるようにする
  addEventListener('pagehide', () => { if (!current()) history.replaceState({...history.state, top: scrollY}, ''); });

  document.addEventListener('click', (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a');
    if (!link) return;
    const app = link.hash && link.pathname === location.pathname ? byId(link.hash.slice(1)) : null;
    if (app) { event.preventDefault(); open(app.id, link); }
    else if (link.matches('.brand')) {
      event.preventDefault();
      if (chosen) close(); else scrollTo({top: 0, behavior: reduced.matches ? 'instant' : 'smooth'});
    } else if (link.matches('.skip')) {
      event.preventDefault();
      main.focus();
    }
  });
  addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.defaultPrevented) close(); });
  $$('[data-pause]').forEach((button) => button.addEventListener('click', () => { paused = !paused; syncDemos(); }));

  /* ---------- カードの扇（狭い画面）: 前後のボタンと、何枚目か ---------- */
  const slides = $$('li', fan);
  const steps = $$('[data-step]');
  let at = -1;
  const syncFan = () => {
    const nearest = slides.reduce((best, slide, index) => (Math.abs(middleOf(slide) - fan.scrollLeft) < Math.abs(middleOf(slides[best]) - fan.scrollLeft) ? index : best), 0);
    if (nearest === at) return;
    at = nearest;
    $('#fanAt').textContent = String(at + 1).padStart(2, '0');
    steps.forEach((button) => { button.disabled = !slides[at + Number(button.dataset.step)]; });
  };
  fan.addEventListener('scroll', syncFan, {passive: true});
  steps.forEach((button) => button.addEventListener('click', () => {
    const next = slides[at + Number(button.dataset.step)];
    if (next) fan.scrollTo({left: middleOf(next), behavior: reduced.matches ? 'instant' : 'smooth'});
  }));
  syncFan();

  /* ---------- Android / Windows の絞りこみ: 残った行が、新しい場所へすべる ---------- */
  const list = $('.all .rows');
  $('.seg').addEventListener('change', (event) => {
    const rows = [...list.children];
    const places = new Map(rows.filter((row) => row.offsetParent).map((row) => [row, row.getBoundingClientRect()]));
    list.dataset.os = event.target.value;
    if (reduced.matches) return;
    const spring = getComputedStyle(root).getPropertyValue('--settle');
    rows.filter((row) => row.offsetParent).forEach((row) => {
      const old = places.get(row);
      const now = row.getBoundingClientRect();
      row.animate(old ? {translate: [`${old.left - now.left}px ${old.top - now.top}px`, '0 0']} : {opacity: [0, 1], scale: [0.94, 1]}, {duration: old ? 520 : 380, easing: old ? spring : 'ease-out'});
    });
  });

  /* ---------- ダーク / ライト（店先だけ。アプリのページは、いつもそのアプリの色） ---------- */
  const syncTheme = () => {
    $('#themeButton').setAttribute('aria-label', root.dataset.theme === 'dark' ? 'ライトモードにする' : 'ダークモードにする');
    $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  };
  $('#themeButton').addEventListener('click', () => {
    const dark = root.dataset.theme !== 'dark';
    const change = () => {
      if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
      syncTheme();
    };
    try { localStorage.setItem('appshelf-theme', dark ? 'dark' : 'light'); } catch {}
    if (document.startViewTransition && !reduced.matches) document.startViewTransition(change); else change();
  });
  syncTheme();

  /* ---------- F Launcher・DroidHub のページとのあいだ: アイコンと名前をつなぐ ---------- */
  const KEYS = {'f-launcher': 'fl', droidhub: 'dh'};
  const nameAcross = (app) => {
    const place = current() ? app.page : app.card;
    setName($('.icon', place), `${KEYS[app.id]}-icon`);
    setName($(current() ? 'h1' : '.name', place), `${KEYS[app.id]}-name`);
  };
  $$('[data-site]').forEach((link) => link.addEventListener('click', () => {
    const app = byId(current());
    try { sessionStorage.setItem(`${KEYS[app.id]}-enter`, JSON.stringify({x: 0, y: 0, t: Date.now(), world: true})); } catch {}
    moving?.skipTransition();
    unname();
    nameAcross(app);
  }));
  addEventListener('pageshow', (event) => { if (event.persisted) { unname(); syncDemos(); } });
  addEventListener('pagereveal', (event) => {
    if (!event.viewTransition) return;
    root.classList.remove('is-dealing');
    let from = '';
    try { from = new URL(navigation.activation.from.url).pathname.split('/')[1]; } catch {}
    const app = byId(from);
    if (!app || !KEYS[from]) return;
    unname();
    nameAcross(app);
    event.viewTransition.finished.finally(unname);
  });

  /* ---------- はじめの表示 ---------- */
  const first = fromHash();
  if (first) {
    chosen = first;
    show(first);
  } else {
    if (history.state?.top) scrollTo({top: history.state.top, behavior: 'instant'});
    if (!reduced.matches && !scrollY) {
      // 重ねた束から、扇に配る
      root.classList.add('is-dealing');
      setTimeout(() => root.classList.remove('is-dealing'), 1300);
    }
  }
  syncDemos();
})();
