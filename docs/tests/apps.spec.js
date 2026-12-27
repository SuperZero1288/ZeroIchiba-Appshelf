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

// 名前だけのカード: 長い名前でも、カードの外へはみ出さない（狭い画面や、文字の幅が違う環境でも）
async function expectFeatureTitlesInside(page) {
  expect(await page.locator('.fl-feature').evaluateAll((items) => items.filter((item) => {
    const card = item.getBoundingClientRect();
    const title = item.querySelector('h3').getBoundingClientRect();
    return title.right > card.right - parseFloat(getComputedStyle(item).paddingRight) + 0.5;
  }).map((item) => item.textContent))).toEqual([]);
}

async function expectNoHorizontalOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

/* ===== Appshelf（/ZeroIchiba-Appshelf/）: 店先と、アプリごとのページ ===== */
const SHELF = '/ZeroIchiba-Appshelf/';
const WORLDS = {
  'f-launcher': {name: 'F Launcher', color: 'rgb(0, 0, 0)', facts: ['Android 4.4〜17', '無料', '未公開'], site: '/f-launcher/'},
  droidhub: {name: 'DroidHub', color: 'rgb(15, 21, 19)', facts: ['Windows', '無料', '未公開'], site: '/droidhub/'},
  soniva: {name: 'Soniva', color: 'rgb(21, 18, 26)', facts: ['Android', '未定', '未公開']},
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
  // Soniva と MverseXR のアイコンの画像が読み込めている
  const icons = page.locator('#store .icon img');
  await expect(icons).toHaveCount(4);
  expect(await icons.evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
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
    // まだ配布していないので、ダウンロードは押せない
    await expect(view.getByRole('button', {name: 'ダウンロードは準備中'})).toBeDisabled();
    if (app.site) await expect(view.getByRole('link', {name: 'くわしいページ'})).toHaveAttribute('href', app.site);
    else await expect(view.locator('[data-site]')).toHaveCount(0);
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
    await expect(page).toHaveTitle('Appshelf — ぜろくんのアプリ');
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
  await expect(page.locator('html')).not.toHaveClass(/is-dealing/);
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
  for (const width of [1440, 1100]) {
    await page.setViewportSize({width, height: 900});
    await expectNoHorizontalOverflow(page);
    expect(await left(0)).toBeGreaterThanOrEqual(0);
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
  await expect.poll(() => phone.evaluate((element) => element.querySelector('.fl-space').dataset.template), {timeout: 8000}).not.toBe('deck');
  // Soniva: 曲が終わると次の曲へ進み、色も変わる。MverseXR: ヘッドセットから順につながる
  const color = () => soniva.evaluate((stage) => getComputedStyle(stage).getPropertyValue('--c1'));
  const first = await color();
  await expect(soniva).not.toHaveAttribute('data-track', '0', {timeout: 9000});
  await expect.poll(color).not.toBe(first);
  await expect(mverse).not.toHaveAttribute('data-step', '0', {timeout: 6000});
  await page.locator('.fan-tools').getByRole('button', {name: '見本を止める'}).click();
  const state = async () => [await song(), await soniva.getAttribute('data-tab'), await mverse.getAttribute('data-step')];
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

/* ===== F Launcher（/f-launcher/）と DroidHub（/droidhub/）のページ ===== */
test('the second space and the icon area keep square cells: 1x1, 2x2 and 3x3 widgets are squares', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, '/f-launcher/');
  const phone = page.locator('#flPhone');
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
  await ready(page, '/f-launcher/');
  const phone = page.locator('#flPhone');
  await expect.poll(() => phone.evaluate((element) => [...element.querySelectorAll('.fl-lower-grid > *')].some((item) => item.style.gridArea)), {timeout: 8000}).toBe(true);
  await page.waitForTimeout(500);
  await phone.click();
  await expect(phone).toHaveAttribute('aria-label', /止めています/);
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

for (const width of [320, 1440]) {
  test(`the F Launcher page is its own M3E homepage and its home screen customizes itself at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await mockNetwork(page);
    await ready(page, '/ZeroIchiba-Appshelf/');
    await page.locator('.card[href="#f-launcher"]').click();
    await page.locator('#f-launcher').getByRole('link', {name: 'くわしいページ'}).click();
    await expect(page).toHaveURL(/\/f-launcher\/$/);
    expect(new URL(page.url()).pathname).toBe('/f-launcher/');
    await expect(page.locator('h1')).toHaveText('F Launcher');
    await expect(page.locator('.fl-tagline')).toHaveText('自分らしく整える、穏やかなホーム画面');
    // サイトのツールバーやテーマ・タグは使わない
    await expect(page.locator('#toolbar')).toHaveCount(0);
    await expect(page.locator('.md-assist-chip, .app-chip')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
    // まだ配布していないので、ダウンロードは押せない
    await expect(page.getByRole('button', {name: /ダウンロード/})).toBeDisabled();
    // 主な機能は名前だけ（説明の文章は置かない）
    await expect(page.locator('.fl-feature h3').first()).toHaveText('セカンドスペース');
    await expect(page.locator('.fl-feature p')).toHaveCount(0);
    await expectFeatureTitlesInside(page);
    // 文字はすべて太字
    expect(await page.locator('h1, .fl-tagline, .fl-lead, .fl-feature h3, .fl-section-label, .fl-intro :is(h2, p), .fl-spec :is(dt, dd), .fl-actions :is(a, button), .fl-appbar a, .fl-footer').evaluateAll((elements) => elements.filter((element) => Number(getComputedStyle(element).fontWeight) < 700).map((element) => element.textContent.trim()))).toEqual([]);
    // 配布情報は、対応OS・バージョン・価格だけ
    await expect(page.locator('.fl-spec dt')).toHaveText(['対応OS', 'バージョン', '価格']);
    await expect(page.locator('.fl-spec dd')).toHaveText(['Android 4.4〜Android 17', '未公開', '無料']);
    // ホーム画面の見本: 文字は使わず、下の操作部品もない。カメラはパンチホール（丸）
    const phone = page.locator('#flPhone');
    expect(await phone.evaluate((element) => element.textContent.trim())).toBe('');
    await expect(page.locator('#flNow, #flAutoplay, input[name="flTemplate"], input[name="flStyle"]')).toHaveCount(0);
    const punch = await phone.locator('.fl-phone-punch').evaluate((element) => { const rect = element.getBoundingClientRect(); return [Math.round(rect.width), Math.round(rect.height), getComputedStyle(element).borderTopLeftRadius]; });
    expect(punch[0]).toBe(punch[1]);
    expect(punch[2]).toBe('50%');
    // 壁紙・テーマ・テンプレート・アイコンの並びが、それぞれ自動でランダムに入れかわる
    const state = (name) => phone.evaluate((element, key) => (key === 'template' ? element.querySelector('.fl-space').dataset.template : element.dataset[key]), name);
    await expect.poll(() => state('template'), {timeout: 8000}).not.toBe('deck');
    await expect.poll(() => state('style'), {timeout: 12000}).not.toBe('material');
    await expect.poll(() => state('wall'), {timeout: 14000}).not.toBe('puffy');
    // 自動で動き続けるので、見本を押すと止まる（もう一度押すと動く）
    await phone.click();
    await expect(phone).toHaveAttribute('aria-label', /止めています/);
    const snapshot = () => phone.evaluate((element) => `${element.dataset.wall}/${element.dataset.style}/${element.querySelector('.fl-space').dataset.template}/${[...element.querySelectorAll('.fl-lower-grid > *, .fl-dock > *')].map((item) => item.style.gridArea).join()}`);
    const paused = await snapshot();
    await page.waitForTimeout(5500);
    expect(await snapshot()).toBe(paused);
    await expectNoHorizontalOverflow(page);
    expect(await audit(page)).toEqual([]);
    await page.getByRole('navigation', {name: 'ほかのページ'}).getByRole('link', {name: '配布アプリ'}).click();
    await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
    await expect(page.locator('#store')).toBeVisible();
  });
}

for (const width of [320, 1440]) {
  test(`the DroidHub page uses the colors of the app and its window preview runs by itself at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await mockNetwork(page);
    await ready(page, '/ZeroIchiba-Appshelf/');
    await page.locator('.card[href="#droidhub"]').click();
    await page.locator('#droidhub').getByRole('link', {name: 'くわしいページ'}).click();
    await expect(page).toHaveURL(/\/droidhub\/$/);
    await expect(page.locator('h1')).toHaveText('DroidHub');
    await expect(page.locator('#toolbar')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 21, 19)');
    await expect(page.getByRole('button', {name: 'ダウンロード（準備中）'})).toBeDisabled();
    await expect(page.locator('.fl-feature h3').first()).toHaveText('エミュレーターの作成・起動・管理');
    await expect(page.locator('.fl-feature p')).toHaveCount(0);
    await expectFeatureTitlesInside(page);
    // 文字はすべて太字
    expect(await page.locator('h1, .fl-tagline, .fl-lead, .fl-feature h3, .fl-section-label, .fl-intro :is(h2, p), .fl-spec :is(dt, dd), .fl-actions :is(a, button), .fl-appbar a, .fl-footer').evaluateAll((elements) => elements.filter((element) => Number(getComputedStyle(element).fontWeight) < 700).map((element) => element.textContent.trim()))).toEqual([]);
    // 配布情報は、対応OS（Windows のみ）・バージョン・価格だけ
    await expect(page.locator('.fl-spec dt')).toHaveText(['対応OS', 'バージョン', '価格']);
    await expect(page.locator('.fl-spec dd')).toHaveText(['Windows', '未公開', '無料']);
    // 画面の見本: 文字は使わず、ダウンロード・端末の起動と画面・ナビゲーションが自動で動く
    const demo = page.locator('#dhDemo');
    expect(await demo.evaluate((element) => element.textContent.trim())).toBe('');
    await expect.poll(() => demo.evaluate((element) => element.dataset.screen), {timeout: 8000}).toBe('1');
    await expect.poll(() => demo.evaluate((element) => element.dataset.stage), {timeout: 14000}).not.toBe('0');
    await expect.poll(() => demo.evaluate((element) => element.dataset.rail), {timeout: 12000}).toBe('1');
    // 見本を押すと止まる
    await demo.click();
    await expect(demo).toHaveAttribute('aria-label', /止めています/);
    const snapshot = () => demo.evaluate((element) => `${element.dataset.stage}/${element.dataset.rail}/${element.dataset.screen}/${element.dataset.mirror}/${element.style.getPropertyValue('--dl')}/${[...element.querySelectorAll('.dh-card.is-device')].map((device) => device.dataset.run).join('')}`);
    const paused = await snapshot();
    await page.waitForTimeout(5500);
    expect(await snapshot()).toBe(paused);
    await expectNoHorizontalOverflow(page);
    expect(await audit(page)).toEqual([]);
    await page.getByRole('navigation', {name: 'ほかのページ'}).getByRole('link', {name: '配布アプリ'}).click();
    await expect(page).toHaveURL(/\/ZeroIchiba-Appshelf\/$/);
    await expect(page.locator('#store')).toBeVisible();
  });
}

test('with reduced motion, the DroidHub window preview starts paused', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, '/droidhub/');
  await expect(page.locator('#dhDemo')).toHaveAttribute('aria-label', /止めています/);
});

test('the icons follow the theme of the F Launcher home screen', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, '/f-launcher/');
  const phone = page.locator('#flPhone');
  const icon = phone.locator('.fl-lower-grid > .fl-icon').first();
  const look = () => icon.evaluate((element) => [getComputedStyle(element).borderTopLeftRadius, getComputedStyle(element).backgroundColor]);
  const material = await look();
  expect(material[0]).toBe('50%');
  await phone.evaluate((element) => { element.dataset.style = 'glass'; });
  await expect.poll(look).not.toEqual(material);
  await expect.poll(async () => (await look())[0]).toBe('26%');
});

test('with reduced motion, the F Launcher home screen starts paused', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockNetwork(page);
  await ready(page, '/f-launcher/');
  await expect(page.locator('#flPhone')).toHaveAttribute('aria-label', /止めています/);
});

test('the app pages lead back to the homepage the visitor came from', async ({page}) => {
  await mockNetwork(page);
  for (const home of ['/g/', '/v/']) {
    await ready(page, home);
    for (const url of ['/f-launcher/', '/droidhub/']) {
      await ready(page, url);
      await expect(page.locator('.fl-footer a[data-home]')).toHaveAttribute('href', home);
    }
  }
});
