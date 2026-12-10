import assert from 'node:assert/strict';
import path from 'node:path';
import esbuild from 'esbuild';
import { JSDOM } from 'jsdom';

console.log('--- Starting Multi-User Hub Frontend Isolation & Role UI Tests ---');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const react = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = react;

async function loadComponent(entryRelativePath) {
  const bundled = await esbuild.build({
    entryPoints: [path.resolve(entryRelativePath)],
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react-dom'],
    plugins: [
      {
        name: 'mock-contexts',
        setup(build) {
          build.onResolve({ filter: /(AuthContext|ThemeContext|DocumentContext)$/ }, (args) => ({
            path: args.path,
            namespace: 'mock-ctx',
          }));
          build.onLoad({ filter: /.*/, namespace: 'mock-ctx' }, (args) => {
            if (args.path.includes('AuthContext')) {
              return { contents: 'export function useAuth() { return globalThis.__TEST_AUTH__; }', loader: 'js' };
            }
            if (args.path.includes('ThemeContext')) {
              return { contents: 'export function useTheme() { return globalThis.__TEST_THEME__; }', loader: 'js' };
            }
            return { contents: 'export function useDocuments() { return globalThis.__TEST_DOCS__; }', loader: 'js' };
          });
        },
      },
    ],
  });

  const code = bundled.outputFiles[0].text
    .replace(/from\s*["']react["']/g, `from ${JSON.stringify(new URL('../node_modules/react/index.js', import.meta.url).href)}`)
    .replace(/from\s*["']react\/jsx-runtime["']/g, `from ${JSON.stringify(new URL('../node_modules/react/jsx-runtime.js', import.meta.url).href)}`);

  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const { LoginModal } = await loadComponent('src/components/auth/LoginModal.jsx');
const { SetupOwnerModal } = await loadComponent('src/components/auth/SetupOwnerModal.jsx');
const { Sidebar } = await loadComponent('src/components/layout/Sidebar.jsx');
const { DashboardView } = await loadComponent('src/views/DashboardView.jsx');

globalThis.__TEST_THEME__ = { isDark: false, toggleTheme: () => {} };
globalThis.__TEST_DOCS__ = {
  setSelectedCategory: () => {},
  setOnlyFavorites: () => {},
  setSearchQuery: () => {},
  searchQuery: '',
  recentSearches: [],
  allTags: [],
  documents: [],
  categories: [],
  stats: {
    totalDocs: 2,
    totalCategoriesCount: 5,
    favoriteDocs: [],
    recentUploads: [],
    frequentDocs: [],
    totalStorageBytes: 0,
    maxStorageBytes: 52428800,
    storagePercentage: 0,
  },
};

const rootEl = document.getElementById('root');
const root = createRoot(rootEl);

// 1. LoginModal removes owner-only restriction & offers generic user registration
globalThis.__TEST_AUTH__ = {
  login: async () => {},
  loginWithGitHub: async () => {},
  enterDemoMode: () => {},
  isConfigured: true,
};
await act(async () => {
  root.render(
    react.createElement(LoginModal, {
      onOpenSetupOwner: () => {},
      onOpenResetPassword: () => {},
      onOpenSetupGuide: () => {},
    })
  );
});
assert.equal(rootEl.textContent.includes('Authorized Owner Access Only'), false);
assert.equal(rootEl.textContent.includes('Create Vault Account'), true);
assert.equal(rootEl.querySelector('input[type="email"]').getAttribute('placeholder'), 'you@example.com');

// 2. SetupOwnerModal (registration modal) does not hardcode Waleed email/name
let signedUpArgs = null;
globalThis.__TEST_AUTH__ = {
  signupUser: async (email, password, fullName) => {
    signedUpArgs = { email, password, fullName };
  },
};
await act(async () => {
  root.render(react.createElement(SetupOwnerModal, { isOpen: true, onClose: () => {} }));
});
assert.equal(rootEl.textContent.includes('wa006514@gmail.com'), false);
assert.equal(rootEl.textContent.includes('Waleed Ahmed Siddiqui'), false);
assert.equal(rootEl.textContent.includes('Create Vault Account'), true);
const regInputs = rootEl.querySelectorAll('input');
assert.equal(regInputs[0].value, '');
assert.equal(regInputs[1].value, '');

// 3. Non-owner user UI: Sidebar hides Portfolio Management & Waleed identity; Dashboard greets Alice
globalThis.__TEST_AUTH__ = {
  user: { id: 'user-a', email: 'alice@example.com' },
  profile: { id: 'user-a', email: 'alice@example.com', full_name: 'Alice Example', is_owner: false, inactivity_timeout_minutes: 30 },
  isOwner: false,
  isDemoMode: false,
  logout: () => {},
};
await act(async () => {
  root.render(
    react.createElement(
      'div',
      null,
      react.createElement(Sidebar, {
        currentView: { view: 'dashboard', id: 'dashboard' },
        onNavigate: () => {},
        isCollapsed: false,
        setIsCollapsed: () => {},
        isOpenMobile: false,
        setIsOpenMobile: () => {},
        onOpenSetupGuide: () => {},
      }),
      react.createElement(DashboardView, {
        onOpenUpload: () => {},
        onPreviewDoc: () => {},
        onEditDoc: () => {},
        onDeleteDoc: () => {},
        onNavigateToCategory: () => {},
      })
    )
  );
});
assert.equal(rootEl.textContent.includes('Portfolio Management'), false, 'Non-owner must not see Portfolio Management');
assert.equal(rootEl.textContent.includes('About Me (Portfolio)'), false, 'Non-owner must not see Waleed portfolio tab');
assert.equal(rootEl.textContent.includes('Waleed'), false, 'Non-owner UI must not show hardcoded Waleed identity');
assert.equal(rootEl.textContent.includes('Alice Example'), true);
assert.equal(rootEl.textContent.includes('Welcome back, Alice Example!'), true);
assert.equal(rootEl.textContent.includes('Private Isolated Vault'), true);

// 4. Owner user UI: preserves Portfolio Management & owner experience
globalThis.__TEST_AUTH__ = {
  user: { id: 'owner-1', email: 'wa006514@gmail.com' },
  profile: { id: 'owner-1', email: 'wa006514@gmail.com', full_name: 'Waleed Ahmed Siddiqui', is_owner: true, inactivity_timeout_minutes: 15 },
  isOwner: true,
  isDemoMode: false,
  logout: () => {},
};
await act(async () => {
  root.render(
    react.createElement(Sidebar, {
      currentView: { view: 'dashboard', id: 'dashboard' },
      onNavigate: () => {},
      isCollapsed: false,
      setIsCollapsed: () => {},
      isOpenMobile: false,
      setIsOpenMobile: () => {},
      onOpenSetupGuide: () => {},
    })
  );
});
assert.equal(rootEl.textContent.includes('Portfolio Management'), true, 'Owner must still see Portfolio Management');
assert.equal(rootEl.textContent.includes('Waleed Ahmed Siddiqui'), true);

await act(async () => {
  root.unmount();
});
console.log('✓ Multi-user Login, Registration, Sidebar gating & Dashboard identity verified.');
console.log('--- ALL MULTI-USER HUB FRONTEND TESTS PASSED ---');
