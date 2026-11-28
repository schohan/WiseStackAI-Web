import { startMockExecutionPlane } from "./server";

const handle = await startMockExecutionPlane({
	banner: false,
	config: { port: 8011, logLevel: "error" },
});
const res = await fetch(`${handle.url}/model-matcher/run`, {
	method: "POST",
	headers: {
		"content-type": "application/json",
		authorization: `Bearer ${handle.config.internalServiceToken}`,
	},
	body: JSON.stringify({
		job_id: "probe",
		organization_id: "org",
		prompt: "hi",
		models: [{ inference_id: "openai/gpt-4o" }],
	}),
});
console.log("status", res.status);
console.log(await res.text());
await handle.stop();
