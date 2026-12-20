import { createClient } from '@supabase/supabase-js';

export async function showRecovery(params: URLSearchParams) {
  const root = document.querySelector<HTMLDivElement>('#root')!;
  root.innerHTML = `
    <main style="max-width:28rem;margin:4rem auto;padding:1rem;font:1rem system-ui">
      <h1>Reset your Finish Room password</h1>
      <p id="recovery-status" role="status" aria-live="polite">Checking the reset link…</p>
      <form hidden>
        <p><label>New password<br><input type="password" name="password" autocomplete="new-password" required minlength="8"></label></p>
        <p><label>Confirm new password<br><input type="password" name="confirm" autocomplete="new-password" required minlength="8"></label></p>
        <button type="submit">Save new password</button>
      </form>
      <p><a href="/">Back to Finish Room</a></p>
    </main>`;
  const status = root.querySelector<HTMLParagraphElement>('#recovery-status')!;
  const form = root.querySelector<HTMLFormElement>('form')!;
  const submit = form.querySelector<HTMLButtonElement>('button')!;
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!access_token || !refresh_token || !url || !key) {
    status.textContent = 'This reset link is invalid or incomplete. Request a new one.';
    return;
  }
  const client = createClient(url, key, {
    auth: {
      storageKey: 'finish-room-password-recovery',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  try {
    const { data, error } = await client.auth.setSession({ access_token, refresh_token });
    if (error || !data.session) {
      status.textContent = 'This reset link is invalid or expired. Request a new one.';
      return;
    }
  } catch {
    status.textContent = 'Could not verify the reset link. Request a new one.';
    return;
  }
  status.textContent = 'Choose a new password for your existing account.';
  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    if (password.length < 8 || password !== fields.get('confirm')) {
      status.textContent = 'Use at least eight characters and make sure both entries match.';
      return;
    }
    submit.disabled = true;
    try {
      const { error } = await client.auth.updateUser({ password });
      if (error) {
        status.textContent = error.code === 'same_password'
          ? 'Choose a password different from your previous one.'
          : 'Could not save that password. Try a different password or request a fresh reset.';
        return;
      }
      form.reset();
      form.hidden = true;
      status.textContent = 'Password updated. Go back to Finish Room and sign in with your new password.';
    } catch {
      status.textContent = 'Could not confirm the password change. You may need to try signing in or request a fresh reset.';
    } finally {
      submit.disabled = false;
    }
  });
}
