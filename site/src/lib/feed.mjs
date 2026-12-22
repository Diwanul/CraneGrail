import sanitizeHtml from 'sanitize-html';

/** RSS 阅读器不共享站点的 CSS，所以只留结构性标签；style/script/class 一律丢掉。 */
const ALLOWED_TAGS = [
	'p', 'br', 'hr', 'blockquote', 'pre', 'code',
	'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
	'ul', 'ol', 'li', 'dl', 'dt', 'dd',
	'strong', 'em', 'b', 'i', 'del', 's', 'sup', 'sub', 'mark',
	'a', 'img', 'figure', 'figcaption',
	'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
	// 公式保留原生 MathML。span 和 annotation 只供下面的过滤器辨认。
	'math', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace', 'mstyle', 'mpadded',
	'mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover',
	'mtable', 'mtr', 'mtd', 'menclose', 'mphantom', 'span', 'annotation',
];

/**
 * 清理并把站内链接绝对化。
 * Astro 渲染出的 src/href 是根相对的（/_astro/xxx.webp），阅读器脱离站点上下文，必须给绝对地址。
 */
export function toFeedHtml(html, articleURL) {
	const abs = (u) => {
		if (!u) return u;
		// 多篇 RSS 常被合并显示，脚注和回链指向原文的唯一锚点，避免条目之间的 id 冲突。
		try {
			return new URL(u, articleURL).href;
		} catch {
			return u; // data: URI 之类，原样留着
		}
	};

	return sanitizeHtml(html, {
		allowedTags: ALLOWED_TAGS,
		allowedAttributes: {
			a: ['href', 'title'],
			img: ['src', 'alt', 'title', 'width', 'height'],
			th: ['colspan', 'rowspan'],
			td: ['colspan', 'rowspan'],
			code: ['class'], // 保留 language-xxx，部分阅读器据此高亮
			math: ['xmlns', 'display'],
			mi: ['mathvariant'],
			mo: ['stretchy', 'fence', 'largeop', 'movablelimits'],
			mstyle: ['displaystyle', 'scriptlevel'],
			mspace: ['width'],
			mfrac: ['linethickness'],
		},
		allowedClasses: { span: ['katex-html'] },
		exclusiveFilter(frame) {
			// 阅读器没有 KaTeX 的样式表，去掉视觉副本、隐藏的 TeX 源码以及多余的包装。
			if (frame.tag === 'annotation') return true;
			if (frame.tag === 'span') return frame.attribs.class === 'katex-html' ? true : 'excludeTag';
		},
		// srcset/sizes 里是一串相对 URL，阅读器基本不用，留着只会变成死链
		transformTags: {
			a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, href: abs(attribs.href) } }),
			img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, src: abs(attribs.src) } }),
		},
	});
}
