import type { APIContext } from "astro";
import * as handlers from "../../model-matcher/[matchId]/index";

function withMatchId(context: APIContext): APIContext {
  return {
    ...context,
    params: { ...context.params, matchId: context.params.trialId },
  };
}

export const prerender = false;

export function GET(context: APIContext): Promise<Response> {
  return handlers.GET(withMatchId(context));
}

export function DELETE(context: APIContext): Promise<Response> {
  return handlers.DELETE(withMatchId(context));
}
