import { getAuth } from "../../../lib/auth";
import type { APIRoute } from "astro";

// Mark this route as server-side only (not statically generated)
export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = getAuth();
    const response = await auth.handler(request);
    return response;
  } catch (error) {
    // Handle errors during build or when database is not available
    console.error("Auth handler error:", error);
    return new Response(
      JSON.stringify({ 
        error: "Authentication service unavailable",
        message: error instanceof Error ? error.message : String(error)
      }), 
      { 
        status: 503,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const auth = getAuth();
    const response = await auth.handler(request);
    return response;
  } catch (error) {
    // Handle errors during build or when database is not available
    console.error("Auth handler error:", error);
    return new Response(
      JSON.stringify({ 
        error: "Authentication service unavailable",
        message: error instanceof Error ? error.message : String(error)
      }), 
      { 
        status: 503,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
};

