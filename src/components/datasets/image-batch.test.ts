import { describe, expect, it } from "vitest";
import { couldNotBeRead, imageBatchCredits, inParallel, pickImages } from "./image-batch";

const MB = 1024 * 1024;
const file = (name: string, patch: Partial<{ size: number; type: string; lastModified: number }> = {}) => ({
	name,
	size: 10,
	type: "image/png",
	lastModified: 1,
	...patch,
});

describe("pickImages", () => {
	it("says which files were left out and why", () => {
		const { add, leftOut } = pickImages(
			[file("a.png")],
			[file("a.png"), file("b.png"), file("b.png"), file("c.pdf", { type: "application/pdf" }), file("d.txt", { type: "text/plain" }), file("e.png", { size: 26 * MB }), file("f.png", { size: 0 })],
			25 * MB,
		);
		expect(add.map((item) => item.name)).toEqual(["b.png"]);
		expect(leftOut).toEqual([
			"PDFs can't be read here. Save their pages as images first: c.pdf",
			"Not a PNG, JPEG, WebP or GIF: d.txt",
			"Empty: f.png",
			"Larger than 25 MB: e.png",
			"Already chosen: a.png, b.png",
		]);
	});

	it("takes a different image with the same name", () => {
		expect(pickImages([file("scan.png")], [file("scan.png", { lastModified: 2 })], MB).add).toHaveLength(1);
	});

	it("stops at 50 and names the rest", () => {
		const { add, leftOut } = pickImages([file("first.png")], Array.from({ length: 54 }, (_, i) => file(`r${i}.png`)), MB);
		expect(add).toHaveLength(49);
		expect(leftOut).toEqual(["A batch holds 50 images, so add these in the next one: r49.png, r50.png, r51.png and 2 more"]);
	});
});

it("costs 3 credits an image", () => {
	expect(imageBatchCredits(12)).toBe(36);
});

it("marks an unread record until someone reviews it", () => {
	const metadata = { synthesis: { unread: true } };
	expect(couldNotBeRead({ reviewed: false, metadata })).toBe(true);
	expect(couldNotBeRead({ metadata })).toBe(false);
	expect(couldNotBeRead({ reviewed: false, metadata: {} })).toBe(false);
	expect(couldNotBeRead(null)).toBe(false);
});

it("runs every item, a few at a time", async () => {
	let running = 0;
	let most = 0;
	const done: number[] = [];
	await inParallel([1, 2, 3, 4, 5], 2, async (item) => {
		most = Math.max(most, ++running);
		await Promise.resolve();
		running -= 1;
		done.push(item);
	});
	expect(most).toBe(2);
	expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
});
