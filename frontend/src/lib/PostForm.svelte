<script>
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api, errorMessage } from '#lib/api';
	import Banner from '#lib/Banner.svelte';
	import { defaultExpires } from '#lib/format';

	let { post = null } = $props();

	let title = $state('');
	let description = $state('');
	let placeMode = $state('existing');
	let locationId = $state('');
	let buildingName = $state('');
	let spotDetails = $state('');
	let selected = $state([]);
	let extraTag = $state('');
	let expiresAt = $state('');
	let status = $state('active');
	let places = $state([]);
	let tags = $state([]);
	let error = $state('');
	let saving = $state(false);

	onMount(async () => {
		if (post) {
			title = post.title;
			description = post.description || '';
			locationId = String(post.location_id);
			selected = post.tags.slice();
			expiresAt = post.expires_at.slice(0, 16);
			status = post.status;
		} else {
			expiresAt = defaultExpires();
		}
		try {
			places = await api('/api/locations');
			tags = await api('/api/tags');
		} catch (err) {
			error = errorMessage(err);
		}
	});

	function toggle(tag) {
		if (selected.includes(tag)) selected = selected.filter((item) => item !== tag);
		else selected = selected.concat(tag);
	}

	async function submit(event) {
		event.preventDefault();
		error = '';
		const chosen = selected.slice();
		if (extraTag.trim()) chosen.push(extraTag.trim());
		const payload = { title, description, tags: chosen, expiresAt };
		if (post) payload.status = status;
		if (placeMode === 'existing') payload.locationId = Number(locationId);
		else {
			payload.buildingName = buildingName;
			payload.spotDetails = spotDetails;
		}
		saving = true;
		try {
			const saved = post
				? await api('/api/posts/' + post.id, { method: 'PUT', body: payload })
				: await api('/api/posts', { method: 'POST', body: payload });
			await goto('/posts/' + saved.id);
		} catch (err) {
			error = errorMessage(err);
		} finally {
			saving = false;
		}
	}
</script>

<form onsubmit={submit}>
	<Banner {error} />
	<label class="field">
		<span>Title</span>
		<input bind:value={title} maxlength="140" required />
	</label>
	<label class="field">
		<span>Details</span>
		<textarea bind:value={description} maxlength="2000"></textarea>
	</label>
	<label class="field">
		<span>Place</span>
		<select bind:value={placeMode}>
			<option value="existing">Existing place</option>
			<option value="new">New place</option>
		</select>
	</label>
	{#if placeMode === 'existing'}
		<label class="field">
			<span>Building and spot</span>
			<select bind:value={locationId}>
				<option value="">Choose a place</option>
				{#each places as place (place.id)}
					<option value={String(place.id)}>{place.building_name} — {place.spot_details}</option>
				{/each}
			</select>
		</label>
	{:else}
		<label class="field">
			<span>Building</span>
			<input bind:value={buildingName} maxlength="120" />
		</label>
		<label class="field">
			<span>Spot</span>
			<input bind:value={spotDetails} maxlength="160" />
		</label>
	{/if}
	<div class="field">
		<span>Tags</span>
		<div class="checks">
			{#each tags as tag (tag.id)}
				<label>
					<input type="checkbox" checked={selected.includes(tag.tag_name)} onchange={() => toggle(tag.tag_name)} />
					{tag.tag_name}
				</label>
			{/each}
		</div>
		<input bind:value={extraTag} placeholder="Another tag" style="margin-top: 8px" />
	</div>
	<label class="field">
		<span>Available until</span>
		<input type="datetime-local" bind:value={expiresAt} required />
	</label>
	{#if post}
		<label class="field">
			<span>Status</span>
			<select bind:value={status}>
				<option value="active">Active</option>
				<option value="gone">Gone</option>
			</select>
		</label>
	{/if}
	<button class="black-btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Post'}</button>
</form>
