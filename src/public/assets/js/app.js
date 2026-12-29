import { createAppSettings, initOJ, initTheme } from '../../vendor/oli-designsystem/index.js';
import i18next from '../../vendor/i18next/index.js';
import { appName, version } from './identity.js';

const resources = {
    en: {
        translation: {
            navigation: 'Main navigation',
            overview: 'Overview',
            settings: 'Settings',
            collapse: 'Collapse sidebar',
            expand: 'Expand sidebar',
            version: 'Version {{version}}',
            language: 'Language',
            activeLanguage: 'English',
            theme: 'Current theme',
            darkTheme: 'Dark theme',
            light: 'Light',
            dark: 'Dark',
            openSettings: 'Open settings',
        },
    },
    de: {
        translation: {
            navigation: 'Hauptnavigation',
            overview: 'Übersicht',
            settings: 'Einstellungen',
            collapse: 'Seitenleiste einklappen',
            expand: 'Seitenleiste ausklappen',
            version: 'Version {{version}}',
            language: 'Sprache',
            activeLanguage: 'Deutsch',
            theme: 'Aktuelles Design',
            darkTheme: 'Dunkles Design',
            light: 'Hell',
            dark: 'Dunkel',
            openSettings: 'Einstellungen öffnen',
        },
    },
};

const root = document.documentElement;
const sidebar = document.querySelector('[data-oj-sidebar]');
const main = document.querySelector('main');
const overview = document.querySelector('#overview');
const preferences = document.querySelector('#settings');
const disposeTheme = initTheme(document);
const settings = createAppSettings({
    appName,
    version,
    logo: './vendor/app-icon.svg',
    defaultLanguage: /^de(-|$)/i.test(navigator.language) ? 'de' : 'en',
    languageStorageKey: `${appName}.language`,
});

await i18next.init({
    resources,
    lng: settings.language(),
    fallbackLng: 'en',
    supportedLngs: ['de', 'en'],
    interpolation: { escapeValue: false },
});

function renderTheme() {
    document.querySelector('#theme').textContent = i18next.t(root.dataset.ojTheme);
}

function translate() {
    root.lang = i18next.resolvedLanguage;
    for (const element of document.querySelectorAll('[data-i18n]')) {
        element.textContent = i18next.t(element.dataset.i18n);
    }
    for (const element of document.querySelectorAll('[data-label]')) {
        element.setAttribute('aria-label', i18next.t(element.dataset.label));
    }
    document.querySelector('#version').textContent = i18next.t('version', { version });
    renderTheme();
}

function showView() {
    const active = location.hash === '#settings' ? preferences : overview;
    overview.hidden = active !== overview;
    preferences.hidden = active !== preferences;
    for (const link of sidebar.querySelectorAll('a')) {
        if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    main.scrollTop = 0;
}

document.title = appName;
for (const name of document.querySelectorAll('[data-app-name]')) name.textContent = appName;
sidebar.dataset.ojSidebarStorageKey = `${appName}.sidebar.collapsed`;
if (matchMedia('(width < 36rem)').matches) sidebar.dataset.ojCollapsed = 'true';
translate();
preferences.append(settings.node);
showView();
const disposeUI = initOJ(document);
const events = new AbortController();
const { signal } = events;
root.addEventListener('oj:themechange', renderTheme, { signal });
settings.node.addEventListener(
    'oj:languagechange',
    async event => {
        await i18next.changeLanguage(event.detail.language);
        translate();
    },
    { signal }
);
window.addEventListener(
    'hashchange',
    () => {
        showView();
        main.focus();
    },
    { signal }
);
window.addEventListener(
    'pagehide',
    event => {
        if (event.persisted) return;
        events.abort();
        disposeUI();
        settings.dispose();
        settings.node.remove();
        disposeTheme();
    },
    { signal }
);
root.dataset.ready = 'true';
