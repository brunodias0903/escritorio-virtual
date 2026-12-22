#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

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
    'Uso: node desktop-audit.mjs <URL_LOCAL> [ROTAS...] [--login-user USER --login-pass PASS] [--assert]',
  );
  process.exit(1);
}

if (routes.length === 0) routes.push('/');

const VIEWPORTS = [
  {
    name: 'tablet-768x1024',
    options: {
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  },
  {
    name: 'notebook-1366x768',
    options: {
      viewport: { width: 1366, height: 768 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    },
  },
  {
    name: 'desktop-1920x1080',
    options: {
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    },
  },
];

const OUT_DIR = join(process.cwd(), 'audit-desktop-output');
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
    return el.tagName.toLowerCase() !== 'svg';
  };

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

  const vhUsages = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        const css = rule.cssText || '';
        if (/\b100vh\b/.test(css)) {
          vhUsages.push(css.slice(0, 100));
        }
      }
    } catch {
      // Cross-origin stylesheet
    }
  }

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
    clippedTextsCount: clippedTexts.length,
    clippedTexts,
    vhUsagesCount: vhUsages.length,
    vhUsages: vhUsages.slice(0, 15),
    transparentDialogsCount: transparentDialogs.length,
    transparentDialogs,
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

async function auditFullAppFlows(page, results, vpName, route, width) {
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

  const userInput = page.locator(
    'input[autocomplete="username"], input[type="email"], input[placeholder*="e-mail" i], input[placeholder*="usuário" i]',
  );
  const passInput = page.locator('input[type="password"]');
  if ((await userInput.count()) === 0 || (await passInput.count()) === 0)
    return;

  await userInput.first().fill(loginUser);
  await passInput.first().fill(loginPass);
  await page.locator('button[type="submit"]').first().click();

  const isCompact = width <= 820;
  await page
    .locator(
      isCompact
        ? '[aria-label="Trocar servidor"]'
        : '[aria-label="Ajuda e feedback"]',
    )
    .waitFor({ state: 'visible', timeout: 12000 })
    .catch(() => {});

  await dismissOverlays(page);
  await captureState(page, results, vpName, route, 'office_map');

  // Create Server modal
  if (isCompact) {
    if (await clickIfVisible(page.locator('[aria-label="Trocar servidor"]'))) {
      await captureState(page, results, vpName, route, 'drawer_servers');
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
  } else if (
    await clickIfVisible(page.locator('[aria-label="Criar novo servidor"]'))
  ) {
    await captureState(page, results, vpName, route, 'modal_create_server');
    await closeActiveModal(page);
  }

  // Calendar modal (Week view + New meeting form with room availability)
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

  // Help & Feedback modal
  if (await clickIfVisible(page.locator('[aria-label="Ajuda e feedback"]'))) {
    await captureState(page, results, vpName, route, 'modal_help_feedback');
    if (
      await clickIfVisible(
        page.getByRole('button', { name: /Todos os servidores/i }),
      )
    ) {
      await captureState(page, results, vpName, route, 'modal_help_global');
    }
    if (await clickIfVisible(page.getByRole('button', { name: /Nova/i }))) {
      await captureState(page, results, vpName, route, 'modal_help_new');
    }
    await closeActiveModal(page);
  }

  // Server Settings modal (4 tabs)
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
      if (await clickIfVisible(page.getByRole('button', { name: tabLabel }))) {
        await captureState(page, results, vpName, route, stateKey);
      }
    }
    await closeActiveModal(page);
  }

  // People tab
  if (isCompact) {
    if (await clickIfVisible(page.getByRole('button', { name: /Pessoas/i }))) {
      await captureState(page, results, vpName, route, 'tab_people');
    }
  } else if (
    await clickIfVisible(page.locator('[aria-label*="Pessoas" i]').first())
  ) {
    await captureState(page, results, vpName, route, 'tab_people');
  }

  // Account modal
  if (isCompact) {
    if (await clickIfVisible(page.getByRole('button', { name: /^Conta$/i }))) {
      await captureState(page, results, vpName, route, 'modal_account');
      if (
        await clickIfVisible(page.getByRole('tab', { name: /Notificações/i }))
      ) {
        await captureState(
          page,
          results,
          vpName,
          route,
          'modal_account_notifications',
        );
      }
      await closeActiveModal(page);
    }
  } else if (
    await clickIfVisible(page.locator('[aria-label="Perfil e conta"]'))
  ) {
    await captureState(page, results, vpName, route, 'modal_account');
    if (
      await clickIfVisible(page.getByRole('tab', { name: /Notificações/i }))
    ) {
      await captureState(
        page,
        results,
        vpName,
        route,
        'modal_account_notifications',
      );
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
          await auditFullAppFlows(
            page,
            results,
            vp.name,
            route,
            vp.options.viewport.width,
          );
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
        r.clippedTextsCount > 0 ||
        r.transparentDialogsCount > 0,
    );
    if (failures.length > 0) {
      console.error(
        'Desktop/Tablet QA assertions failed:',
        JSON.stringify(
          failures.map((f) => ({
            viewport: f.viewport,
            state: f.state,
            horizontalOverflow: f.horizontalOverflow,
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
