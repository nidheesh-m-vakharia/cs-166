<script>
	let { name = '' } = $props();
	const colors = ['#1d9bf0', '#7856ff', '#f91880', '#00ba7c', '#ff7a00'];
	let color = $derived(colors[(name.charCodeAt(0) || 0) % colors.length]);
	let letter = $derived(name ? name[0].toUpperCase() : '?');
</script>

<span class="avatar" style="background: {color}">{letter}</span>
