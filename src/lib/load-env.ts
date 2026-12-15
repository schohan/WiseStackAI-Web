import { config } from "dotenv";
import { fileURLToPath } from "node:url";

/**
 * Loads the control plane's settings for command-line scripts (migrations, seeds, resets):
 * .env at the repository root, or the file named by DOTENV_CONFIG_PATH (scripts/initdb and
 * scripts/dev-test set it per environment). Values already in the environment win.
 * Import it first: `import "<relative path>/lib/load-env";`.
 */
export const CONTROL_PLANE_ENV_FILE = fileURLToPath(new URL("../../.env", import.meta.url));

config({ path: process.env.DOTENV_CONFIG_PATH || CONTROL_PLANE_ENV_FILE, quiet: true });
