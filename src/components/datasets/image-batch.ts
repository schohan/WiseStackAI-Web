/** Choosing document images for a field extraction dataset. Pure, so the form stays thin. */
import { estimateSynthesisCredits } from "../../lib/features/billing/workflows/accounts/credit-costs";
import { IMAGE_PREFILL_MAX } from "../../lib/features/golden-synthesis/workflows/synthesis/image-prefill";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

type PickedFile = Pick<File, "name" | "size" | "type" | "lastModified">;

const sameFile = (a: PickedFile, b: PickedFile) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

function named(files: PickedFile[]): string {
	const names = files.slice(0, 3).map((file) => file.name);
	return files.length > 3 ? `${names.join(", ")} and ${files.length - 3} more` : names.join(", ");
}

/** The files to add to a batch, and a sentence for each reason others were left out. */
export function pickImages<T extends PickedFile>(chosen: PickedFile[], files: T[], maxFileSizeBytes: number): { add: T[]; leftOut: string[] } {
	const add: T[] = [];
	const pdfs: T[] = [];
	const wrongType: T[] = [];
	const tooBig: T[] = [];
	const empty: T[] = [];
	const repeats: T[] = [];
	const over: T[] = [];
	for (const file of files) {
		if (file.type === "application/pdf") pdfs.push(file);
		else if (!IMAGE_TYPES.includes(file.type)) wrongType.push(file);
		else if (file.size === 0) empty.push(file);
		else if (file.size > maxFileSizeBytes) tooBig.push(file);
		else if ([...chosen, ...add].some((other) => sameFile(other, file))) repeats.push(file);
		else if (chosen.length + add.length >= IMAGE_PREFILL_MAX) over.push(file);
		else add.push(file);
	}
	const leftOut: string[] = [];
	if (pdfs.length > 0) leftOut.push(`PDFs can't be read here. Save their pages as images first: ${named(pdfs)}`);
	if (wrongType.length > 0) leftOut.push(`Not a PNG, JPEG, WebP or GIF: ${named(wrongType)}`);
	if (empty.length > 0) leftOut.push(`Empty: ${named(empty)}`);
	if (tooBig.length > 0) leftOut.push(`Larger than ${Math.round(maxFileSizeBytes / 1024 / 1024)} MB: ${named(tooBig)}`);
	if (repeats.length > 0) leftOut.push(`Already chosen: ${named(repeats)}`);
	if (over.length > 0) leftOut.push(`A batch holds ${IMAGE_PREFILL_MAX} images, so add these in the next one: ${named(over)}`);
	return { add, leftOut };
}

/** Most credits a batch can cost. Images that can't be read aren't charged. */
export function imageBatchCredits(images: number): number {
	return estimateSynthesisCredits({ contextCount: images, documentCount: images, maxGoldensPerContext: 1 });
}

/** True when a model couldn't read this record's image and nobody has filled it in yet. */
export function couldNotBeRead(sample: { reviewed?: boolean; metadata?: unknown } | null | undefined): boolean {
	if (sample?.reviewed !== false) return false;
	const synthesis = (sample.metadata as { synthesis?: { unread?: unknown } } | undefined)?.synthesis;
	return synthesis?.unread === true;
}

/** Runs `work` for each item, `limit` at a time. */
export async function inParallel<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
	const queue = [...items];
	await Promise.all(
		Array.from({ length: Math.min(limit, queue.length) }, async () => {
			for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
		}),
	);
}
