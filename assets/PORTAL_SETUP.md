# Triv Interiors client portal setup

The public website remains static on Hostinger. Supabase provides sign-in, project storage, and row-level access control.

## 1. Configure Supabase

1. Create a Supabase project.
2. In the SQL Editor, run `supabase-setup.sql`.
3. In Project Settings → API, copy the Project URL and the publishable key (or legacy `anon` key) into `assets/portal-config.js`:

   ```js
   window.TRIV_SUPABASE_CONFIG = {
     url: "https://YOUR-PROJECT.supabase.co",
     publishableKey: "YOUR-PUBLISHABLE-OR-ANON-KEY"
   };
   ```

   Only use the publishable/anon key here. Never put a Supabase `service_role` or secret key in website files.

4. In Authentication → URL Configuration, set the site URL to your production website URL and add the portal URL (for example, `https://your-domain.com/portal.html`) to the allowed redirect URLs.
5. In Authentication → Providers, keep email/password enabled. Disable public sign-ups to keep access invite-only.

## 2. Add staff and invite customers

1. In Authentication → Users, invite your own staff email. Open the invite link and set a password.
2. Once the profile is created, run this in the SQL Editor, replacing the email:

   ```sql
   update public.profiles
   set role = 'staff'
   where email = 'your-staff-email@example.com';
   ```

3. Invite each customer from Authentication → Users. They set their password from the email link and then sign in at `/portal.html`.
4. In the staff workspace, choose the customer's account to create a project, adjust its status, and reply in that project's conversation.

Customer accounts can read only their own profile and assigned projects/messages. Staff access is enforced by database row-level security, not just by the page UI.

## 3. Publish on Hostinger

Upload the website files and folders, including `portal.html`, `assets/portal.css`, `assets/portal.js`, and the configured `assets/portal-config.js`, to the same public website directory as `index.html`. Keep `supabase-setup.sql` for setup; it does not need to be public.

After deployment, test with a staff account and a separate customer account. Confirm that the customer sees only their own project and cannot access another customer's project.
