/** Help for one screen, or one part of it, shown in the right-hand help panel. */
export interface HelpTopic {
	title: string;
	subtitle?: string;
	/** What the screen is for, in a sentence or two. */
	purpose: string;
	sections: HelpSection[];
}

export interface HelpSection {
	title: string;
	note?: string;
	items?: HelpItem[];
	/** Things to do in order; shown numbered. */
	steps?: string[];
	links?: HelpLink[];
}

export interface HelpItem {
	/** The field, column or label as the screen shows it. */
	term?: string;
	text: string;
}

export interface HelpLink {
	label: string;
	href: string;
	note?: string;
	/** File name to save as, for a file rather than a page. */
	download?: string;
}
