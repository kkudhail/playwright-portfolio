import path from 'path';

// Saved logged-in session for standard_user. Written by tests/auth.setup.ts and
// used as the default storageState by the browser projects in playwright.config.ts.
// The playwright/.auth folder is git-ignored.
export const STANDARD_USER_AUTH = path.join(__dirname, '../../playwright/.auth/user.json');
