<script>
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api, clearSession, errorMessage, saveSessionUser } from '#lib/api';
	import Avatar from '#lib/Avatar.svelte';
	import Banner from '#lib/Banner.svelte';
	import { handle } from '#lib/format';

	let account = $state(null);
	let displayName = $state('');
	let following = $state([]);
	let error = $state('');
	let ok = $state('');

	async function load() {
		account = await api('/api/me');
		displayName = account.display_name;
		following = await api('/api/following');
	}

	onMount(() => {
		load().catch((err) => (error = errorMessage(err)));
	});

	async function saveName(event) {
		event.preventDefault();
		error = '';
		ok = '';
		try {
			const user = await api('/api/me', { method: 'PATCH', body: { displayName } });
			saveSessionUser(user);
			ok = 'Name saved.';
			await load();
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function unfollow(person) {
		error = '';
		ok = '';
		try {
			await api('/api/profiles/' + person.id + '/follow', { method: 'DELETE' });
			await load();
		} catch (err) {
			error = errorMessage(err);
		}
	}

	async function removeAccount() {
		if (!account) return;
		if (!confirm('Delete this account? Posts you wrote will be removed too.')) return;
		try {
			await api('/api/me', { method: 'DELETE' });
			clearSession();
			await goto('/login');
		} catch (err) {
			error = errorMessage(err);
		}
	}
</script>

<div class="cover"></div>
<div class="profile-head">
	{#if account}
		<Avatar name={account.display_name} />
		<h2>{account.display_name}</h2>
		<p class="muted">{handle(account.display_name)}</p>
		<p class="stats">
			<span><strong>{account.post_count}</strong> posts</span>
			<span><strong>{account.following_count}</strong> following</span>
			<span><strong>{account.follower_count}</strong> followers</span>
		</p>
	{/if}
</div>

<Banner {error} {ok} />

<div class="form-page">
	<form onsubmit={saveName}>
		<label class="field">
			<span>Name</span>
			<input bind:value={displayName} maxlength="80" required />
		</label>
		<button class="black-btn" type="submit">Save</button>
	</form>
</div>

<div class="sticky">
	<div class="sticky-title"><h1>Following</h1></div>
</div>

{#if following.length === 0}
	<p class="muted" style="padding: 16px">You are not following anyone yet.</p>
{/if}
{#each following as person (person.id)}
	<div class="list-row">
		<div>
			<strong>{person.display_name}</strong>
			<div class="muted">{handle(person.display_name)}</div>
		</div>
		<button class="follow-btn off" type="button" onclick={() => unfollow(person)}>Following</button>
	</div>
{/each}

<div class="form-page">
	<button class="text-btn" type="button" onclick={removeAccount}>Delete account</button>
</div>
