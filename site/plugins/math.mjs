import katex from 'katex';

// 只处理 Markdown 解析器识别出的公式，代码示例和转义的美元符号保持原样。
function renderMath(node, ctx) {
	const { start, end } = node.position;
	const source = ctx.source.slice(start.offset, end.offset);
	// Sätteri 把同一行的双美元符也解析为 inlineMath。
	const displayMode = node.type === 'math' || source.startsWith('$$');
	// 避免把「$5 和 $10」这样的两个价格当成一条公式。
	if (!displayMode && /^\d.*\s$/s.test(node.value) && /\d/.test(ctx.source.charAt(end.offset))) {
		ctx.replaceNode(node, { type: 'text', value: source });
		return;
	}

	try {
		const html = katex.renderToString(node.value, { displayMode, trust: false, maxSize: 20 });
		// MDX 需要将生成的 HTML 作为静态标记插入，公式中的花括号不能当成 JS。
		ctx.replaceNode(node, ctx.sourceFormat === 'mdx'
			? { raw: html, mdxExpressions: false }
			: { type: 'html', value: html });
	} catch (error) {
		if (!(error instanceof katex.ParseError)) throw error;
		console.warn('[math]', ctx.fileURL?.pathname, start.line, error.message);
		const text = { type: 'text', value: source };
		ctx.replaceNode(node, node.type === 'math' ? { type: 'paragraph', children: [text] } : text);
	}
}

export default function mathIntegration() {
	return {
		name: 'math',
		hooks: {
			'astro:config:setup': ({ config }) => {
				const options = config.markdown.processor.options;
				options.features.math = true;
				options.mdastPlugins.push({
					name: 'katex',
					options: { position: true },
					inlineMath: renderMath,
					math: renderMath,
				});
			},
		},
	};
}
