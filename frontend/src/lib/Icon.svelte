<script>
	let { icon, size = 22, weight = 'Outline' } = $props();
</script>

<span class="icon" aria-hidden="true">{@html icon.toSvg({ size, weight })}</span>
