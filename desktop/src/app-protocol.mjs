// The app:// scheme: serves the built web app and the sign-in window from their own folders only,
// each with a strict content security policy.
import { resolve, sep } from 'node:path';

export const POLICIES = {
  // The page. Styles are set from script by the components. Requests to Hugging Face go through the
  // main process, so the page itself may talk only to the app, and to the picture and public files it shows.
  ui: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; frame-src https://*.hf.space app://editor; font-src 'self' data:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  // The formatted text editor: TinyMCE in a frame of its own. No bridge, no server, no eval; pictures only for showing.
  editor: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: https:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors app://ui",
  // The sign-in window talks only to the desktop main process.
  prompt: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  // The window of a download handed over by the browser extension.
  handoff: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** The file inside `root` that a URL path names, or null if it points anywhere else. */
export function resolveInside(root, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const base = resolve(root);
  const file = resolve(base, `.${decoded.startsWith('/') ? '' : '/'}${decoded}`);
  return file.startsWith(base + sep) ? file : null;
}
