// ZERO — F Launcher と DroidHub の画面の見本の動き（shelf.js が window.appDemos から使う）
//  - ホーム画面の見本（F Launcher）: 壁紙・テーマ（アイコンも）・セカンドスペースのテンプレート・アイコンの配置が、
//    それぞれ別々の間隔で、自動でランダムに切り替わる
//      壁紙: 図形が形・色・向きを変えながら次の壁紙になる（CSS）
//      テーマ: 面とアイコンの色・透け方・形が変わり、アイコンが順に小さく弾む
//      テンプレート: F Launcher の編集画面のように、ガラスの枠とマスの点を出してから入れかえる
//      アイコンの配置: 下半分（アイコンとウィジェット）とドックが、それぞれの場所の中だけで並びかわる（FLIP）
//  - 画面の見本（DroidHub）: ダウンロードが進み、エミュレーターが起動すると右に画面が出て、メニューが開いたり閉じたりする
(() => {
  'use strict';
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const STYLES = ['material', 'blur', 'glass'];
  const WALLS = ['puffy', 'dusk', 'mint', 'mono', 'sunrise'];
  const TEMPLATES = ['deck', 'blank', 'clock', 'stripe', 'bedside', 'three', 'radial', 'dot'];
  const random = (count) => Math.floor(Math.random() * count);
  const pickOther = (list, current) => {
    const options = list.filter((item) => item !== current);
    return options[random(options.length)];
  };
  const between = (min, max) => min + Math.random() * (max - min);
  const shuffled = (list) => {
    const copy = [...list];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const other = random(index + 1);
      [copy[index], copy[other]] = [copy[other], copy[index]];
    }
    return copy;
  };

  /* ---------- アイコンの並びを入れかえる（それぞれの場所の中だけで動く） ---------- */
  // 下半分: 横4・縦3のマスに、2x2・2x1・1x1 を、すき間なくランダムに置く
  const sizeOf = (element) => (element.classList.contains('is-big') ? [2, 2] : element.classList.contains('is-wide') ? [2, 1] : [1, 1]);
  const randomLayout = (items) => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const free = Array.from({length: 3}, () => Array(4).fill(true));
      const fits = (row, col, width, height) => {
        for (let y = row; y < row + height; y += 1) for (let x = col; x < col + width; x += 1) if (y > 2 || x > 3 || !free[y][x]) return false;
        return true;
      };
      // 大きいものから置く（同じ大きさの中では、順番もランダム）
      const order = shuffled(items).sort((a, b) => sizeOf(b)[0] * sizeOf(b)[1] - sizeOf(a)[0] * sizeOf(a)[1]);
      const areas = new Map();
      const placed = order.every((element) => {
        const [width, height] = sizeOf(element);
        const spots = [];
        for (let row = 0; row < 3; row += 1) for (let col = 0; col < 4; col += 1) if (fits(row, col, width, height)) spots.push([row, col]);
        if (!spots.length) return false;
        const [row, col] = spots[random(spots.length)];
        for (let y = row; y < row + height; y += 1) for (let x = col; x < col + width; x += 1) free[y][x] = false;
        areas.set(element, `${row + 1} / ${col + 1} / span ${height} / span ${width}`);
        return true;
      });
      if (placed) return areas;
    }
    return null;
  };
  // FLIP: 動かす前の場所を覚え、並びを変えてから、前の場所から新しい場所へ動かす
  const flip = (elements, change) => {
    const before = new Map(elements.map((element) => [element, element.getBoundingClientRect()]));
    elements.forEach((element) => element.flAnimation?.cancel());
    change();
    if (reducedMotion.matches) return;
    elements.forEach((element) => {
      const from = before.get(element);
      const to = element.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      element.flAnimation = element.animate([{translate: `${dx}px ${dy}px`}, {translate: '0 0'}],
        {duration: 380, easing: 'cubic-bezier(.2,0,0,1)'});
    });
  };

  /* ---------- ホーム画面の見本を、自動でランダムに入れかえる ---------- */
  const showcase = (host) => {
    const space = host.querySelector('.fl-space');
    const lower = host.querySelector('.fl-lower-grid');
    const dock = host.querySelector('.fl-dock');
    const lowerItems = lower ? [...lower.children] : [];
    const dockItems = dock ? [...dock.children] : [];
    host.querySelectorAll('.fl-icon').forEach((icon, index) => icon.style.setProperty('--i', String(index % 14)));
    const timers = {};
    const later = (name, ms, fn) => { clearTimeout(timers[name]); timers[name] = setTimeout(fn, ms); };
    const steps = {
      // テンプレート: 編集画面のようにガラスの枠を出し、中身を入れかえ（フェードスルーは CSS）、枠を消す
      template: [2200, 4000, () => {
        space.classList.add('is-editing');
        later('swap', 140, () => { space.dataset.template = pickOther(TEMPLATES, space.dataset.template); });
        later('edited', 620, () => space.classList.remove('is-editing'));
      }],
      // テーマ: 面とアイコンが変わり、アイコンが順に弾む
      style: [3000, 5400, () => {
        host.dataset.style = pickOther(STYLES, host.dataset.style);
        host.classList.remove('is-restyling');
        void host.offsetWidth;
        host.classList.add('is-restyling');
        later('restyled', 600, () => host.classList.remove('is-restyling'));
      }],
      // 壁紙: 図形が形を変えながら次の壁紙になる
      wall: [3800, 6600, () => { host.dataset.wall = pickOther(WALLS, host.dataset.wall); }],
    };
    // 下半分: アイコンとウィジェットの並びを、下半分の中だけで入れかえる
    if (lowerItems.length) {
      steps.arrange = [2600, 4600, () => {
        const current = lowerItems.map((element) => element.style.gridArea).join();
        let areas = randomLayout(lowerItems);
        for (let retry = 0; areas && retry < 6 && lowerItems.map((element) => areas.get(element)).join() === current; retry += 1) areas = randomLayout(lowerItems);
        if (areas) flip(lowerItems, () => lowerItems.forEach((element) => { element.style.gridArea = areas.get(element); }));
      }];
    }
    // ドック: ドックの中だけで、アイコンの順番を入れかえる
    if (dockItems.length > 1) {
      steps.dock = [4200, 7600, () => {
        const current = dockItems.map((element, index) => element.style.gridColumn || String(index + 1)).join();
        let order;
        do { order = shuffled(dockItems.map((_, index) => String(index + 1))); } while (order.join() === current);
        flip(dockItems, () => dockItems.forEach((element, index) => { element.style.gridColumn = order[index]; }));
      }];
    }
    let running = false;
    const loop = (name) => {
      const [min, max, step] = steps[name];
      later(name, between(min, max), () => { step(); loop(name); });
    };
    return {
      start() { if (running) return; running = true; Object.keys(steps).forEach(loop); },
      stop() { running = false; Object.values(timers).forEach(clearTimeout); space.classList.remove('is-editing'); host.classList.remove('is-restyling'); },
    };
  };

  /* ---------- DroidHub の画面の見本: ダウンロードが進み、端末が起動すると画面が出て、ナビゲーションが開け閉めされる ---------- */
  const dhShowcase = (host) => {
    const devices = [...host.querySelectorAll('.dh-card.is-device')];
    const timers = {};
    const later = (name, ms, fn) => { clearTimeout(timers[name]); timers[name] = setTimeout(fn, ms); };
    let progress = Number(host.style.getPropertyValue('--dl')) || 0;
    const setProgress = (value) => { progress = value; host.style.setProperty('--dl', String(Math.round(value))); };
    const steps = {
      // ダウンロード → 検証 → インストール。終わったら、次のイメージのダウンロードを始める
      download: [650, 1100, () => {
        const stage = Number(host.dataset.stage);
        if (stage === 0) {
          setProgress(Math.min(100, progress + between(9, 24)));
          if (progress >= 100) later('verify', 700, () => { host.dataset.stage = '1'; });
        } else if (stage === 1) host.dataset.stage = '2';
        else { host.dataset.stage = '0'; setProgress(between(2, 8)); }
      }],
      // 端末の起動と停止: 起動すると右に画面のパネルが開き、少しして端末の画面が映る
      run: [2600, 4600, () => {
        const running = devices.find((device) => device.dataset.run === '1');
        devices.forEach((device) => { device.dataset.run = '0'; });
        if (running && Math.random() < 0.6) {
          host.dataset.mirror = '0';
          later('close', 260, () => { host.dataset.screen = '0'; });
          return;
        }
        devices[random(Math.min(devices.length, 2))].dataset.run = '1';
        host.dataset.screen = '1';
        later('mirror', 900, () => { host.dataset.mirror = '1'; });
      }],
      // ナビゲーション: ドロワー ⇄ レール
      rail: [5200, 8400, () => { host.dataset.rail = host.dataset.rail === '1' ? '0' : '1'; }],
    };
    let running = false;
    const loop = (name) => {
      const [min, max, step] = steps[name];
      later(name, between(min, max), () => { step(); loop(name); });
    };
    return {
      start() { if (running) return; running = true; host.classList.remove('is-paused'); Object.keys(steps).forEach(loop); },
      stop() { running = false; Object.values(timers).forEach(clearTimeout); host.classList.add('is-paused'); },
    };
  };

  window.appDemos = {showcase, dhShowcase};
})();
