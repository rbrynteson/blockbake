import { escapeHtml } from '../render/html.js';
import { renderLinks } from './navigation.js';

/** Words in the cookie banner, unless the config has others. */
export const BANNER_TEXT = {
    text: 'We use cookies to see how people use this site. Is that OK?',
    accept: 'Accept',
    decline: 'Decline',
    settings: 'Cookie settings',
};

/** @param {import('../config/validate.js').LoadedConfig} config */
function usesGoogle({ analytics, domain }) {
    return Boolean(analytics.google && domain);
}

/**
 * Starts Google Analytics on the real site only, so previews and test addresses do not count as visits.
 * @param {import('../config/validate.js').LoadedConfig} config
 */
function startGoogle({ analytics, domain }) {
    // Both values were checked when the config was loaded, so they are safe inside a script.
    return `if (['${domain}', 'www.${domain}'].includes(location.hostname)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', '${analytics.google}');
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=${analytics.google}';
    document.head.append(script);
}`;
}

/**
 * Google Analytics for the page's head. With a cookie banner, the banner starts it instead.
 * @param {import('../config/validate.js').LoadedConfig} config
 */
export function googleAnalytics(config) {
    if (!usesGoogle(config) || config.analytics.cookieBanner) return '';
    return `<script>\n${startGoogle(config)}\n</script>`;
}

/**
 * Asks before Google Analytics starts. Nothing loads from Google until the visitor accepts.
 * Everything stays hidden without JavaScript, because then there are no cookies either.
 * @param {import('../config/validate.js').LoadedConfig} config
 * @param {import('./navigation.js').MenuItem[]} links Pages to read first, such as a privacy policy.
 */
export function cookieBanner(config, links) {
    const banner = config.analytics.cookieBanner;
    if (!usesGoogle(config) || !banner) return '';
    return `<p class="cookie-settings" hidden><button type="button">${escapeHtml(banner.settings)}</button></p>
<section class="cookie-banner" aria-label="${escapeHtml(banner.settings)}" tabindex="-1" hidden><div>
<p>${escapeHtml(banner.text)}${links.length ? ` ${renderLinks(links)}` : ''}</p>
<p><button type="button" value="no">${escapeHtml(banner.decline)}</button> <button type="button" value="yes">${escapeHtml(banner.accept)}</button></p>
</div></section>
<script>
{
    const key = 'cookie-choice';
    const year = 365 * 24 * 60 * 60 * 1000;
    const banner = document.querySelector('.cookie-banner');
    const settings = document.querySelector('.cookie-settings');
    const start = () => {
        ${startGoogle(config).replaceAll('\n', '\n        ')}
    };
    // Some browsers block storage. The banner then asks on every page.
    const read = () => {
        try {
            const [choice, time] = (localStorage.getItem(key) || '').split(' ');
            return Date.now() - time < year ? choice : '';
        } catch { return ''; }
    };
    const save = (choice) => {
        try { localStorage.setItem(key, choice + ' ' + Date.now()); } catch {}
    };
    const show = (asking) => {
        banner.hidden = !asking;
        settings.hidden = asking;
    };
    let running = false;
    const choice = read();
    if (choice === 'yes') {
        running = true;
        start();
    }
    show(!choice);
    settings.querySelector('button').addEventListener('click', () => {
        show(true);
        banner.focus();
    });
    banner.addEventListener('click', ({ target }) => {
        if (!target.value) return;
        save(target.value);
        show(false);
        settings.querySelector('button').focus({ preventScroll: true });
        if (target.value === 'yes' && !running) {
            running = true;
            start();
        } else if (target.value === 'no' && running) {
            // Google Analytics cannot be unloaded, so remove its cookies and start the page again.
            window['ga-disable-${config.analytics.google}'] = true;
            for (const cookie of document.cookie.split('; ')) {
                const name = cookie.split('=')[0];
                if (!name.startsWith('_ga')) continue;
                for (const domain of ['', '; domain=${config.domain}']) document.cookie = name + '=; max-age=0; path=/' + domain;
            }
            location.reload();
        }
    });
}
</script>`;
}
