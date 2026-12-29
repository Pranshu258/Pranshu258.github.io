import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const kind = process.argv[2];
if (!['manuscript', 'submission', 'evidence'].includes(kind)) {
  throw new Error('Usage: node research/renju/render.mjs manuscript|submission|evidence [tournament-tactics.svg]');
}
const markdown = await readFile(new URL(`${kind}.md`, import.meta.url), 'utf8');
const figurePath = process.argv[3];
const render = text => renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkGfm] }, text));
const parts = markdown.split('<!-- TOURNAMENT_FIGURE -->');
const figure = kind === 'manuscript' && figurePath ? `<figure>
  <img src="data:image/svg+xml;base64,${(await readFile(figurePath)).toString('base64')}"
    alt="Top-one hit rate for the deployed policy and depth-two minimax by side and tactical target">
  <figcaption>Figure 1. Tournament top-one accuracy by stratum (100 positions each). Bars show descriptive 95% Wilson intervals for the neural policy. The guard matched every target and is not plotted.</figcaption>
</figure>` : '';
const body = parts.map(render).join(figure);
console.log(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Renju research ${kind}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { max-width: 48rem; margin: 2rem auto; font: 11pt/1.5 Georgia, serif; }
  h1 { font-size: 21pt; line-height: 1.15; }
  h2 { font-size: 14pt; }
  h3 { font-size: 12pt; }
  h1, h2, h3 { break-after: avoid; }
  p, li { orphans: 3; widows: 3; overflow-wrap: anywhere; }
  figure { margin: 1rem 0; break-inside: avoid; }
  figure img { width: 100%; }
  figcaption { font-size: 9pt; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { border-bottom: 1px solid currentColor; padding: 0.25rem; }
  @media print { body { margin: 0; } }
</style><main>${body}</main></html>`);
