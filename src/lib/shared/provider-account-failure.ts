/**
 * WiseStackAI's own provider account (OpenRouter key) is out of credits or
 * tokens. That is not the customer's credit balance.
 */
export const PROVIDER_ACCOUNT_LIMIT_MESSAGE =
	"WiseStackAI could not complete this request because of an internal account issue. This is not a problem with your billing. Please contact customer service at support@wisestackai.com.";

const PROVIDER_ACCOUNT_LIMIT_PATTERN =
	/requires more credits|can only afford|fewer max_tokens|key limit exceeded|monthly limit|payment required|\b402\b|openrouter\.ai\/settings\/credits\b|provider account/i;

export function isProviderAccountLimitFailure(message: string | null | undefined): boolean {
	if (!message) return false;
	const text = message.trim();
	if (text === PROVIDER_ACCOUNT_LIMIT_MESSAGE) return true;
	return PROVIDER_ACCOUNT_LIMIT_PATTERN.test(text);
}

/** Leave customer billing and other errors unchanged. */
export function customerFacingProviderError(message: string | undefined): string | undefined {
	if (message == null) return undefined;
	if (!isProviderAccountLimitFailure(message)) return message;
	return PROVIDER_ACCOUNT_LIMIT_MESSAGE;
}
