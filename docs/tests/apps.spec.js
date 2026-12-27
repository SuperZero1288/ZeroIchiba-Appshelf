const {test, expect} = require('@playwright/test');
const {AxeBuilder} = require('@axe-core/playwright');
const transparentPNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG9sAAAAASUVORK5CYII=', 'base64');

const runtimeErrors = new WeakMap();
test.beforeEach(async ({page}) => {
  const errors = [];
  runtimeErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(async ({page}) => {
  if (test.info().status === test.info().expectedStatus) expect(runtimeErrors.get(page)).toEqual([]);
});
// 外のサービス（フォントなど）にはつながず、画像は透明な1pxに置きかえる
async function mockNetwork(page) {
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1') return route.continue();
    if (route.request().resourceType() === 'image') return route.fulfill({status: 200, contentType: 'image/png', body: transparentPNG});
    return route.abort('blockedbyclient');
  });
}

async function ready(page, url) {
  await page.goto(url);
  await expect(page.locator('#siteLoader')).toHaveCount(0);
}

async function audit(page) {
  // Give view-enter transitions time to finish before measuring color contrast.
  await page.waitForTimeout(250);
  // Wait for finite transitions (for example the toolbar fading as the page scrolls); looping decorations are ignored.
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'
    || animation.effect?.getTiming().iterations === Infinity), null, {timeout: 3000}).catch(() => {});
  const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return result.violations.map((item) => ({id: item.id, targets: item.nodes.map((node) => node.target)}));
}

async function expectNoHorizontalOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

/* ===== Appshelf（/ZeroIchiba-Appshelf/）: 店先と、アプリごとのページ ===== */
const SHELF = '/ZeroIchiba-Appshelf/';
const WORLDS = {
  'f-launcher': {name: 'F Launcher', color: 'rgb(0, 0, 0)', facts: ['Android 4.4〜17', '無料', 'ベータ版'], site: '/F-Launcher/'},
  droidhub: {name: 'DroidHub', color: 'rgb(15, 21, 19)', facts: ['Windows', '無料', '未公開']},
  soniva: {name: 'Soniva', color: 'rgb(21, 18, 26)', facts: ['Android 4.0 以降', '無料', 'ベータ版'], site: 'https://github.com/SuperZero1288/Soniva/releases', link: 'GitHub から入手'},
  mversexr: {name: 'MverseXR', color: 'rgb(13, 13, 13)', facts: ['Windows 11', '無料', '未公開']},
};
const surface = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
// 波が終わって、次の操作ができるまで待つ
const settled = (page) => expect(page.locator('html')).not.toHaveAttribute('data-wave', /.+/);

test('the right menu opens the store, which shows all four apps as cards and as a list', async ({page}) => {
  await mockNetwork(page);
  await ready(page, '/v/');
  await page.locator('#rightTab').click();
  await page.locator('#rightSheet a[href="/ZeroIchiba-Appshelf/"]').click();
  await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
  await expect(page.locator('h1:visible')).toHaveText('Appshelf');
  const names = Object.values(WORLDS).map((app) => app.name);
  await expect(page.locator('.fan .name')).toHaveText(names);
  await expect(page.locator('.all .name')).toHaveText(names);
  await expect(page.locator('.app:visible')).toHaveCount(0);
  // F Launcher・Soniva・MverseXR のアイコンの画像が読み込めている
  const icons = page.locator('#store .icon img');
  await expect(icons).toHaveCount(6);
  expect(await icons.evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
  // タブのアイコンは、Appshelf 専用のものを使い、どれも読み込める
  const tabIcons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(tabIcons.map((href) => href.split('/').pop())).toEqual(['appshelf.ico', 'appshelf.svg', 'appshelf-touch.png']);
  for (const href of tabIcons) expect((await page.request.get(href)).status(), href).toBe(200);
  // 見本の中には文字を使わない
  expect(await page.locator('[data-demo]').evaluateAll((demos) => demos.map((demo) => demo.textContent.trim()).join(''))).toBe('');
  expect(await audit(page)).toEqual([]);
});

for (const [id, app] of Object.entries(WORLDS)) {
  test(`opening ${app.name} turns the whole page into its own theme, and going back restores the store`, async ({page}) => {
    await mockNetwork(page);
    await ready(page, SHELF);
    const html = page.locator('html');
    const card = page.locator(`.card[href="#${id}"]`);
    const view = page.locator(`#${id}`);
    const store = await surface(page);
    await card.click();
    // 上から波が通り、そのアプリの色に置きかわる
    await expect(html).toHaveAttribute('data-wave', 'down');
    await expect(html).toHaveAttribute('data-app', id);
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page).toHaveTitle(`${app.name} — Appshelf`);
    await settled(page);
    expect(await surface(page)).toBe(app.color);
    await expect(page.locator('#store')).toBeHidden();
    await expect(page.locator('.app:visible')).toHaveCount(1);
    await expect(view.locator('h1')).toHaveText(app.name);
    await expect(view.locator('h1')).toBeFocused();
    await expect(view.locator('.facts dt')).toHaveText(['対応OS', '価格', 'バージョン']);
    await expect(view.locator('.facts dd')).toHaveText(app.facts);
    // Appshelf はカタログ: ダウンロードは置かず、アプリのリポジトリの配布ページへ案内する。まだないときは GitHub の Releases へ。未公開のアプリのボタンは押せない
    if (app.site) await expect(view.getByRole('link', {name: app.link ?? '配布ページを見る'})).toHaveAttribute('href', app.site);
    else await expect(view.getByRole('button', {name: '配布ページは準備中'})).toBeDisabled();
    await expect(view.getByText('ダウンロード')).toHaveCount(0);
    // 見本は、カードからこのページへ移っている
    await expect(view.locator('.panel [data-demo]')).toBeVisible();
    await expect(card.locator('[data-demo]')).toHaveCount(0);
    await expect(view.locator('.others .name')).toHaveCount(3);
    await expectNoHorizontalOverflow(page);
    expect(await audit(page)).toEqual([]);

    // Esc で閉じると、店先の色と、押したカードへ戻る
    await page.keyboard.press('Escape');
    await expect(html).toHaveAttribute('data-wave', 'up');
    await settled(page);
    await expect(page.locator('#store')).toBeVisible();
    await expect(view).toBeHidden();
    await expect(card).toBeFocused();
    await expect(card.locator('[data-demo]')).toBeVisible();
    expect(await surface(page)).toBe(store);
    await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
    await expect(page).toHaveTitle('Appshelf — ぜろくんのアプリカタログ');
  });
}

test('the browser history follows the apps, and the store comes back at the same scroll position', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 600});
  await mockNetwork(page);
  await ready(page, SHELF);
  const html = page.locator('html');
  const row = page.locator('.all [href="#mversexr"]');
  await row.scrollIntoViewIfNeeded();
  const top = await page.evaluate(() => scrollY);
  expect(top).toBeGreaterThan(100);
  await row.click();
  await expect(html).toHaveAttribute('data-app', 'mversexr');
  await settled(page);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // ほかのアプリへ、そのまま移れる
  await page.locator('#mversexr .others [href="#soniva"]').click();
  await expect(html).toHaveAttribute('data-app', 'soniva');
  await settled(page);
  await page.goBack();
  await expect(html).toHaveAttribute('data-app', 'mversexr');
  await settled(page);
  await page.getByRole('link', {name: 'Appshelf の一覧へ戻る'}).click();
  await settled(page);
  await expect(page.locator('#store')).toBeVisible();
  await expect(row).toBeFocused();
  expect(Math.abs((await page.evaluate(() => scrollY)) - top)).toBeLessThanOrEqual(1);
  // 閉じるときは履歴を増やさず、1つ戻る
  await page.goForward();
  await expect(html).toHaveAttribute('data-app', 'mversexr');
});

test('an app opened by its own address starts in its theme, and quick taps end where the last one points', async ({page}) => {
  await mockNetwork(page);
  await page.goto(`${SHELF}#droidhub`);
  await expect(page.locator('html')).toHaveAttribute('data-app', 'droidhub');
  expect(await surface(page)).toBe(WORLDS.droidhub.color);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // 本文へ移動しても、アプリは閉じない
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-app', 'droidhub');
  // 続けて押しても、最後に選んだものになる
  await page.evaluate(() => { document.querySelector('#droidhub [href="#soniva"]').click(); document.querySelector('.brand').click(); });
  await settled(page);
  await expect(page.locator('#store')).toBeVisible();
  await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
  await page.evaluate(() => { document.querySelector('.card[href="#soniva"]').click(); history.back(); });
  await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
  await settled(page);
  await expect(page.locator('#store')).toBeVisible();
  await expect(page.locator('.app:visible')).toHaveCount(0);
  await expect(page.locator('.fan [data-demo]')).toHaveCount(4);
});

test('the cards spread like a fan, and the hovered card rises while its neighbours make room', async ({page}) => {
  await mockNetwork(page);
  await ready(page, SHELF);
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.animationName !== 'cardUp' || animation.playState === 'finished'));
  const cards = page.locator('.fan .card');
  const angle = (index) => cards.nth(index).evaluate((card) => parseFloat(getComputedStyle(card).rotate));
  expect(await Promise.all([0, 1, 2, 3].map(angle))).toEqual([-7.5, -2.5, 2.5, 7.5]);
  const left = (index) => cards.nth(index).evaluate((card) => card.getBoundingClientRect().left);
  const top = (index) => cards.nth(index).evaluate((card) => card.getBoundingClientRect().top);
  const [neighbour, height] = [await left(2), await top(1)];
  await cards.nth(1).hover();
  await expect.poll(() => top(1)).toBeLessThan(height - 15);
  await expect.poll(() => left(2)).toBeGreaterThan(neighbour + 12);
  // 扇になるいちばん狭い幅でも、4枚とも画面に収まる
  for (const width of [1440, 1100, 760]) {
    await page.setViewportSize({width, height: 900});
    await expectNoHorizontalOverflow(page);
    expect(await left(0)).toBeGreaterThanOrEqual(0);
    expect(await cards.nth(3).evaluate((card) => card.getBoundingClientRect().right <= innerWidth)).toBe(true);
  }
  // 狭くして1枚ずつ送る形になっても、枚数の表示は真ん中のカードと合う
  await page.setViewportSize({width: 700, height: 900});
  await expect(page.locator('#fanAt')).toHaveText('01');
});

test('while the store opens, every card rises in its own place and the cards never pile up', async ({page}) => {
  await mockNetwork(page);
  // 開いた瞬間から、カードの並びを毎コマ記録する
  await page.addInitScript(() => {
    window.frames = [];
    const look = () => {
      const cards = [...document.querySelectorAll('.fan .card')];
      if (cards.length === 4 && document.documentElement.classList.contains('is-entering')) window.frames.push(cards.map((card) => { const rect = card.getBoundingClientRect(); return rect.left + rect.width / 2; }));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (const width of [1440, 760]) {
    await page.setViewportSize({width, height: 900});
    await ready(page, SHELF);
    await page.waitForTimeout(1000);
    const {frames, step} = await page.evaluate(() => ({frames: window.frames, step: document.querySelector('.fan .card').offsetWidth}));
    expect(frames.length).toBeGreaterThan(5);
    // となりのカードとの間は、いつもカードの幅の8割より広い
    expect(Math.min(...frames.map((x) => Math.min(x[1] - x[0], x[2] - x[1], x[3] - x[2])))).toBeGreaterThan(step * 0.8);
  }
});

test('on phones, the fan is swiped card by card with a counter, and tapping a card opens the app', async ({browser}) => {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, locale: 'ja-JP'});
  const page = await context.newPage();
  await mockNetwork(page);
  await ready(page, SHELF);
  await expectNoHorizontalOverflow(page);
  // 下へスクロールしても、カードは上のバーの下を通る
  await page.evaluate(() => scrollTo(0, 260));
  expect(await page.evaluate(() => Boolean(document.elementFromPoint(195, 32).closest('.bar')))).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  const at = page.locator('#fanAt');
  const next = page.getByRole('button', {name: '次のアプリ'});
  await expect(at).toHaveText('01');
  await expect(page.getByRole('button', {name: '前のアプリ'})).toBeDisabled();
  for (const count of ['02', '03', '04']) {
    await next.click();
    await expect(at).toHaveText(count);
  }
  await expect(next).toBeDisabled();
  // 真ん中のカードはまっすぐで、画面の中央にある
  const card = page.locator('.card[href="#mversexr"]');
  await expect.poll(() => card.evaluate((element) => { const rect = element.getBoundingClientRect(); return Math.abs(rect.left + rect.width / 2 - 195); })).toBeLessThanOrEqual(1.5);
  expect(await audit(page)).toEqual([]);
  await card.tap();
  await expect(page.locator('html')).toHaveAttribute('data-app', 'mversexr');
  await settled(page);
  await expectNoHorizontalOverflow(page);
  expect(await audit(page)).toEqual([]);
  await page.goBack();
  await settled(page);
  // 開いていたカードの所へ戻る
  await expect(at).toHaveText('04');
  await context.close();
});

test('the list can be narrowed down to Android or Windows', async ({page}) => {
  await mockNetwork(page);
  await ready(page, SHELF);
  const names = page.locator('.all .row:visible .name');
  await page.getByRole('radio', {name: 'Android'}).check();
  await expect(names).toHaveText(['F Launcher', 'Soniva']);
  await page.keyboard.press('ArrowRight');
  await expect(names).toHaveText(['DroidHub', 'MverseXR']);
  await page.getByRole('radio', {name: 'すべて'}).check();
  await expect(names).toHaveCount(4);
});

test('the previews move by themselves and one button stops them everywhere', async ({page}) => {
  await mockNetwork(page);
  await ready(page, SHELF);
  const phone = page.locator('[data-demo="phone"]');
  const soniva = page.locator('[data-demo="soniva"]');
  const mverse = page.locator('[data-demo="mversexr"]');
  const song = () => soniva.locator('.sn-progress i').evaluate((bar) => getComputedStyle(bar).scale);
  // はじめの曲の色は、開いてすぐに読む（ほかの見本を待つあいだに、曲が変わることがある）
  const color = () => soniva.evaluate((stage) => getComputedStyle(stage).getPropertyValue('--c1'));
  const first = await color();
  await expect.poll(() => phone.evaluate((element) => element.querySelector('.fl-space').dataset.template), {timeout: 8000}).not.toBe('deck');
  // Soniva: 曲が終わると次の曲へ進み、色も変わる。MverseXR: ヘッドセットから順につながる
  await expect(soniva).not.toHaveAttribute('data-track', '0', {timeout: 9000});
  await expect.poll(color).not.toBe(first);
  await expect(mverse).not.toHaveAttribute('data-step', '0', {timeout: 6000});
  await page.locator('.fan-tools').getByRole('button', {name: '見本を止める'}).click();
  const state = async () => [await song(), await soniva.getAttribute('data-tab'), await mverse.getAttribute('data-step')];
  await page.waitForTimeout(200); // アニメーションは、次のコマで止まる
  const still = await state();
  await page.waitForTimeout(2000);
  expect(await state()).toEqual(still);
  // 止めたまま、アプリのページへ引きつがれる
  await page.locator('.card[href="#soniva"]').click();
  await settled(page);
  await page.locator('#soniva').getByRole('button', {name: '見本を動かす'}).click();
  await expect.poll(song).not.toBe(still[0]);
});

test('with reduced motion, apps open at once without the wave and the previews start paused', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.addInitScript(() => { window.waves = 0; const start = document.startViewTransition; document.startViewTransition = function (...args) { window.waves += 1; return start.apply(this, args); }; });
  await mockNetwork(page);
  await ready(page, SHELF);
  await expect(page.locator('.fan-tools').getByRole('button', {name: '見本を動かす'})).toBeVisible();
  await page.locator('.card[href="#soniva"]').click();
  expect(await surface(page)).toBe(WORLDS.soniva.color);
  await page.keyboard.press('Escape');
  await expect(page.locator('#store')).toBeVisible();
  expect(await page.evaluate(() => window.waves)).toBe(0);
});

test('the store starts dark, remembers the light theme, and leads back to the homepage the visitor came from', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('zero-home', 'g'));
  await mockNetwork(page);
  await ready(page, SHELF);
  expect(await surface(page)).toBe('rgb(17, 19, 20)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111314');
  await page.getByRole('button', {name: 'ライトモードにする'}).click();
  await expect.poll(() => surface(page)).toBe('rgb(244, 245, 245)');
  await page.reload();
  expect(await surface(page)).toBe('rgb(244, 245, 245)');
  await expect(page.getByRole('button', {name: 'ダークモードにする'})).toBeVisible();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f4f5f5');
  expect(await audit(page)).toEqual([]);
  await expect(page.locator('.bar a[data-home]')).toHaveAttribute('href', '/g/#content');
  // アプリのページは、ライトでもそのアプリの色のまま
  await page.goto(`${SHELF}?d#soniva`);
  expect(await surface(page)).toBe(WORLDS.soniva.color);
});

/* ===== F Launcher と DroidHub の画面の見本 ===== */
test('the second space and the icon area keep square cells: 1x1, 2x2 and 3x3 widgets are squares', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, `${SHELF}#f-launcher`);
  const phone = page.locator('[data-demo="phone"]');
  const ratio = (selector) => phone.locator(selector).evaluate((element) => { const rect = element.getBoundingClientRect(); return Math.round((rect.width / rect.height) * 100) / 100; });
  const use = (template) => phone.evaluate((element, name) => { element.querySelector('.fl-space').dataset.template = name; }, template);
  await expect(phone.locator('.fl-space')).toHaveAttribute('data-template', 'deck');
  for (const selector of ['.fl-t-c1', '.fl-t-c2', '.fl-t-c3', '.fl-t-c4', '.fl-apps']) expect(await ratio(selector), selector).toBeCloseTo(1, 1);
  // 2x1 は横長の帯
  for (const selector of ['.fl-weather', '.fl-ai']) expect(await ratio(selector), selector).toBeGreaterThan(1.9);
  await use('bedside');
  for (const selector of ['.fl-t-bed', '.fl-t-b1', '.fl-t-b2', '.fl-t-b3']) expect(await ratio(selector), selector).toBeCloseTo(1, 1);
  await use('clock');
  for (const selector of ['.fl-t-r1', '.fl-t-r2']) expect(await ratio(selector), selector).toBeCloseTo(1, 1);
  expect(await ratio('.fl-t-face')).toBeCloseTo(1.5, 1);
  // 新しいテンプレートがそろっている
  expect(await phone.locator('.fl-template').evaluateAll((elements) => elements.map((element) => element.className.replace('fl-template fl-tpl-', '')))).toEqual(['deck', 'blank', 'clock', 'stripe', 'bedside', 'three', 'radial', 'dot']);
});

test('the icons are rearranged at random, only inside their own half of the home screen', async ({page}) => {
  await mockNetwork(page);
  await ready(page, `${SHELF}#f-launcher`);
  const phone = page.locator('[data-demo="phone"]');
  await expect.poll(() => phone.evaluate((element) => [...element.querySelectorAll('.fl-lower-grid > *')].some((item) => item.style.gridArea)), {timeout: 8000}).toBe(true);
  await page.waitForTimeout(500);
  await page.locator('#f-launcher').getByRole('button', {name: '見本を止める'}).click();
  await page.waitForTimeout(500);
  const result = await phone.evaluate((element) => {
    const box = (node) => node.getBoundingClientRect();
    const lower = box(element.querySelector('.fl-lower'));
    const space = box(element.querySelector('.fl-space'));
    const items = [...element.querySelectorAll('.fl-lower-grid > *')].map(box);
    const inside = items.every((rect) => rect.left >= lower.left - 1 && rect.right <= lower.right + 1 && rect.top >= lower.top - 1 && rect.bottom <= lower.bottom + 1);
    const overlap = items.some((a, i) => items.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    return {inside, overlap, separate: lower.top >= space.bottom};
  });
  expect(result).toEqual({inside: true, overlap: false, separate: true});
});

test('the icons follow the theme of the F Launcher home screen', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, `${SHELF}#f-launcher`);
  const phone = page.locator('[data-demo="phone"]');
  const icon = phone.locator('.fl-lower-grid > .fl-icon').first();
  const look = () => icon.evaluate((element) => [getComputedStyle(element).borderTopLeftRadius, getComputedStyle(element).backgroundColor]);
  const material = await look();
  expect(material[0]).toBe('50%');
  await phone.evaluate((element) => { element.dataset.style = 'glass'; });
  await expect.poll(look).not.toEqual(material);
  await expect.poll(async () => (await look())[0]).toBe('26%');
});

test('the F Launcher home screen customizes itself, and the pause button stops it', async ({page}) => {
  await mockNetwork(page);
  await ready(page, `${SHELF}#f-launcher`);
  const phone = page.locator('[data-demo="phone"]');
  const punch = await phone.locator('.fl-phone-punch').evaluate((element) => [element.offsetWidth, element.offsetHeight, getComputedStyle(element).borderTopLeftRadius]);
  expect(punch[0]).toBe(punch[1]);
  expect(punch[2]).toBe('50%');
  // 壁紙・テーマ・テンプレートが、それぞれ自動でランダムに入れかわる
  const state = (name) => phone.evaluate((element, key) => (key === 'template' ? element.querySelector('.fl-space').dataset.template : element.dataset[key]), name);
  await expect.poll(() => state('template'), {timeout: 8000}).not.toBe('deck');
  await expect.poll(() => state('style'), {timeout: 12000}).not.toBe('material');
  await expect.poll(() => state('wall'), {timeout: 14000}).not.toBe('puffy');
  await page.locator('#f-launcher').getByRole('button', {name: '見本を止める'}).click();
  const snapshot = async () => [await state('template'), await state('style'), await state('wall'), await phone.evaluate((element) => [...element.querySelectorAll('.fl-lower-grid > *, .fl-dock > *')].map((item) => item.style.cssText).join())];
  await page.waitForTimeout(500);
  const still = await snapshot();
  await page.waitForTimeout(5500);
  expect(await snapshot()).toEqual(still);
});

test('the DroidHub window runs by itself, and the pause button stops it', async ({page}) => {
  await mockNetwork(page);
  await ready(page, `${SHELF}#droidhub`);
  const demo = page.locator('[data-demo="window"]');
  const state = (key) => demo.evaluate((element, name) => element.dataset[name], key);
  // ダウンロードの進行・端末の画面・メニューの開閉が、自動で切り替わる
  await expect.poll(() => state('screen'), {timeout: 8000}).toBe('1');
  await expect.poll(() => state('stage'), {timeout: 14000}).not.toBe('0');
  await expect.poll(() => state('rail'), {timeout: 12000}).toBe('1');
  await page.locator('#droidhub').getByRole('button', {name: '見本を止める'}).click();
  const snapshot = () => demo.evaluate((element) => JSON.stringify({...element.dataset}) + element.style.cssText);
  const still = await snapshot();
  await page.waitForTimeout(5500);
  expect(await snapshot()).toBe(still);
});
