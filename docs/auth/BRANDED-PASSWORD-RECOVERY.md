# Branded password recovery link

## Why this exists

Resend reports the message as **Delivered**, which means the recipient mail server accepted it; it does not guarantee inbox placement. The Resend recommendation about mismatched URLs is a deliverability signal, not proof of a hard delivery failure.

Supabase documents that some mail clients and security scanners prefetch single-use confirmation URLs. The recovery page in this change deliberately waits for the user to click before calling `verifyOtp`, so a background GET does not consume the token.

## Staging-only rollout

Project: `dcxnzyylpzjnalqdpwpt`

In Supabase Dashboard → Authentication → Email Templates → Reset Password, replace the `{{ .ConfirmationURL }}` link with:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">
  Verify and reset password
</a>
```

Ensure the Staging Site URL is `https://app.tbcoffeeos.com` only if that is the intended host for the current test. If testing on a Vercel Preview URL, set the link host to that exact Preview origin for the test and add it to the Auth redirect allow list. Do not change Production templates as part of Staging validation.

The page at `/auth/confirm` displays a button. Only a user click invokes `supabase.auth.verifyOtp({ token_hash, type: "recovery" })`; success proceeds to `/reset-password`.

## Sender identity

Do not change the sender to `support@` until that mailbox or alias exists and can receive replies. The current verified sender `noreply@tbcoffeeos.com` is valid; the Resend warning is a recommendation, not a delivery error.

## Verification checklist

1. Save the Reset Password template in Staging only.
2. Request one password reset after the cooldown.
3. Confirm the email's visible link begins with the intended app host, not `*.supabase.co`.
4. Open the link. Merely loading `/auth/confirm` must not verify the token.
5. Click **验证并设置新密码**; confirm navigation to `/reset-password`.
6. Set a new password and verify login with it.
7. Check Resend events and the recipient's Inbox, Spam, and Promotions folders.

Disable Resend click tracking for Supabase Auth emails so tracking does not rewrite one-time authentication links.
