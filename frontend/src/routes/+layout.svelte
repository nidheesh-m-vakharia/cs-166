<script>
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, clearSession, currentUser } from '#lib/api';
	import Avatar from '#lib/Avatar.svelte';
	import Icon from '#lib/Icon.svelte';
	import Logo from '#lib/Logo.svelte';
	import { handle } from '#lib/format';
	import { Add, Home, Search, User } from '#lib/icons';
	import 'allo-font';
	import '../app.css';

	let { children } = $props();
	let places = $state([]);
	let tags = $state([]);
	let query = $state('');
	let open = $state(false);

	$effect(() => {
		const path = page.url.pathname;
		if (!$currentUser && path !== '/login') goto('/login');
		if ($currentUser && path === '/login') goto('/');
	});

	$effect(() => {
		if (!$currentUser) return;
		api('/api/locations').then((rows) => (places = rows)).catch(() => (places = []));
		api('/api/tags').then((rows) => (tags = rows)).catch(() => (tags = []));
	});

	$effect(() => {
		query = page.url.searchParams.get('q') || '';
	});

	function placeOptions() {
		const q = query.trim().toLowerCase();
		return places.filter((place) => {
			const text = (place.building_name + ' ' + (place.spot_details || '')).toLowerCase();
			return text.includes(q);
		}).slice(0, 6);
	}

	function tagOptions() {
		const q = query.trim().toLowerCase();
		return tags.filter((tag) => tag.tag_name.toLowerCase().includes(q)).slice(0, 6);
	}

	function searchFood(event) {
		event.preventDefault();
		const params = new URLSearchParams();
		const view = page.url.searchParams.get('view');
		if (view) params.set('view', view);
		if (query.trim()) params.set('q', query.trim());
		open = false;
		goto('/?' + params.toString());
	}

	function pick(key, value) {
		const params = new URLSearchParams();
		const view = page.url.searchParams.get('view');
		if (view) params.set('view', view);
		params.set(key, value);
		open = false;
		query = '';
		goto('/?' + params.toString());
	}

	function on(href) {
		const path = page.url.pathname;
		const active = href === '/' ? path === '/' : path.startsWith(href);
		return active ? 'nav-link on' : 'nav-link';
	}

	async function logout() {
		try {
			await api('/api/auth/logout', { method: 'POST' });
		} catch {}
		clearSession();
		await goto('/login');
	}
</script>

<svelte:head>
	<title>FFUCR</title>
</svelte:head>

{#if page.url.pathname === '/login'}
	{@render children()}
{:else}
	<div class="shell">
		<aside class="left">
			<a class="logo-link" href="/" aria-label="Home"><Logo /></a>
			<nav class="nav">
				<a class={on('/')} href="/"><Icon icon={Home} size={26} weight={page.url.pathname === '/' ? 'Filled' : 'Outline'} /> <span>Home</span></a>
				<a class={on('/posts/new')} href="/posts/new"><Icon icon={Add} size={26} /> <span>Post</span></a>
				<a class={on('/account')} href="/account"><Icon icon={User} size={26} weight={page.url.pathname.startsWith('/account') ? 'Filled' : 'Outline'} /> <span>Profile</span></a>
			</nav>
			<a class="post-btn" href="/posts/new">Post</a>
			{#if $currentUser}
				<button class="account-pill" type="button" onclick={logout}>
					<Avatar name={$currentUser.display_name} />
					<div>
						<strong>{$currentUser.display_name}</strong>
						<span>{handle($currentUser.display_name)}</span>
					</div>
				</button>
			{/if}
		</aside>
		<main class="center">
			{@render children()}
		</main>
		<aside class="right">
			<div
				class="search-wrap"
				onfocusout={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) open = false;
				}}
				onkeydown={(event) => {
					if (event.key === 'Escape') open = false;
				}}
			>
				<form class="search" onsubmit={searchFood}>
					<Icon icon={Search} size={16} />
					<input
						bind:value={query}
						placeholder="Search food"
						aria-label="Search food, places, and tags"
						onfocus={() => (open = true)}
					/>
				</form>
				{#if open}
					<div class="search-menu">
						<p>Places</p>
						{#each placeOptions() as place (place.id)}
							<button
								type="button"
								onmousedown={(event) => event.preventDefault()}
								onclick={() => pick('building', place.building_name)}
							>
								<strong>{place.building_name}</strong>
								<span>{place.spot_details}</span>
							</button>
						{:else}
							<p class="muted">No places</p>
						{/each}
						<p>Tags</p>
						{#each tagOptions() as tag (tag.id)}
							<button
								type="button"
								onmousedown={(event) => event.preventDefault()}
								onclick={() => pick('tag', tag.tag_name)}
							>
								<strong>#{tag.tag_name}</strong>
								<span>{tag.post_count} posts</span>
							</button>
						{:else}
							<p class="muted">No tags</p>
						{/each}
					</div>
				{/if}
			</div>
			<section class="widget">
				<h2>Places</h2>
				{#each places.slice(0, 6) as place (place.id)}
					<a href="/?building={encodeURIComponent(place.building_name)}">
						<strong>{place.building_name}</strong>
						<span>{place.spot_details}</span>
					</a>
				{/each}
			</section>
			<section class="widget">
				<h2>Tags</h2>
				{#each tags.slice(0, 6) as tag (tag.id)}
					<a href="/?tag={encodeURIComponent(tag.tag_name)}">
						<strong>#{tag.tag_name}</strong>
						<span>{tag.post_count} posts</span>
					</a>
				{/each}
			</section>
		</aside>
	</div>
{/if}
