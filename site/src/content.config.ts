import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { postsDirHref } from './site.generated';

// 文章在内容目录的 posts/ 下（见 scripts/load-content.mjs），不在 site/ 里。
const posts = defineCollection({
	loader: glob({ base: postsDirHref, pattern: '**/*.{md,mdx}' }),
	schema: z.object({
		title: z.string(),
		description: z.string().default(''),
		pubDate: z.coerce.date(),
		/** 最后修改日期。排序和列表上显示的日期都按它（没写就用 pubDate） */
		updatedDate: z.coerce.date().optional(),
		/** 对应 site.json categories 里的 id。不写归入「其他」 */
		category: z.string().optional(),
		/** 版式：article 普通文章；about 多一个卷首：放大的头像和名字、称号、座右铭、图标链接 */
		layout: z.enum(['article', 'about']).default('article'),
		/** 草稿不进构建 */
		draft: z.boolean().default(false),
	}),
});

export const collections = { posts };
