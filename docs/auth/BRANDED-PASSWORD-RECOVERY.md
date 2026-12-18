# Branded password recovery link

## Why this exists

Resend reports the message as **Delivered**, which means the recipient mail server accepted it; it does not guarantee inbox placement. The Resend recommendation about mismatched URLs is a deliverability signal, not proof of a hard delivery failure.

Supabase documents that some mail clients and security scanners prefetch single-use confirmation URLs. The recovery page in this change deliberately waits for the user to click before calling `verifyOtp`, so a background GET does not consume the token.

## Staging-only rollout

Project: `dcxnzyylpzjnalqdpwpt`

1. Open Staging Authentication → Email Templates → Reset Password. Save the existing subject and HTML to a private local backup. Save the current Site URL and redirect allow list from Authentication → URL Configuration in the same backup.
2. Add the exact `https://<staging-preview-host>/auth/confirm` callback to the existing allow list and retain all existing entries. The application requests `<current-origin>/auth/confirm`. Use the preview under test and confirm it reaches the app without a deployment protection prompt for the test recipient.
3. Set the subject to `重置 Three Brothers Coffee OS 密码` and use [password-recovery.html](password-recovery.html) as the complete template. Leave the Site URL, sender and unrelated templates as configured.
4. To roll back, restore the previous subject and HTML, then remove only the exact callback added in step 2.

The page at `/auth/confirm` displays a button. Only a user click invokes `supabase.auth.verifyOtp({ token_hash, type: "recovery" })`; success proceeds to `/reset-password`.

## Sender identity

Do not change the sender to `support@` until that mailbox or alias exists and can receive replies. The current verified sender `noreply@tbcoffeeos.com` is valid; the Resend warning is a recommendation, not a delivery error.

## Verification checklist

Use a dedicated Staging-only account with a monitored inbox and use separate browser sessions for each check. Keep email addresses, reset links, passwords and tokens out of issue comments, screenshots and logs.

1. Request a reset and confirm delivery in the mailbox. Record the delivery time and whether the message reached Inbox, Spam or Promotions.
2. Check the email link leads directly to the exact Staging callback. Load it in a clean browser session without clicking the confirmation button. Then open the same link in a second clean session, click **验证并设置新密码**, and verify navigation to `/reset-password`. Success in the second browser shows that loading the confirmation page alone did not consume the token.
3. Set a fresh password. Sign out and verify fresh sign-in succeeds with the new password and fails with the previous password.
4. Reopen the used link in a clean session. Verify confirmation is rejected and that the reset form remains unavailable.
5. Request a separate link after the configured send cooldown. Wait until after the configured Email OTP expiration, then verify rejection in a clean session. Record the configured lifetime and elapsed time without changing project-wide expiration.
6. Record the deployed commit, environment, test steps and outcomes with personal information redacted.

Disable Resend click tracking for Supabase Auth emails so tracking does not rewrite one-time authentication links.
