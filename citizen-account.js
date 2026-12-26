/* Citizen423Report member account and profile controls.
   Shares the same Supabase auth session as the main 423.news app. */
(function () {
  'use strict';
  if (!window.supabase || !window.supabase.createClient) return;
  var URL_ = 'https://kdiwehqtezlhecxsoysj.supabase.co';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkaXdlaHF0ZXpsaGVjeHNveXNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDQzOTEsImV4cCI6MjEwNjIyMDM5MX0.upw9MEq05Gs3czsmnknR1d37I2n3a681XzTJU-MGWwE';
  var sb = window.supabase.createClient(URL_, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  var user = null, profile = null, modal = null;
  var DEFAULT_AVATAR = '/icon-192.png';
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function verified(u) { return !!(u && (u.email_confirmed_at || u.confirmed_at)); }
  function ensureUi() {
    if (!document.getElementById('citizenAccountStyles')) {
      var st = document.createElement('style');
      st.id = 'citizenAccountStyles';
      st.textContent = '#citizenAccountModal{position:fixed;inset:0;z-index:10000;background:rgba(2,10,20,.78);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto}#citizenAccountModal[hidden]{display:none}#citizenAccountModal .cam-card{width:min(100%,520px);max-height:calc(100vh - 28px);overflow:auto;background:#0c1b2b;color:#f4f8fc;border:1px solid #35516d;border-radius:18px;padding:20px;box-shadow:0 24px 70px rgba(0,0,0,.5)}#citizenAccountModal h2{margin:0 34px 8px 0;font-size:23px}#citizenAccountModal p{color:#bdcbd9;line-height:1.5}#citizenAccountModal label{display:block;font-weight:700;font-size:13px;margin:12px 0 6px}#citizenAccountModal input:not([type=checkbox]):not([type=file]){width:100%;padding:12px;border:1px solid #45617d;border-radius:9px;background:#071321;color:#fff;font:inherit;box-sizing:border-box}#citizenAccountModal input[type=file]{width:100%;color:#cbd8e5}#citizenAccountModal .cam-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:16px}#citizenAccountModal button{border:0;border-radius:9px;padding:11px 14px;font-weight:800;cursor:pointer;background:#ffd34e;color:#10243a}#citizenAccountModal button.secondary{background:#213a52;color:#edf5fc}#citizenAccountModal button:disabled{opacity:.55;cursor:wait}#citizenAccountModal .cam-close{float:right;background:transparent;color:#dce8f3;font-size:23px;padding:2px 8px}#citizenAccountModal .cam-note{font-size:13px;color:#a9bfd3}#citizenAccountModal .cam-status{padding:10px 12px;border-radius:9px;background:#142d42;margin:12px 0;font-size:13px}#citizenAccountModal .cam-status.ok{border:1px solid #267c61;color:#b5f1d6}#citizenAccountModal .cam-status.warn{border:1px solid #a47728;color:#ffe2a0}#citizenAccountModal .cam-avatar{width:88px;height:88px;object-fit:cover;border-radius:50%;border:2px solid #6c8ba8;background:#142d42}#citizenAccountModal .cam-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}#citizenAccountModal .cam-check{display:flex;gap:9px;align-items:flex-start;font-weight:500}#citizenAccountModal .cam-check input{margin-top:3px}@media(max-width:480px){#citizenAccountModal .cam-card{padding:16px}#citizenAccountModal .cam-grid{grid-template-columns:1fr}}';
      document.head.appendChild(st);
    }
    if (!document.getElementById('citizenAccountModal')) {
      modal = document.createElement('div');
      modal.id = 'citizenAccountModal';
      modal.hidden = true;
      modal.innerHTML = '<section class="cam-card" role="dialog" aria-modal="true" aria-labelledby="camTitle"><button type="button" class="cam-close" data-cam-close aria-label="Close">×</button><div id="camContent"></div></section>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) {
        if (e.target === modal || e.target.closest('[data-cam-close]')) close();
      });
      modal.addEventListener('submit', onSubmit);
      modal.addEventListener('click', onAction);
      modal.addEventListener('change', onChange);
    }
  }
  function show(html) {
    ensureUi();
    document.getElementById('camContent').innerHTML = html;
    modal.hidden = false;
    var first = modal.querySelector('input:not([type=file]),button:not([data-cam-close])');
    if (first) first.focus();
  }
  function close() { if (modal) modal.hidden = true; }
  function message(text, kind) {
    var el = document.getElementById('camMessage');
    if (el) { el.className = 'cam-status ' + (kind || ''); el.textContent = text; }
  }
  function updateHeader() {
    var link = document.getElementById('accountLink');
    if (!link) return;
    var label = document.getElementById('accountLabel');
    var avatar = document.getElementById('headerAvatar');
    if (user) {
      if (label) label.textContent = profile && profile.display_name || 'My profile';
      if (avatar) avatar.src = profile && profile.avatar_url || DEFAULT_AVATAR;
      link.setAttribute('aria-label', 'Open your Citizen423Report profile');
    } else {
      if (label) label.textContent = 'Sign in';
      if (avatar) avatar.src = DEFAULT_AVATAR;
      link.setAttribute('aria-label', 'Sign in or create an account');
    }
  }
  async function loadProfile() {
    if (!user) { profile = null; updateHeader(); return; }
    var r = await sb.from('news_profiles').select('id,display_name,avatar_url,promo_optin').eq('id', user.id).maybeSingle();
    profile = r.error ? null : (r.data || null);
    updateHeader();
  }
  function openAuth(mode, note) {
    var signup = mode === 'signup';
    show('<h2 id="camTitle">' + (signup ? 'Create your Citizen423Report account' : 'Sign in to Citizen423Report') + '</h2>' +
      '<p>Use one 423.news account to share reports, manage your profile and follow community updates.</p>' +
      (note ? '<div class="cam-status warn">' + esc(note) + '</div>' : '') +
      '<form id="camAuthForm" data-mode="' + (signup ? 'signup' : 'signin') + '">' +
      (signup ? '<label for="camName">Display name</label><input id="camName" name="name" maxlength="60" required autocomplete="nickname">' : '') +
      '<label for="camEmail">Email address</label><input id="camEmail" name="email" type="email" required autocomplete="email">' +
      '<label for="camPassword">Password</label><input id="camPassword" name="password" type="password" minlength="8" required autocomplete="' + (signup ? 'new-password' : 'current-password') + '">' +
      (signup ? '<label class="cam-check"><input type="checkbox" name="promo"><span>Email me local offers and promotions. Optional.</span></label>' : '') +
      '<div id="camMessage" class="cam-status" aria-live="polite"></div>' +
      '<div class="cam-actions"><button type="submit">' + (signup ? 'Create account' : 'Sign in') + '</button><button class="secondary" type="button" data-cam-mode="' + (signup ? 'signin' : 'signup') + '">' + (signup ? 'I already have an account' : 'Create an account') + '</button>' +
      (!signup ? '<button class="secondary" type="button" data-cam-reset>Forgot password?</button>' : '') + '</div></form>');
  }
  function openVerification(email, note) {
    show('<h2 id="camTitle">Verify your email address</h2><div class="cam-status warn">' + esc(note || 'Your account is not verified yet. Check your inbox for the confirmation link.') + '</div>' +
      '<p>We will not mark the address as verified until Supabase confirms the email link. Check your spam folder too.</p>' +
      '<label for="camVerifyEmail">Email address</label><input id="camVerifyEmail" type="email" value="' + esc(email || '') + '">' +
      '<div id="camMessage" class="cam-status" aria-live="polite"></div><div class="cam-actions"><button type="button" data-cam-resend>Resend confirmation email</button><button type="button" class="secondary" data-cam-mode="signin">Back to sign in</button></div>');
  }
  function openProfile() {
    if (!user) return openAuth('signin');
    var ok = verified(user);
    var avatar = profile && profile.avatar_url || DEFAULT_AVATAR;
    show('<h2 id="camTitle">Your Citizen423Report profile</h2>' +
      '<div class="cam-status ' + (ok ? 'ok' : 'warn') + '">' + (ok ? 'Email verified' : 'Email not verified. Verify before submitting a community report.') + '</div>' +
      '<form id="camProfileForm"><div style="display:flex;align-items:center;gap:14px"><img class="cam-avatar" id="camPreview" src="' + esc(avatar) + '" alt="Profile picture"><div><b>Profile picture</b><div class="cam-note">JPG, PNG or WebP. Maximum 3 MB.</div></div></div>' +
      '<label for="camAvatar">Upload profile picture</label><input id="camAvatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp">' +
      '<div class="cam-actions"><button class="secondary" type="button" data-cam-remove-avatar>Remove picture</button></div>' +
      '<label for="camDisplayName">Display name</label><input id="camDisplayName" name="display_name" maxlength="60" required value="' + esc(profile && profile.display_name || user.user_metadata && user.user_metadata.name || '') + '">' +
      '<label>Email address</label><input value="' + esc(user.email || '') + '" disabled>' +
      '<label class="cam-check"><input type="checkbox" name="promo" ' + (profile && profile.promo_optin ? 'checked' : '') + '><span>Send me local offers and promotions from 423 businesses.</span></label>' +
      '<div id="camMessage" class="cam-status" aria-live="polite"></div><div class="cam-actions"><button type="submit">Save profile</button>' +
      (!ok ? '<button type="button" class="secondary" data-cam-resend>Resend verification</button>' : '') +
      '<button type="button" class="secondary" data-cam-email>Change email</button><button type="button" class="secondary" data-cam-password>Change password</button></div></form>' +
      '<p class="cam-note">Push-alert settings and your complete post history are available in <a href="/index.html#/profile">your 423.news account page</a>.</p>' +
      '<div class="cam-actions"><button class="secondary" type="button" data-cam-signout>Sign out</button></div>');
  }
  async function resend(email) {
    if (!email) return message('Enter the email address used to create the account.', 'warn');
    var r = await sb.auth.resend({ type: 'signup', email: email, options: { emailRedirectTo: location.origin + '/community.html' } });
    if (r.error) return message(r.error.message, 'warn');
    message('Confirmation email sent. Open its link, then return here and sign in.', 'ok');
  }
  async function onSubmit(e) {
    var form = e.target;
    if (form.id === 'camAuthForm') {
      e.preventDefault();
      var fd = new FormData(form), mode = form.getAttribute('data-mode');
      var email = String(fd.get('email') || '').trim(), password = String(fd.get('password') || '');
      var submit = form.querySelector('button[type=submit]'); submit.disabled = true;
      var result;
      try {
        if (mode === 'signup') {
          result = await sb.auth.signUp({ email: email, password: password, options: {
            data: { name: String(fd.get('name') || '').trim(), promo: fd.get('promo') ? 'true' : 'false' },
            emailRedirectTo: location.origin + '/community.html'
          }});
          if (result.error) throw result.error;
          var newUser = result.data && result.data.user;
          if (!verified(newUser)) {
            if (result.data && result.data.session) await sb.auth.signOut();
            return openVerification(email, 'Account created. Email verification is still pending.');
          }
          await loadProfile();
          return openProfile();
        } else {
          result = await sb.auth.signInWithPassword({ email: email, password: password });
          if (result.error) {
            var low = String(result.error.message || '').toLowerCase();
            if (low.indexOf('email not confirmed') >= 0 || low.indexOf('not confirmed') >= 0) return openVerification(email, 'Supabase rejected sign-in because this email is not confirmed.');
            throw result.error;
          }
          user = result.data.user || null;
          if (!verified(user)) {
            await sb.auth.signOut();
            user = null;
            return openVerification(email, 'This account has not completed email verification.');
          }
          await loadProfile();
          return openProfile();
        }
      } catch (err) {
        message(err && err.message || 'Account request failed.', 'warn');
      } finally {
        if (submit && submit.isConnected) submit.disabled = false;
      }
    }
    if (form.id === 'camProfileForm') {
      e.preventDefault();
      if (!user) return openAuth('signin');
      var pf = new FormData(form), name = String(pf.get('display_name') || '').trim(), file = pf.get('avatar');
      if (!name) return message('Enter a display name.', 'warn');
      if (file && file.size && (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024)) return message('Choose a JPG, PNG or WebP image up to 3 MB.', 'warn');
      var button = form.querySelector('button[type=submit]'); button.disabled = true;
      try {
        var patch = { display_name: name, promo_optin: !!pf.get('promo') };
        if (file && file.size) {
          var path = user.id + '/avatar';
          var up = await sb.storage.from('member-avatars').upload(path, file, { contentType: file.type, upsert: true });
          if (up.error) throw up.error;
          patch.avatar_url = sb.storage.from('member-avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
        }
        var save = await sb.from('news_profiles').update(patch).eq('id', user.id);
        if (save.error) throw save.error;
        await loadProfile();
        openProfile();
        message('Profile saved.', 'ok');
      } catch (err) {
        message(err && err.message || 'Could not save profile.', 'warn');
      } finally {
        if (button && button.isConnected) button.disabled = false;
      }
    }
  }
  async function onAction(e) {
    var b = e.target.closest('[data-cam-mode],[data-cam-resend],[data-cam-reset],[data-cam-remove-avatar],[data-cam-email],[data-cam-password],[data-cam-signout]');
    if (!b) return;
    if (b.hasAttribute('data-cam-mode')) { openAuth(b.getAttribute('data-cam-mode')); return; }
    if (b.hasAttribute('data-cam-resend')) {
      var em = document.getElementById('camVerifyEmail');
      await resend(em ? em.value.trim() : user && user.email); return;
    }
    if (b.hasAttribute('data-cam-reset')) {
      var email = document.getElementById('camEmail');
      if (!email || !email.value.trim()) return message('Enter your email address first.', 'warn');
      var rr = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + '/community.html' });
      if (rr.error) return message(rr.error.message, 'warn');
      return message('Password reset email sent. Follow the link to return here and choose a new password.', 'ok');
    }
    if (b.hasAttribute('data-cam-remove-avatar')) {
      if (!user) return;
      var rm = await sb.storage.from('member-avatars').remove([user.id + '/avatar']);
      if (rm.error) return message(rm.error.message, 'warn');
      var up = await sb.from('news_profiles').update({ avatar_url: null }).eq('id', user.id);
      if (up.error) return message(up.error.message, 'warn');
      await loadProfile(); openProfile(); return message('Profile picture removed.', 'ok');
    }
    if (b.hasAttribute('data-cam-email')) {
      show('<h2 id="camTitle">Change email address</h2><p>Supabase will send confirmation instructions for the new address. The change is not complete until the required confirmation step succeeds.</p><form id="camEmailForm"><label for="camNewEmail">New email address</label><input id="camNewEmail" type="email" required><div id="camMessage" class="cam-status"></div><div class="cam-actions"><button type="submit">Send email-change confirmation</button><button type="button" class="secondary" data-cam-back>Back to profile</button></div></form>');
      return;
    }
    if (b.hasAttribute('data-cam-password')) {
      show('<h2 id="camTitle">Change password</h2><form id="camPasswordForm"><label for="camNewPassword">New password</label><input id="camNewPassword" type="password" minlength="8" required autocomplete="new-password"><div id="camMessage" class="cam-status"></div><div class="cam-actions"><button type="submit">Update password</button><button type="button" class="secondary" data-cam-back>Back to profile</button></div></form>');
      return;
    }
    if (b.hasAttribute('data-cam-signout')) {
      var so = await sb.auth.signOut();
      if (so.error) return message(so.error.message, 'warn');
      user = null; profile = null; updateHeader(); close(); return;
    }
  }
  async function onChange(e) {
    if (e.target.id === 'camAvatar' && e.target.files && e.target.files[0]) {
      var file = e.target.files[0];
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024) return message('Choose a JPG, PNG or WebP image up to 3 MB.', 'warn');
      var preview = document.getElementById('camPreview');
      if (preview) preview.src = URL.createObjectURL(file);
    }
  }
  if (modal) {}
  function accountClick(e) {
    e.preventDefault();
    if (user) openProfile(); else openAuth('signin');
  }
  var link = document.getElementById('accountLink');
  if (link) link.addEventListener('click', accountClick);
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'camEmailForm') {
      e.preventDefault();
      var email = document.getElementById('camNewEmail').value.trim();
      sb.auth.updateUser({ email: email }).then(function (r) {
        if (r.error) message(r.error.message, 'warn');
        else message('Confirmation instructions sent. Complete the email confirmation before using the new address.', 'ok');
      });
    } else if (e.target.id === 'camPasswordForm') {
      e.preventDefault();
      var password = document.getElementById('camNewPassword').value;
      sb.auth.updateUser({ password: password }).then(function (r) {
        if (r.error) message(r.error.message, 'warn');
        else { message('Password updated.', 'ok'); setTimeout(openProfile, 700); }
      });
    }
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-cam-back]')) openProfile();
  });
  sb.auth.onAuthStateChange(function (event, session) {
    setTimeout(async function () {
      user = session && session.user || null;
      await loadProfile();
      if (event === 'PASSWORD_RECOVERY') {
        show('<h2 id="camTitle">Set a new password</h2><form id="camPasswordForm"><label for="camNewPassword">New password</label><input id="camNewPassword" type="password" minlength="8" required><div id="camMessage" class="cam-status"></div><div class="cam-actions"><button type="submit">Save new password</button></div></form>');
      }
    }, 0);
  });
  sb.auth.getSession().then(async function (r) {
    user = r.data && r.data.session && r.data.session.user || null;
    await loadProfile();
  });
  window.Citizen423Account = { open: function () { user ? openProfile() : openAuth('signin'); } };
})();