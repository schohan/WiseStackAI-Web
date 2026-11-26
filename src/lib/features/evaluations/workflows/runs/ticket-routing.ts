export const TICKET_ROUTING_SCENARIO_ID = "TOPIC_CLASSIFICATION";

export const TICKET_ROUTING_METRICS = {
  routing_queue_match: "Correct queue",
  routing_ticket_pass: "Both checks passed",
  routing_topic_match: "Correct topic",
  routing_valid_output: "Valid output",
} as const;

export const TICKET_ROUTING_METRIC_IDS = Object.keys(TICKET_ROUTING_METRICS) as Array<
  keyof typeof TICKET_ROUTING_METRICS
>;

export const TICKET_ROUTING_EXAMPLE = {
  input: "How do I change from the Team plan to Business without losing projects?",
  expectedOutput: '{"topic":"billing","queue":"subscriptions"}',
  incorrectOutput: '{"topic":"billing","queue":"payments"}',
};

export function parseTicketRoutingOutput(value: unknown): { topic: string; queue: string } | null {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const { topic, queue } = parsed as Record<string, unknown>;
  if (Object.keys(parsed).length !== 2 || typeof topic !== "string" || !topic.trim()
      || typeof queue !== "string" || !queue.trim()) return null;
  return { topic, queue };
}
