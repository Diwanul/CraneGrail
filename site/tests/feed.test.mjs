import assert from 'node:assert/strict';
import { test } from 'node:test';
import katex from 'katex';
import { toFeedHtml } from '../src/lib/feed.mjs';

test('RSS 里的图片、相对路径、脚注和回链以文章自身为基准', () => {
	const base = new URL('https://example.org/notes/一篇文章/');
	const html = toFeedHtml(`
		<p><a id="ref-1" href="#fn-1">1</a> <a href="../second/">下篇</a></p>
		<img src="./files/example.png" alt="插图" srcset="bad.png 2x"/>
		<img src="/_astro/cover.webp" width="160" height="90" />
		<a href="https://outside.example/">外部</a>
		<ol><li id="fn-1"><a href="#ref-1">↩</a></li></ol>
		<a href="javascript:bad()">无效链接</a><script>bad()</script>
	`, base);
	for (const url of ['#fn-1', '#ref-1', './files/example.png', '../second/', '/_astro/cover.webp', 'https://outside.example/']) {
		assert.ok(html.includes('="' + new URL(url, base).href + '"'), url);
	}
	assert.doesNotMatch(html, /srcset=|javascript:|<script>|bad\(\)|href="#/);
	assert.match(html, /alt="插图"/);
});

test('RSS 只保留一份原生 MathML，不重复显示公式或源代码', () => {
	const inline = katex.renderToString('\\zeta');
	const display = katex.renderToString('\\frac{x^2}{2}', { displayMode: true });
	const html = toFeedHtml(`<p>黎曼 ${inline} 函数</p>${display}<span>文末</span>`, 'https://example.org/');
	assert.match(html, /黎曼 <math [^>]*><mrow><mi>ζ<\/mi><\/mrow><\/math> 函数/);
	assert.match(html, /<math [^>]*display="block"><mrow><mfrac><msup>/);
	assert.equal(html.match(/ζ/g)?.length, 1);
	assert.doesNotMatch(html, /<span|style=|katex|annotation|\\zeta|\\frac/);
	assert.ok(html.endsWith('文末'));
});
