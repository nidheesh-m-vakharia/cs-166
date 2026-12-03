<script>
  import { goto } from "$app/navigation";
  import { api, errorMessage, saveSession } from "#lib/api";
  import Banner from "#lib/Banner.svelte";
  import Logo from "#lib/Logo.svelte";

  let email = $state("");
  let password = $state("");
  let error = $state("");
  let saving = $state(false);

  async function submit(event) {
    event.preventDefault();
    error = "";
    saving = true;
    try {
      const result = await api("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      saveSession(result.token, result.user);
      await goto("/");
    } catch (err) {
      error = errorMessage(err);
    } finally {
      saving = false;
    }
  }
</script>

<div class="auth">
  <form onsubmit={submit}>
    <Logo size={48} />
    <h1>Sign in to FFUCR</h1>
    <Banner {error} />
    <label class="field">
      <span>Email</span>
      <input type="email" bind:value={email} autocomplete="username" required />
    </label>
    <label class="field">
      <span>Password</span>
      <input
        type="password"
        bind:value={password}
        autocomplete="current-password"
        required
      />
    </label>
    <button class="black-btn" type="submit" disabled={saving}
      >{saving ? "Checking…" : "Sign in"}</button
    >
  </form>
</div>
