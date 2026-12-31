import { describe, it, expect, vi, afterEach } from 'vitest';
import { extractPage, loadWebPage } from '../web-loader';

describe('extractPage', () => {
  it('returns the title and the text of the body', () => {
    const page = extractPage(
      '<!doctype html><html><head><title>Guide</title><style>p{}</style></head>' +
        '<body><h1>Start</h1><p>One <em>two</em> three.</p></body></html>'
    );
    expect(page).toEqual({ title: 'Guide', text: 'StartOne two three.' });
  });

  it('decodes entities', () => {
    const page = extractPage('<title>Docs &amp; Guides</title><p>Caf&eacute; &lt;tag&gt; &#8212; ok</p>');
    expect(page).toEqual({ title: 'Docs & Guides', text: 'Café <tag> — ok' });
  });

  it('reads a page that has no html, head or body tags', () => {
    expect(extractPage('<p>a</p><p>b</p>')).toEqual({ title: '', text: 'ab' });
    expect(extractPage('just text')).toEqual({ title: '', text: 'just text' });
    expect(extractPage('')).toEqual({ title: '', text: '' });
  });

  it('keeps every text node of the body, as cheerio did, and drops comments', () => {
    const page = extractPage(
      '<body>a<!-- hidden --><script>var x = 1;</script><noscript>no js</noscript>' +
        '<textarea><b>raw</b></textarea><template><p>tpl</p></template>b</body>'
    );
    expect(page.text).toBe('avar x = 1;no js<b>raw</b>tplb');
  });

  it('joins every title element in the page, as cheerio did', () => {
    const page = extractPage('<title>Page</title><body><svg><title>Icon</title></svg>x</body>');
    expect(page).toEqual({ title: 'PageIcon', text: 'Iconx' });
  });

  it('gives no text for a page without a body', () => {
    const page = extractPage('<html><head><title>Frames</title></head><frameset><frame src="a"></frameset></html>');
    expect(page).toEqual({ title: 'Frames', text: '' });
  });

  it('reads a deeply nested page without overflowing the stack', () => {
    const depth = 50_000;
    const page = extractPage('<div>'.repeat(depth) + 'deep' + '</div>'.repeat(depth));
    expect(page.text).toBe('deep');
  });
});

describe('loadWebPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns one document with the page text, its source and its title', async () => {
    const fetchMock = vi.fn(async () => new Response('<title>Guide</title><body><p>Hello</p></body>'));
    vi.stubGlobal('fetch', fetchMock);

    const docs = await loadWebPage('https://example.com/guide');

    expect(docs).toHaveLength(1);
    expect(docs[0].pageContent).toBe('Hello');
    expect(docs[0].metadata).toEqual({ source: 'https://example.com/guide', title: 'Guide' });
  });

  it('fetches the URL with a timeout', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => new Response('<body>x</body>')
    );
    vi.stubGlobal('fetch', fetchMock);

    await loadWebPage('https://example.com/');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.com/');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects when the request is aborted', async () => {
    const aborted = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
    vi.stubGlobal('fetch', vi.fn(async () => { throw aborted; }));

    await expect(loadWebPage('https://example.com/slow')).rejects.toThrow('The operation was aborted');
  });
});
