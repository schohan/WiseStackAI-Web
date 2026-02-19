import type { APIRoute } from "astro";
import { getAuth, getTrustedOrigins } from "../../../lib/auth";

export const prerender = false;

function corsHeaders(origin: string | null): HeadersInit {
  const allowed = getTrustedOrigins();
  const allowOrigin =
    origin && allowed.includes(origin) ? origin : allowed[0] ?? "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };
}

export const ALL: APIRoute = async (ctx) => {
  const origin = ctx.request.headers.get("Origin") ?? null;

  if (ctx.request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(origin),
    });
  }

  const response = await getAuth().handler(ctx.request);
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders(origin)).forEach(([k, v]) => headers.set(k, v));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
