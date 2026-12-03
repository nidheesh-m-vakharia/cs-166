<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api, currentUser, errorMessage } from '#lib/api';
	import Banner from '#lib/Banner.svelte';
	import PostForm from '#lib/PostForm.svelte';

	let post = $state(null);
	let error = $state('');

	onMount(async () => {
		try {
			post = await api('/api/posts/' + page.params.id);
		} catch (err) {
			error = errorMessage(err);
		}
	});
</script>

<div class="sticky">
	<div class="back-bar">
		<a href="/posts/{page.params.id}">Back</a>
		<h1>Edit</h1>
	</div>
</div>

<Banner {error} />

{#if post && $currentUser && post.author_id !== $currentUser.id}
	<p class="banner error">Only the author can edit this post.</p>
{:else if post}
	<div class="form-page">
		<PostForm {post} />
	</div>
{:else if !error}
	<p class="muted" style="padding: 16px">Loading…</p>
{/if}
