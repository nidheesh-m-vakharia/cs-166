<script>
	import { page } from '$app/state';
	import { api, currentUser, errorMessage } from '#lib/api';
	import Avatar from '#lib/Avatar.svelte';
	import Banner from '#lib/Banner.svelte';
	import Icon from '#lib/Icon.svelte';
	import { Comment, Heart } from '#lib/icons';
	import { formatWhen, handle, statusOf } from '#lib/format';

	let posts = $state([]);
	let error = $state('');
	let loading = $state(true);

	$effect(() => {
		const params = new URLSearchParams();
		const q = page.url.searchParams.get('q') || '';
		const building = page.url.searchParams.get('building') || '';
		const tag = page.url.searchParams.get('tag') || '';
		const view = page.url.searchParams.get('view') || 'open';
		if (q) params.set('q', q);
		if (building) params.set('building', building);
		if (tag) params.set('tag', tag);
		params.set('view', view);
		loading = true;
		let active = true;
		api('/api/posts?' + params.toString())
			.then((rows) => {
				if (!active) return;
				posts = rows;
				error = '';
			})
			.catch((err) => {
				if (active) error = errorMessage(err);
			})
			.finally(() => {
				if (active) loading = false;
			});
		return () => {
			active = false;
		};
	});

	function tab(view) {
		const current = page.url.searchParams.get('view') || 'open';
		return current === view ? 'tab on' : 'tab';
	}
</script>

<div class="sticky">
	<div class="sticky-title"><h1>Home</h1></div>
	<div class="tabs">
		<a class={tab('open')} href="/">Open</a>
		<a class={tab('closed')} href="/?view=closed">Gone</a>
		<a class={tab('mine')} href="/?view=mine">Mine</a>
	</div>
</div>

<Banner {error} />

{#if $currentUser}
	<a class="composer" href="/posts/new">
		<Avatar name={$currentUser.display_name} />
		<span>What’s leftover?</span>
	</a>
{/if}

{#if loading}
	<div class="skeleton" aria-hidden="true">
		<div></div>
		<div></div>
		<div></div>
	</div>
{:else if posts.length === 0}
	<div class="empty">
		<h2>No food yet</h2>
		<p>Posts show up here while they are still open. Share what’s left from your event.</p>
		<a class="black-btn" href="/posts/new">Post</a>
	</div>
{:else}
	{#each posts as post (post.id)}
		<a class="tweet" href="/posts/{post.id}">
			<Avatar name={post.author_name} />
			<div>
				<p class="who">
					<strong>{post.author_name}</strong>
					<span>{handle(post.author_name)} · {formatWhen(post.created_at)}</span>
				</p>
				{#if !post.is_open}<p class="muted">{statusOf(post)}</p>{/if}
				<p class="tweet-title">{post.title}</p>
				{#if post.description}<p>{post.description}</p>{/if}
				<p class="muted">{post.building_name}{#if post.spot_details} · {post.spot_details}{/if}</p>
				{#if post.tags.length}
					<p class="tags">{#each post.tags as name (name)}<span>#{name}</span>{/each}</p>
				{/if}
				<p class="counts">
					<span><Icon icon={Comment} size={18} /> {post.comment_count}</span>
					<span class:on={post.liked}><Icon icon={Heart} size={18} weight={post.liked ? 'Filled' : 'Outline'} /> {post.like_count}</span>
				</p>
			</div>
		</a>
	{/each}
{/if}
