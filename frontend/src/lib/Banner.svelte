<script lang="ts">
	let { error = '', ok = '' }: { error?: string; ok?: string } = $props();
</script>

{#if error}
	<p class="banner error" role="alert">{error}</p>
{/if}
{#if ok}
	<p class="banner ok" role="status">{ok}</p>
{/if}
