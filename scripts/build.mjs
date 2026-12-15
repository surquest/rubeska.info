// Static site generator: templates + JSON i18n + Markdown -> dist/ (GitHub Pages)
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');

const readText = (path) => readFile(path, 'utf8');
const readJson = async (path) => JSON.parse(await readText(path));
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);

async function writeOut(relPath, content) {
  const target = join(DIST, relPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

// ---------------------------------------------------------------------------
// Template engine: {{ path }} (escaped), {{{ path }}} (raw), {{> partial }}
// ---------------------------------------------------------------------------
const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function lookup(ctx, path) {
  const value = path.split('.').reduce((obj, key) => (obj == null ? undefined : obj[key]), ctx);
  if (value === undefined) throw new Error(`Template value not found: "${path}"`);
  return value;
}

function render(template, ctx, partials = {}, depth = 0) {
  if (depth > 10) throw new Error('Partial recursion too deep');
  return template
    .replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, name) => {
      if (!(name in partials)) throw new Error(`Partial not found: "${name}"`);
      return render(partials[name], ctx, partials, depth + 1).trim();
    })
    .replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, path) => String(lookup(ctx, path)))
    .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => escapeHtml(lookup(ctx, path)));
}

function interpolateDeep(value, ctx) {
  if (typeof value === 'string') return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => String(lookup(ctx, path)));
  if (Array.isArray(value)) return value.map((v) => interpolateDeep(v, ctx));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolateDeep(v, ctx)]));
  }
  return value;
}

function flattenTranslationGroups(groups, section, lang) {
  const result = {};
  for (const [group, entries] of Object.entries(groups)) {
    for (const [key, value] of Object.entries(entries)) {
      if (Object.hasOwn(result, key)) {
        throw new Error(`Duplicate translation key: ${lang}.${section}.${group}.${key}`);
      }
      result[key] = value;
    }
  }
  return result;
}

async function loadPartials() {
  const dir = join(SRC, 'templates', 'partials');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.html'));
  const entries = await Promise.all(files.map(async (f) => [f.replace(/\.html$/, ''), await readText(join(dir, f))]));
  return Object.fromEntries(entries);
}

// ---------------------------------------------------------------------------
// Markdown documents (front matter + body split into numbered sections)
// ---------------------------------------------------------------------------
function parseFrontMatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: source };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx < 1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    data[key] = value;
  }
  return { data, body: source.slice(match[0].length) };
}

const stripTags = (html) => html.replace(/<[^>]+>/g, '');

function renderMarkdownDoc(source, ctx, partials) {
  const { data, body } = parseFrontMatter(source);
  // Partials must stay on one line so they remain inline inside Markdown list items.
  const inlinePartials = Object.fromEntries(
    Object.entries(partials).map(([k, v]) => [k, v.replace(/>\s+</g, '><').replace(/\s*\n\s*/g, ' ')]),
  );
  const html = marked.parse(render(body, ctx, inlinePartials), { gfm: true });

  const toc = [];
  const chunks = html.split(/(?=<h2>)/);
  const sections = chunks.map((chunk) => {
    const heading = chunk.match(/^<h2>([\s\S]*?)<\/h2>/);
    if (!heading) return chunk;
    const id = `sec-${toc.length + 1}`;
    toc.push({ id, html: heading[1] });
    return `<section id="${id}" class="gdpr-section" aria-labelledby="${id}-title">${chunk.replace('<h2>', `<h2 id="${id}-title">`)}</section>`;
  });

  const meta = interpolateDeep(data, ctx);
  if (meta.effective && sections.length) {
    const last = sections.length - 1;
    sections[last] = sections[last].replace(/<\/section>$/, `<p class="effective-date">${escapeHtml(meta.effective)}</p></section>`);
  }

  return {
    title: meta.title || '',
    subtitle: meta.subtitle || '',
    noteHtml: meta.note ? `<p class="lang-legal-note">${marked.parseInline(meta.note)}</p>` : '',
    tocHtml: toc.map((s) => `<li><a href="#${s.id}" class="toc-link">${s.html}</a></li>`).join('\n      '),
    bodyHtml: sections.join('\n'),
    plainTitles: toc.map((s) => stripTags(s.html)),
  };
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------
const minifyCss = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .trim();

async function buildAssets() {
  const stylesDir = join(SRC, 'styles');
  const files = await readdir(stylesDir);
  const bundleFiles = files.filter((f) => /^\d{2}-.*\.css$/.test(f)).sort();
  const bundle = minifyCss((await Promise.all(bundleFiles.map((f) => readText(join(stylesDir, f))))).join('\n'));
  const printCss = minifyCss(await readText(join(stylesDir, 'print.css')));
  const noscriptCss = minifyCss(await readText(join(stylesDir, 'noscript.css')));
  await writeOut('styles/main.css', bundle);
  await writeOut('styles/print.css', printCss);
  await writeOut('styles/noscript.css', noscriptCss);

  const jsDir = join(SRC, 'javascript');
  const jsFiles = (await readdir(jsDir)).filter((f) => f.endsWith('.js')).sort();
  const jsSources = await Promise.all(jsFiles.map((f) => readText(join(jsDir, f))));
  await Promise.all(jsFiles.map((f, i) => writeOut(`javascript/${f}`, jsSources[i])));

  await cp(join(SRC, 'static'), DIST, { recursive: true });

  return {
    css: `/styles/main.css?v=${hash(bundle)}`,
    printCss: `/styles/print.css?v=${hash(printCss)}`,
    noscriptCss: `/styles/noscript.css?v=${hash(noscriptCss)}`,
    js: `/javascript/main.js?v=${hash(jsSources.join(''))}`,
  };
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
const jsonForScript = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

function urlFor(site, i18n, pageKey) {
  const { path } = site.pages[pageKey];
  return path === '/' ? `${i18n.pathPrefix}/` : `${i18n.pathPrefix}${path}`;
}

const fileForUrl = (url) => (url.endsWith('/') ? `${url.slice(1)}index.html` : `${url.slice(1)}.html`);

function buildJsonLd(site, i18n, pageKey, ctx, doc) {
  const { org } = site;
  const homeUrl = `${site.origin}${urlFor(site, i18n, 'home')}`;
  const organization = {
    '@type': 'Organization',
    '@id': `${site.origin}/#organization`,
    name: org.legalName,
    alternateName: i18n.ui.brandName,
    legalName: org.legalName,
    url: `${site.origin}/`,
    identifier: { '@type': 'PropertyValue', propertyID: 'IČO', value: org.ico.replace(/\s/g, '') },
    address: {
      '@type': 'PostalAddress',
      streetAddress: org.address.street,
      addressLocality: `${i18n.address.city.replace(/\s*\d+$/, '')} – ${org.address.district}`,
      postalCode: org.address.postalCode,
      addressCountry: org.address.countryCode,
    },
  };
  const graph =
    pageKey === 'home'
      ? [organization]
      : [
          {
            '@type': 'WebPage',
            name: doc ? doc.title : ctx.page.title,
            url: ctx.page.canonical,
            inLanguage: i18n.lang,
            publisher: { '@id': organization['@id'] },
            breadcrumb: {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: i18n.ui.navHome, item: homeUrl },
                { '@type': 'ListItem', position: 2, name: i18n.ui.navGdpr, item: ctx.page.canonical },
              ],
            },
          },
        ];
  return `<script type="application/ld+json">${jsonForScript({ '@context': 'https://schema.org', '@graph': graph })}</script>`;
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });

  const site = await readJson(join(SRC, 'data', 'site.json'));
  const host = new URL(site.origin).host;
  const baseCtx = { origin: site.origin, host, org: site.org };
  const locales = {};
  for (const lang of site.languages) {
    const locale = interpolateDeep(await readJson(join(SRC, 'i18n', `${lang}.json`)), baseCtx);
    locales[lang] = {
      ...locale,
      ui: flattenTranslationGroups(locale.ui, 'ui', lang),
      js: flattenTranslationGroups(locale.js, 'js', lang),
    };
  }

  const partials = await loadPartials();
  const layout = await readText(join(SRC, 'templates', 'layout.html'));
  const assets = await buildAssets();
  const sitemapEntries = [];

  const pageKeys = [...Object.keys(site.pages), 'notFound'];

  for (const lang of site.languages) {
    const i18n = locales[lang];
    const seat = `${site.org.address.street}, ${site.org.address.district}, ${site.org.address.postalCode} ${i18n.address.city}`;

    for (const pageKey of pageKeys) {
      const isNotFound = pageKey === 'notFound';
      if (isNotFound && lang !== site.defaultLang) continue;

      const pageDef = site.pages[pageKey] || { template: '404' };
      const url = isNotFound ? '/404' : urlFor(site, i18n, pageKey);
      const canonical = `${site.origin}${url}`;
      const altUrls = Object.fromEntries(
        site.languages.map((l) => [l, urlFor(site, locales[l], isNotFound ? 'home' : pageKey)]),
      );

      const headLinks = isNotFound
        ? ''
        : [
            `<link rel="canonical" href="${canonical}">`,
            ...site.languages.map((l) => `<link rel="alternate" hreflang="${l}" href="${site.origin}${altUrls[l]}">`),
            `<link rel="alternate" hreflang="x-default" href="${site.origin}${altUrls[site.defaultLang]}">`,
          ].join('\n  ');

      const langSwitch = site.languages
        .map((l) => {
          const current = l === lang ? 'true' : 'false';
          return `<a href="${altUrls[l]}" class="lang-link" lang="${l}" hreflang="${l}" data-set-lang="${l}" aria-current="${current}">${locales[l].short}</a>`;
        })
        .join('\n          ');

      const ctx = {
        ...baseCtx,
        site,
        lang,
        locale: i18n.locale,
        ui: i18n.ui,
        js: i18n.js,
        address: i18n.address,
        seat,
        seatFull: i18n.address.country ? `${seat}, ${i18n.address.country}` : seat,
        assets,
        page: {
          title: i18n.meta[pageKey].title,
          description: i18n.meta[pageKey].description,
          canonical,
          robots: isNotFound ? 'noindex, follow' : 'index, follow, max-image-preview:large',
          headLinks,
          langSwitch,
          links: Object.fromEntries(Object.keys(site.pages).map((k) => [k, urlFor(site, i18n, k)])),
          current: Object.fromEntries(Object.keys(site.pages).map((k) => [k, k === pageKey ? 'page' : 'false'])),
          jsonLd: '',
          appConfig: jsonForScript({
            lang,
            strings: i18n.js,
            langPaths: altUrls,
            email: { payload: site.email.payload, seedParts: [site.org.ico, site.org.registerInsert] },
          }),
        },
      };

      let doc = null;
      if (pageDef.markdown) {
        const mdSource = await readText(join(SRC, pageDef.markdown, `${lang}.md`));
        doc = renderMarkdownDoc(mdSource, ctx, partials);
        ctx.doc = doc;
      }
      if (!isNotFound) ctx.page.jsonLd = buildJsonLd(site, i18n, pageKey, ctx, doc);

      const bodyTemplate = await readText(join(SRC, 'templates', `${pageDef.template}.html`));
      const content = render(bodyTemplate, ctx, partials);
      const html = render(layout, { ...ctx, content }, partials);
      await writeOut(isNotFound ? '404.html' : fileForUrl(url), html);

      if (!isNotFound) sitemapEntries.push({ loc: canonical, alternates: altUrls });
    }
  }

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...sitemapEntries.map(({ loc, alternates }) =>
      [
        '  <url>',
        `    <loc>${loc}</loc>`,
        ...Object.entries(alternates).map(
          ([l, u]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${site.origin}${u}"/>`,
        ),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${site.origin}${alternates[site.defaultLang]}"/>`,
        '  </url>',
      ].join('\n'),
    ),
    '</urlset>',
    '',
  ].join('\n');
  await writeOut('sitemap.xml', sitemap);
  await writeOut('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.origin}/sitemap.xml\n`);
  await writeOut('CNAME', `${host}\n`);

  console.log(`Built ${sitemapEntries.length} pages + 404 into ${DIST}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
