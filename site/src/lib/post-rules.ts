// 按地址区分固定页面和文章，避免把同样使用 layout: about 的文章排除在外。
export const ABOUT = 'about';
export const isArticle = (slug: string) => slug !== ABOUT;
