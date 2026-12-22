#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices } from 'playwright';

const args = process.argv.slice(2);
let baseUrl = '';
const routes = [];
let loginUser = '';
let loginPass = '';
let assertClean = false;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--login-user' && args[i + 1]) {
    loginUser = args[++i];
  } else if (arg === '--login-pass' && args[i + 1]) {
    loginPass = args[++i];
  } else if (arg === '--assert') {
    assertClean = true;
  } else if (!baseUrl && /^https?:\/\//i.test(arg)) {
    baseUrl = arg.replace(/\/+$/, '');
  } else if (arg) {
    routes.push(arg.startsWith('/') ? arg : `/${arg}`);
  }
}

if (!baseUrl) {
  console.error(
    'Uso: node mobile-audit.mjs <URL_LOCAL> [ROTAS...] [--login-user USER --login-pass PASS]',
  );
  process.exit(1);
}

if (routes.length === 0) routes.push('/');

const VIEWPORTS = [
  {
    name: 'android-360x800',
    options: {
      viewport: { width: 360, height: 800 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: devices['Pixel 5'].userAgent,
    },
  },
  {
    name: 'iphone-390x844',
    options: {
      ...devices['iPhone 13'],
      viewport: { width: 390, height: 844 },
    },
  },
];

const OUT_DIR = join(process.cwd(), 'audit-mobile-output');
mkdirSync(OUT_DIR, { recursive: true });

const slugify = (text) =>
  text === '/'
    ? 'root'
    : text
        .replace(/^\/+/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'root';

const inspectPageDom = () => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const docEl = document.documentElement;
  const scrollWidth = docEl.scrollWidth;
  const scrollHeight = docEl.scrollHeight;

  const describe = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls =
      typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : '';
    const aria = el.getAttribute('aria-label');
    const text = (el.textContent || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    return `${tag}${id}${cls}${aria ? `[aria="${aria}"]` : text ? `("${text}")` : ''}`;
  };

  const isVisible = (el) => {
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      parseFloat(style.opacity) === 0
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const isInsideClippedSvg = (el) => {
    const svg = el.closest('svg');
    if (!svg) return false;
    const tag = el.tagName.toLowerCase();
    return tag !== 'svg';
  };

  // 1. Horizontal overflow elements (excluding decorative SVG primitives clipped by parent)
  const overflowElements = [];
  for (const el of document.querySelectorAll('*')) {
    if (!isVisible(el) || isInsideClippedSvg(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) {
      overflowElements.push({
        selector: describe(el),
        left: Math.round(r.left),
        right: Math.round(r.right),
        width: Math.round(r.width),
      });
      if (overflowElements.length >= 20) break;
    }
  }

  // 2. Small texts (< 12px) — excluding map SVG labels
  const smallTexts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seenSmallText = new Set();
  let textNode;
  while ((textNode = walker.nextNode())) {
    const raw = (textNode.textContent || '').trim();
    if (!raw) continue;
    const parent = textNode.parentElement;
    if (!parent || !isVisible(parent) || isInsideClippedSvg(parent)) continue;
    const fontSize = parseFloat(window.getComputedStyle(parent).fontSize);
    if (fontSize < 12) {
      const key = `${describe(parent)}@${fontSize}`;
      if (!seenSmallText.has(key)) {
        seenSmallText.add(key);
        smallTexts.push({
          selector: describe(parent),
          fontSize: Number(fontSize.toFixed(1)),
          sample: raw.slice(0, 40),
        });
      }
    }
  }

  // 3. Inputs < 16px (triggers iOS Safari auto-zoom)
  const smallInputs = [];
  for (const el of document.querySelectorAll('input, select, textarea')) {
    if (!isVisible(el)) continue;
    if (el.type === 'hidden' || el.type === 'checkbox' || el.type === 'radio') {
      continue;
    }
    const fontSize = parseFloat(window.getComputedStyle(el).fontSize);
    if (fontSize < 16) {
      smallInputs.push({
        selector: describe(el),
        type: el.type || el.tagName.toLowerCase(),
        fontSize: Number(fontSize.toFixed(1)),
      });
    }
  }

  // 4. Clipped / truncated texts
  const clippedTexts = [];
  for (const el of document.querySelectorAll(
    'p, span, div, h1, h2, h3, h4, label, button, a',
  )) {
    if (!isVisible(el)) continue;
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'hidden' || style.overflow === 'hidden') &&
      el.clientWidth > 0 &&
      el.scrollWidth > el.clientWidth + 2 &&
      style.textOverflow !== 'ellipsis'
    ) {
      clippedTexts.push({
        selector: describe(el),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      });
      if (clippedTexts.length >= 20) break;
    }
  }

  // 5. Touch targets < 44x44 and crowded touch targets (< 8px gap)
  const interactive = [];
  for (const el of document.querySelectorAll(
    'button, a, [role="button"], input, select, textarea',
  )) {
    if (!isVisible(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > vh * 2) continue;
    interactive.push({ el, rect, selector: describe(el) });
  }

  const smallTouchTargets = [];
  for (const item of interactive) {
    const w = Math.round(item.rect.width);
    const h = Math.round(item.rect.height);
    if (w < 44 || h < 44) {
      smallTouchTargets.push({
        selector: item.selector,
        width: w,
        height: h,
      });
    }
  }

  const crowdedTouchTargets = [];
  for (let i = 0; i < interactive.length; i++) {
    for (let j = i + 1; j < interactive.length; j++) {
      const a = interactive[i].rect;
      const b = interactive[j].rect;
      const dx = Math.max(0, b.left - a.right, a.left - b.right);
      const dy = Math.max(0, b.top - a.bottom, a.top - b.bottom);
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 8) {
        crowdedTouchTargets.push({
          a: interactive[i].selector,
          b: interactive[j].selector,
          gapPx: Number(dist.toFixed(1)),
        });
        if (crowdedTouchTargets.length >= 20) break;
      }
    }
    if (crowdedTouchTargets.length >= 20) break;
  }

  // 6. Inspect stylesheets for 100vh vs 100dvh and env(safe-area-inset-*)
  const vhUsages = [];
  let safeAreaCssRules = 0;
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        const css = rule.cssText || '';
        if (/\b100vh\b/.test(css)) {
          vhUsages.push(css.slice(0, 100));
        }
        if (/safe-area-inset-/.test(css)) {
          safeAreaCssRules++;
        }
      }
    } catch {
      // Cross-origin stylesheet
    }
  }

  const viewportMeta =
    document.querySelector('meta[name="viewport"]')?.getAttribute('content') ||
    '';
  const manifestHref =
    document.querySelector('link[rel="manifest"]')?.getAttribute('href') ||
    null;
  const appleCapable =
    document
      .querySelector('meta[name="apple-mobile-web-app-capable"]')
      ?.getAttribute('content') ||
    document
      .querySelector('meta[name="mobile-web-app-capable"]')
      ?.getAttribute('content') ||
    null;

  const parseBgAlpha = (el) => {
    if (!el || !isVisible(el)) return 0;
    const bg = window.getComputedStyle(el).backgroundColor;
    if (!bg || bg === 'transparent') return 0;
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!match) return 0;
    return match[4] !== undefined ? Number(match[4]) : 1;
  };

  const transparentDialogs = [];
  for (const dialog of document.querySelectorAll('[role="dialog"]')) {
    if (!isVisible(dialog)) continue;
    const dialogAlpha = parseBgAlpha(dialog);
    const childAlpha = parseBgAlpha(dialog.firstElementChild);
    if (Math.max(dialogAlpha, childAlpha) < 0.85) {
      const target = dialog.firstElementChild || dialog;
      transparentDialogs.push({
        selector: describe(target),
        backgroundColor: window.getComputedStyle(target).backgroundColor,
      });
    }
  }

  return {
    viewport: { width: vw, height: vh },
    document: { scrollWidth, scrollHeight },
    horizontalOverflow: scrollWidth > vw + 1,
    overflowPx: Math.max(0, scrollWidth - vw),
    overflowElements,
    smallTextsCount: smallTexts.length,
    smallTexts: smallTexts.slice(0, 20),
    smallInputsCount: smallInputs.length,
    smallInputs,
    clippedTextsCount: clippedTexts.length,
    clippedTexts,
    smallTouchTargetsCount: smallTouchTargets.length,
    smallTouchTargets: smallTouchTargets.slice(0, 25),
    crowdedTouchTargetsCount: crowdedTouchTargets.length,
    crowdedTouchTargets,
    vhUsagesCount: vhUsages.length,
    vhUsages: vhUsages.slice(0, 15),
    transparentDialogsCount: transparentDialogs.length,
    transparentDialogs,
    safeAreaSupport: {
      viewportFitCover: /viewport-fit\s*=\s*cover/i.test(viewportMeta),
      viewportMeta,
      safeAreaCssRules,
      manifestHref,
      appleCapable,
    },
  };
};

async function captureState(page, results, vpName, route, stateName) {
  await page.waitForTimeout(350);
  const metrics = await page.evaluate(inspectPageDom);
  const label = `${vpName}_${slugify(route)}_${slugify(stateName)}`;
  await page.screenshot({
    path: join(OUT_DIR, `${label}_viewport.png`),
    fullPage: false,
  });
  await page.screenshot({
    path: join(OUT_DIR, `${label}_full.png`),
    fullPage: true,
  });
  results.push({
    viewport: vpName,
    route,
    state: stateName,
    ...metrics,
  });
}

async function clickIfVisible(locator) {
  try {
    if ((await locator.count()) > 0 && (await locator.first().isVisible())) {
      await locator.first().click({ timeout: 3000 });
      return true;
    }
  } catch {
    // ignore transient interaction errors
  }
  return false;
}

async function dismissOverlays(page) {
  await clickIfVisible(page.getByRole('button', { name: 'Verificar depois' }));
  await clickIfVisible(page.getByRole('button', { name: 'Entendi' }));
  await clickIfVisible(
    page.locator('[aria-label="Fechar recomendação por enquanto"]'),
  );
  await clickIfVisible(page.locator('[aria-label="Fechar dicas"]'));
}

async function closeActiveModal(page) {
  if (await clickIfVisible(page.locator('[aria-label="Fechar"]').last())) {
    return;
  }
  await page.keyboard.press('Escape').catch(() => {});
}

async function auditFullAppFlows(page, results, vpName, route) {
  // 1. Register flow (dismiss install banner if covering bottom link)
  await clickIfVisible(
    page.locator('[aria-label="Fechar recomendação por enquanto"]'),
  );
  if (await clickIfVisible(page.getByRole('button', { name: 'Cadastre-se' }))) {
    await captureState(page, results, vpName, route, 'auth_register');
    await page.goto(`${baseUrl}${route}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page
      .locator('button[type="submit"]')
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => {});
  }

  // 2. Login
  const userInput = page.locator(
    'input[autocomplete="username"], input[type="email"], input[placeholder*="e-mail" i], input[placeholder*="usuário" i]',
  );
  const passInput = page.locator('input[type="password"]');
  if ((await userInput.count()) === 0 || (await passInput.count()) === 0)
    return;

  await userInput.first().fill(loginUser);
  await passInput.first().fill(loginPass);
  await page.locator('button[type="submit"]').first().click();
  await page
    .locator('[aria-label="Trocar servidor"]')
    .waitFor({ state: 'visible', timeout: 12000 })
    .catch(() => {});

  // 3. Clean office map
  await dismissOverlays(page);
  await captureState(page, results, vpName, route, 'office_map');

  // 4. Server switcher drawer & Create server modal & Server Settings
  if (await clickIfVisible(page.locator('[aria-label="Trocar servidor"]'))) {
    await captureState(page, results, vpName, route, 'drawer_servers');
    if (
      await clickIfVisible(
        page.locator('[aria-label*="Configurações" i]').first(),
      )
    ) {
      await captureState(
        page,
        results,
        vpName,
        route,
        'modal_server_settings_members',
      );
      for (const [tabLabel, stateKey] of [
        [/Canais/i, 'modal_server_settings_channels'],
        [/Geral/i, 'modal_server_settings_general'],
        [/Acessos|convites/i, 'modal_server_settings_invites'],
      ]) {
        if (
          await clickIfVisible(page.getByRole('button', { name: tabLabel }))
        ) {
          await captureState(page, results, vpName, route, stateKey);
        }
      }
      await closeActiveModal(page);
    } else if (
      await clickIfVisible(
        page.getByRole('button', { name: /Criar ou entrar com convite/i }),
      )
    ) {
      await captureState(page, results, vpName, route, 'modal_create_server');
      await closeActiveModal(page);
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
  }

  // Re-open drawer for Create Server modal if Server Settings ran first
  if (await clickIfVisible(page.locator('[aria-label="Trocar servidor"]'))) {
    if (
      await clickIfVisible(
        page.getByRole('button', { name: /Criar ou entrar com convite/i }),
      )
    ) {
      await captureState(page, results, vpName, route, 'modal_create_server');
      await closeActiveModal(page);
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
  }

  // 5. Help & Feedback modal (Guia, Feedback list, Global view, New ticket)
  if (await clickIfVisible(page.locator('[aria-label="Ajuda e feedback"]'))) {
    await captureState(page, results, vpName, route, 'modal_help_feedback');
    if (await clickIfVisible(page.getByRole('tab', { name: /Guia/i }))) {
      await captureState(page, results, vpName, route, 'modal_help_guide');
      await clickIfVisible(page.getByRole('tab', { name: /Feedback/i }));
    }
    if (
      await clickIfVisible(
        page.getByRole('button', { name: /Todos os servidores/i }),
      )
    ) {
      await captureState(page, results, vpName, route, 'modal_help_global');
    }
    if (
      await clickIfVisible(page.getByRole('button', { name: /Nova|Enviar/i }))
    ) {
      await captureState(page, results, vpName, route, 'modal_help_new');
    }
    await closeActiveModal(page);
  }

  // 5b. Calendar modal (Week view + New meeting form)
  if (
    await clickIfVisible(page.locator('[aria-label*="Calendário" i]').first())
  ) {
    await captureState(page, results, vpName, route, 'modal_calendar');
    if (
      await clickIfVisible(page.getByRole('button', { name: /Nova reunião/i }))
    ) {
      await captureState(page, results, vpName, route, 'modal_calendar_new');
    }
    if (
      !(await clickIfVisible(page.locator('[aria-label="Fechar calendário"]')))
    ) {
      await closeActiveModal(page);
    }
  }

  // 6. Theme modal
  if (await clickIfVisible(page.locator('[aria-label="Aparência e tema"]'))) {
    await captureState(page, results, vpName, route, 'modal_theme');
    await closeActiveModal(page);
  }

  // 7. Chat tab + channel view + Server Settings modal (4 tabs)
  if (await clickIfVisible(page.getByRole('button', { name: /Chat/i }))) {
    await captureState(page, results, vpName, route, 'tab_chat');

    // Open #geral if listed
    if (await clickIfVisible(page.getByRole('button', { name: /geral/i }))) {
      await captureState(page, results, vpName, route, 'tab_chat_channel');
    }

    // Open Server Settings from header gear
    if (
      await clickIfVisible(
        page.locator('[aria-label*="Configurações" i]').first(),
      )
    ) {
      await captureState(
        page,
        results,
        vpName,
        route,
        'modal_server_settings_members',
      );
      for (const [tabLabel, stateKey] of [
        [/Canais/i, 'modal_server_settings_channels'],
        [/Geral/i, 'modal_server_settings_general'],
        [/Acessos|convites/i, 'modal_server_settings_invites'],
      ]) {
        if (
          await clickIfVisible(page.getByRole('button', { name: tabLabel }))
        ) {
          await captureState(page, results, vpName, route, stateKey);
        }
      }
      await closeActiveModal(page);
    }
  }

  // 8. People tab
  if (await clickIfVisible(page.getByRole('button', { name: /Pessoas/i }))) {
    await captureState(page, results, vpName, route, 'tab_people');
  }

  // 9. Account tab (AccountModal)
  if (await clickIfVisible(page.getByRole('button', { name: /^Conta$/i }))) {
    await captureState(page, results, vpName, route, 'modal_account');
    for (const [tabLabel, stateKey] of [
      [/Segurança|2FA/i, 'modal_account_security'],
      [/Notificações/i, 'modal_account_notifications'],
      [/Aparência|Inclusão|Acessibilidade/i, 'modal_account_accessibility'],
    ]) {
      if (
        (await clickIfVisible(page.getByRole('tab', { name: tabLabel }))) ||
        (await clickIfVisible(page.getByRole('button', { name: tabLabel })))
      ) {
        await captureState(page, results, vpName, route, stateKey);
      }
    }
    await closeActiveModal(page);
  }
}

async function runAudit() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext(vp.options);
      const page = await context.newPage();

      for (const route of routes) {
        const url = `${baseUrl}${route}`;
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page
          .locator('button[type="submit"], main')
          .first()
          .waitFor({ state: 'visible', timeout: 20000 })
          .catch(() => {});
        await captureState(page, results, vp.name, route, 'initial_login');

        if (loginUser && loginPass) {
          await auditFullAppFlows(page, results, vp.name, route);
        }
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const reportPath = join(OUT_DIR, 'report.json');
  writeFileSync(
    reportPath,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), baseUrl, results },
      null,
      2,
    ),
  );
  console.log(`Audit complete. Report written to ${reportPath}`);

  if (assertClean) {
    const failures = results.filter(
      (r) =>
        r.horizontalOverflow ||
        r.smallInputsCount > 0 ||
        r.clippedTextsCount > 0 ||
        r.transparentDialogsCount > 0,
    );
    if (failures.length > 0) {
      console.error(
        'Mobile QA assertions failed:',
        JSON.stringify(
          failures.map((f) => ({
            viewport: f.viewport,
            state: f.state,
            horizontalOverflow: f.horizontalOverflow,
            smallInputsCount: f.smallInputsCount,
            clippedTextsCount: f.clippedTextsCount,
            transparentDialogsCount: f.transparentDialogsCount,
          })),
          null,
          2,
        ),
      );
      process.exit(1);
    }
  }
}

runAudit().catch((err) => {
  console.error('Audit failed:', err);
  process.exit(1);
});
