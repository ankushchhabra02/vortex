/**
 * Loads a web page for ingestion: its title and the text of its body.
 *
 * Replaces langchain's CheerioWebBaseLoader and returns the same document for
 * the same page. It parses with parse5, the HTML parser cheerio uses, and reads
 * the text itself.
 */

import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { AsyncCaller } from '@langchain/core/utils/async_caller';
import { Document } from '@langchain/core/documents';

type Node = DefaultTreeAdapterMap['node'];

const FETCH_TIMEOUT_MS = 10_000;

function childrenOf(node: Node): Node[] {
  // A <template> keeps its nodes in `content`, not in `childNodes`.
  if ('content' in node) return node.content.childNodes;
  return 'childNodes' in node ? node.childNodes : [];
}

/**
 * Every node under `root`, in document order. A loop instead of recursion, so
 * a deeply nested page cannot overflow the call stack.
 */
function* walk(root: Node): Generator<Node> {
  const stack: Node[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as Node;
    yield node;
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
}

function textOf(root: Node): string {
  let text = '';
  for (const node of walk(root)) {
    if ('value' in node) text += node.value;
  }
  return text;
}

/**
 * The title and body text of an HTML page, as cheerio's `$('title').text()`
 * and `$('body').text()` give them.
 */
export function extractPage(html: string): { title: string; text: string } {
  let title = '';
  let text = '';
  for (const node of walk(parse(html))) {
    if (node.nodeName === 'title') title += textOf(node);
    else if (node.nodeName === 'body') text += textOf(node);
  }
  return { title, text };
}

/** Fetches `url` and returns it as one document, titled from the page. */
export async function loadWebPage(url: string): Promise<Document[]> {
  const response = await new AsyncCaller({}).call(fetch, url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const { title, text } = extractPage(await response.text());
  return [new Document({ pageContent: text, metadata: { source: url, title } })];
}
