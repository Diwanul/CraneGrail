import type { APIRoute } from 'astro';
import { getPostIndex } from '../../lib/posts';

export async function getStaticPaths() {
	const { version, json } = await getPostIndex();
	return [{ params: { version }, props: { json } }];
}

export const GET: APIRoute = ({ props }) =>
	new Response(props.json, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
