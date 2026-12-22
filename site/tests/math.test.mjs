import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from 'astro/config';
import fold from '../plugins/fold.mjs';
import math from '../plugins/math.mjs';

const config = await validateConfig({ markdown: { syntaxHighlight: false } }, process.cwd(), 'build');
for (const integration of [fold(), math()]) integration.hooks['astro:config:setup']({ config });
const { processor, ...options } = config.markdown;
const markdown = await processor.createRenderer(options);

test('行内公式留在段落里，独立公式支持同一行和多行，折叠块内也能排版', async () => {
	const { code } = await markdown.render(String.raw`黎曼 $\zeta$ 函数。

$$x^2$$

:::fold[求和 $n$]
$$
\sum_{k=1}^n k = \frac{n(n+1)}{2}
$$
:::`);
	assert.match(code, /^<p>黎曼 <span class="katex">.*<mi>ζ<\/mi>.*<\/span> 函数。<\/p>/);
	assert.equal(code.match(/class="katex-display"/g)?.length, 2);
	assert.match(code, /<summary>求和 <span class="katex">/);
	assert.match(code, /<mfrac>/);
	assert.doesNotMatch(code, /<script|language-math/);
});

test('MDX 的花括号、比较符和双美元符公式能编译为静态标记', async () => {
	const mdx = await processor.createMdxRenderer(options, {});
	const { code } = await mdx.process('📝 $0 < x$\r\n\r\n$$\\frac{a}{b}$$', import.meta.filename, {});
	assert.match(code, /katex-display/);
	assert.match(code, /mfrac/);
	assert.match(code, /katex-mathml/);
	assert.doesNotMatch(code, /language-math/);
});

test('转义符号、价格、行内代码、代码块保留原文', async () => {
	const { code } = await markdown.render('\\$x\\$，$5 和 $10。\n\n`$x$`\n\n```text\n$x$\n```');
	assert.match(code, /<p>\$x\$，\$5 和 \$10。<\/p>/);
	assert.match(code, /<code>\$x\$<\/code>/);
	assert.match(code, /<pre><code[^>]*>\$x\$/);
	assert.doesNotMatch(code, /katex/);
});

test('出错时只回退该条公式，原始内容转义，受限命令不能插入链接', async (t) => {
	const warn = t.mock.method(console, 'warn', () => {});
	const { code } = await markdown.render(String.raw`$\unknown{<script>}$、$\alpha$、$\href{https://example.org}{链接}$`);
	assert.ok(warn.mock.calls.some(({ arguments: args }) => args[0] === '[math]'));
	assert.ok(code.includes('$\\unknown{&lt;script&gt;}$'));
	assert.match(code, /<mi>α<\/mi>/);
	assert.doesNotMatch(code, /<script|<a\s/);
});
