<script>
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api, currentUser, errorMessage } from '#lib/api';
	import Avatar from '#lib/Avatar.svelte';
	import Banner from '#lib/Banner.svelte';
	import Icon from '#lib/Icon.svelte';
	import { Comment, Edit, Flag, Heart, Trash } from '#lib/icons';
	import { formatWhen, handle, statusOf } from '#lib/format';

	let post = $state(null);
	let error = $state('');
	let comment = $state('');
	let editing = $state(null);
	let draft = $state('');

	$effect(() => {
		const id = page.params.id;
		let active = true;
		api('/api/posts/' + id)
			.then((row) => {
				if (!active) return;
				post = row;
				error = '';
			})
			.catch((err) => {
				if (!active) return;
				post = null;
				error = errorMessage(err);
			});
		return () => {
			active = false;
		};
	});

	async function reload() {
		post = await api('/api/posts/' + page.params.id);
	}

	async function like() {
		error = '';
		try {
			post = await api('/api/posts/' + post.id + '/like', { method: post.liked ? 'DELETE' : 'POST' });
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function follow() {
		error = '';
		try {
			await api('/api/profiles/' + post.author_id + '/follow', {
				method: post.following_author ? 'DELETE' : 'POST'
			});
			await reload();
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function reportGone() {
		error = '';
		try {
			post = await api('/api/posts/' + post.id + '/gone', { method: 'POST' });
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function markGone() {
		error = '';
		try {
			post = await api('/api/posts/' + post.id, {
				method: 'PUT',
				body: {
					title: post.title,
					description: post.description,
					locationId: post.location_id,
					tags: post.tags,
					expiresAt: post.expires_at,
					status: 'gone'
				}
			});
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function removePost() {
		if (!confirm('Delete this post?')) return;
		try {
			await api('/api/posts/' + post.id, { method: 'DELETE' });
			await goto('/');
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function sendComment(event) {
		event.preventDefault();
		error = '';
		try {
			post = await api('/api/posts/' + post.id + '/comments', { method: 'POST', body: { body: comment } });
			comment = '';
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function saveComment(event) {
		event.preventDefault();
		error = '';
		try {
			post = await api('/api/comments/' + editing, { method: 'PUT', body: { body: draft } });
			editing = null;
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function removeComment(id) {
		error = '';
		try {
			post = await api('/api/comments/' + id, { method: 'DELETE' });
		} catch (err) {
			error = errorMessage(err);
		}
	}
</script>

<div class="sticky">
	<div class="back-bar">
		<a href="/">Back</a>
		<h1>Post</h1>
	</div>
</div>

<Banner {error} />

{#if post}
	<article class="detail">
		<div class="who" style="display: flex; gap: 12px; align-items: center">
			<Avatar name={post.author_name} />
			<div>
				<strong>{post.author_name}</strong>
				<div class="muted">{handle(post.author_name)}</div>
			</div>
		</div>
		<h2>{post.title}</h2>
		{#if post.description}<p>{post.description}</p>{/if}
		<p class="place-line">{post.building_name}{#if post.spot_details} · {post.spot_details}{/if}</p>
		{#if post.tags.length}
			<p class="tags">{#each post.tags as name (name)}<span>#{name}</span>{/each}</p>
		{/if}
		<p class="muted">{formatWhen(post.created_at)} · until {formatWhen(post.expires_at)} · {statusOf(post)}</p>
		<p class="counts">
			<span><strong>{post.comment_count}</strong> comments</span>
			<span><strong>{post.like_count}</strong> likes</span>
			<span><strong>{post.gone_count}</strong> gone reports</span>
		</p>
		<div class="action-row">
			<button class="icon-btn like" class:on={post.liked} type="button" onclick={like}>
				<Icon icon={Heart} weight={post.liked ? 'Filled' : 'Outline'} /> {post.like_count}
			</button>
			{#if $currentUser && $currentUser.id === post.author_id}
				<a class="icon-btn" href="/posts/{post.id}/edit"><Icon icon={Edit} /> Edit</a>
				{#if post.status !== 'gone'}
					<button class="icon-btn" type="button" onclick={markGone}><Icon icon={Flag} /> Mark gone</button>
				{/if}
				<button class="icon-btn danger" type="button" aria-label="Delete post" onclick={removePost}><Icon icon={Trash} /></button>
			{:else}
				{#if post.is_open && !post.reported}
					<button class="icon-btn" type="button" onclick={reportGone}><Icon icon={Flag} /> Report gone</button>
				{:else if post.reported}
					<span class="muted">You reported this</span>
				{/if}
				<button class="follow-btn" class:off={post.following_author} type="button" onclick={follow}>
					{post.following_author ? 'Following' : 'Follow'}
				</button>
			{/if}
		</div>
	</article>

	{#if post.is_open}
		<form class="reply-box" onsubmit={sendComment}>
			{#if $currentUser}<Avatar name={$currentUser.display_name} />{/if}
			<div style="flex: 1">
				<textarea bind:value={comment} placeholder="Post your reply" required></textarea>
				<button class="black-btn" type="submit"><Icon icon={Comment} size={16} /> Reply</button>
			</div>
		</form>
	{:else}
		<p class="muted" style="padding: 16px">Replies are closed.</p>
	{/if}

	{#each post.comments as item (item.id)}
		<div class="reply">
			<Avatar name={item.author_name} />
			<div style="flex: 1">
				<p class="who">
					<strong>{item.author_name}</strong>
					<span>{handle(item.author_name)} · {formatWhen(item.created_at)}</span>
				</p>
				{#if editing === item.id}
					<form onsubmit={saveComment}>
						<textarea bind:value={draft} required></textarea>
						<button class="black-btn" type="submit">Save</button>
						<button class="text-btn" type="button" onclick={() => (editing = null)}>Cancel</button>
					</form>
				{:else}
					<p>{item.body}</p>
					{#if $currentUser && $currentUser.id === item.author_id}
						<button class="text-btn" type="button" onclick={() => { editing = item.id; draft = item.body; }}>Edit</button>
						<button class="text-btn" type="button" onclick={() => removeComment(item.id)}>Delete</button>
					{/if}
				{/if}
			</div>
		</div>
	{/each}
{/if}
