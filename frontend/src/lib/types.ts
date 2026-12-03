export type User = {
	id: number;
	email: string;
	display_name: string;
};

export type Post = {
	id: number;
	title: string;
	description: string | null;
	status: string;
	created_at: string;
	expires_at: string;
	author_id: number;
	author_name: string;
	location_id: number;
	building_name: string;
	spot_details: string | null;
	is_open: boolean;
	like_count: number;
	gone_count: number;
	liked: boolean;
	reported: boolean;
	following_author: boolean;
	tags: string[];
	comments?: Comment[];
};

export type Comment = {
	id: number;
	post_id: number;
	author_id: number;
	author_name: string;
	body: string;
	created_at: string;
};

export type Place = {
	id: number;
	building_name: string;
	spot_details: string | null;
	post_count: number;
};

export type Tag = {
	id: number;
	tag_name: string;
	post_count: number;
};

export type Person = {
	id: number;
	display_name: string;
	email: string;
	following?: boolean;
};

export type Account = User & {
	created_at: string;
	post_count: number;
	following_count: number;
	follower_count: number;
};

export type ReportInfo = {
	key: string;
	title: string;
	question: string;
	kind: string;
	needs: Array<'tag' | 'tag2'>;
};

export type ReportResult = ReportInfo & {
	sql: string;
	parameters: Record<string, unknown>;
	columns: string[];
	rows: Record<string, unknown>[];
};
