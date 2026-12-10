import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

console.log('--- Starting Public Portfolio JSDOM Browser & XSS Behavioral Tests ---');

const portfolioDir = path.resolve('../Waleed-s_portfolio-main/Waleed-s_portfolio-main');
const html = fs.readFileSync(path.join(portfolioDir, 'index.html'), 'utf8');

const dom = new JSDOM(html, { url: 'https://waleedahmed-portfolio.netlify.app/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
window.__PORTFOLIO_DISABLE_AUTO_INIT__ = true;

// Verify M6: duplicate #form-status removed
assert.equal(document.querySelectorAll('#form-status').length, 1, 'Expected exactly 1 #form-status element');

const mod = await import(
  `file:///${path.join(portfolioDir, 'portfolio-supabase.js').replace(/\\/g, '/')}`
);

// 1. Test C2 + Fix C strict URL allowlist (rejects backslash protocol-relative variants)
for (const unsafe of [
  'JavaScript:alert(1)',
  'JAVASCRIPT:alert(1)',
  '  javascript:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html,<script>alert(1)</script>',
  '//evil.example.com/phish',
  '/\\evil.com',
  '\\\\evil.com',
  '\\evil.com',
  '\\//evil.com',
  'http:///\\evil.com',
  '../secret.pdf',
  'http://bad\u0000.com',
]) {
  assert.equal(mod.isSafeUrl(unsafe), false, `Unsafe URL must be rejected: ${unsafe}`);
}
for (const safe of [
  '#',
  'https://github.com/Waleed0334',
  'http://localhost:5173',
  'https://example.com/view?q=a\\b',
  'mailto:k252517@gmail.com',
  'tel:+923342912466',
  'waleed.png',
  'Waleed Ahmed (Resume).pdf',
]) {
  assert.equal(mod.isSafeUrl(safe), true, `Safe URL must be accepted: ${safe}`);
}
console.log('✓ Strict URL protocol allowlist blocked all XSS/scheme bypass payloads.');

// 2. Test H2: renderProfile(null) clears static personal details when profile is unpublished
mod.renderProfile(null);
assert.equal(document.getElementById('nav-brand').textContent, 'Portfolio');
assert.equal(document.getElementById('hero-profile-img').classList.contains('d-none'), true);
assert.equal(document.getElementById('hero-cv-link').classList.contains('d-none'), true);
assert.equal(document.getElementById('social-icons-list').children.length, 0);
assert.equal(document.getElementById('site-footer').textContent, '');
assert.ok(document.getElementById('contact-cards-grid').textContent.includes('unavailable'));
console.log('✓ Unpublished profile clears static HTML personal details cleanly.');

// 3. Test H6: renderProjects renders BOTH View Code and Live Demo + tech badges, and rejects unsafe links
mod.renderProjects(
  [
    {
      id: 'proj-1',
      title: 'Dual Link Project',
      description: 'Has both links',
      technologies: ['React', 'Supabase'],
      github_url: 'https://github.com/Waleed0334/demo',
      live_url: 'https://demo.example.com',
      has_managed_thumbnail: true,
      asset_version: 42,
    },
    {
      id: 'proj-xss',
      title: 'XSS Link Project',
      description: 'Should strip unsafe url',
      github_url: 'JavaScript:alert(1)',
    },
  ],
  'https://riujcltslmmrimjdgyor.supabase.co'
);
const projectLinks = Array.from(document.querySelectorAll('#projects-grid a')).map((a) => ({
  text: a.textContent,
  href: a.getAttribute('href'),
}));
assert.deepEqual(projectLinks, [
  { text: 'View Code', href: 'https://github.com/Waleed0334/demo' },
  { text: 'Live Demo', href: 'https://demo.example.com' },
]);
const thumbImg = document.querySelector('#projects-grid img');
assert.ok(thumbImg.getAttribute('src').includes('/functions/v1/serve-portfolio-asset?section=projects&id=proj-1&slot=thumbnail&v=42'));

// 4. Test conditional Experience & Achievements visibility (hidden when 0, visible when >=1)
mod.renderExperience([]);
assert.equal(document.getElementById('experience').classList.contains('d-none'), true);
assert.equal(document.getElementById('nav-experience-item').classList.contains('d-none'), true);

mod.renderExperience([{ company: 'Acme', role: 'Intern', date_range: '2026', responsibilities: ['Built CMS'] }]);
assert.equal(document.getElementById('experience').classList.contains('d-none'), false);
assert.equal(document.getElementById('nav-experience-item').classList.contains('d-none'), false);

// 5. Test H5: trailing reload queue executes second fetch when Realtime fires during loadInFlight
let fetchRound = 0;
let releaseFirstFetch;
const mockClient = {
  from: (viewName) => ({
    select: () => ({
      limit: () => ({
        maybeSingle: () =>
          new Promise((resolve) => {
            if (fetchRound === 1) {
              releaseFirstFetch = () => resolve({ data: null, error: null });
            } else {
              resolve({
                data: { id: 'p1', brand_name: 'Round 2', full_name: 'Waleed', headline: 'Updated', bio: 'Updated Bio' },
                error: null,
              });
            }
          }),
      }),
      order: async () => ({ data: [], error: null }),
    }),
  }),
};

const origFrom = mockClient.from;
mockClient.from = (viewName) => {
  if (viewName === 'public_portfolio_profile') fetchRound += 1;
  return origFrom(viewName);
};

const controller = mod.createPortfolioController({
  supabaseClient: mockClient,
  supabaseUrl: 'https://example.supabase.co',
});

const pFirst = controller.loadAndRenderPortfolio();
// Trigger overlapping reload while first load is still paused
await controller.loadAndRenderPortfolio();
releaseFirstFetch();
await pFirst;

assert.equal(fetchRound, 2, 'Trailing queued refresh must run after first in-flight load finishes');
assert.equal(document.getElementById('nav-brand').textContent, 'Round 2');
console.log('✓ Trailing reload queue, dual project links, and conditional sections verified in JSDOM.');
console.log('--- ALL PUBLIC PORTFOLIO JSDOM BEHAVIORAL TESTS PASSED ---');
