import type { APIContext } from "astro";
import * as handlers from "../../model-matcher/[matchId]/winner";

function withMatchId(context: APIContext): APIContext {
  return {
    ...context,
    params: { ...context.params, matchId: context.params.trialId },
  };
}

export const prerender = false;

export function POST(context: APIContext): Promise<Response> {
  return handlers.POST(withMatchId(context));
}
