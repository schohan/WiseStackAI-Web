import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { creatorIdFrom, creatorProfileFromUser, withCreator } from "./creator-profiles";

describe("creator profiles", () => {
	it("keeps a trimmed name and email", () => {
		expect(creatorProfileFromUser({ name: " Ada ", email: " ada@example.com " })).toEqual({
			name: "Ada",
			email: "ada@example.com",
		});
	});

	it("drops a profile with no name and no email", () => {
		expect(creatorProfileFromUser({ name: " ", email: "" })).toBeNull();
		expect(creatorProfileFromUser(null)).toBeNull();
	});

	it("reads object ids and hex strings", () => {
		const id = new ObjectId("64b0b0b0b0b0b0b0b0b0b0b0");
		expect(creatorIdFrom(id)).toBe("64b0b0b0b0b0b0b0b0b0b0b0");
		expect(creatorIdFrom(id.toHexString())).toBe(id.toHexString());
		expect(creatorIdFrom("not-an-id")).toBeNull();
	});

	it("attaches the matching profile", () => {
		const id = "64b0b0b0b0b0b0b0b0b0b0b0";
		const creators = new Map([[id, { name: "Ada", email: "ada@example.com" }]]);
		expect(withCreator({ createdBy: id, name: "Claims" }, creators)).toEqual({
			createdBy: id,
			name: "Claims",
			creator: { name: "Ada", email: "ada@example.com" },
		});
		expect(withCreator({ name: "Claims" }, creators).creator).toBeNull();
	});
});
