// Markdown 的 YYYY-MM-DD 在数据层对应 UTC 零点。构建机和读者时区均不改变这一天。
// 非零点的完整时间戳保留原始时刻，按站点所在的东八区显示。
const formatters = {
	zh: new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' }),
	en: new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Shanghai' }),
};

export function formatDate(date: Date, lang: 'zh' | 'en') {
	return formatters[lang].format(date);
}
