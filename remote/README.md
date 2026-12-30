# Web control

A page of your own for Material Hugging Face. The desktop app hosts it in Docker on a computer at home, and any browser, phone included, then sees and steers the app: chats with its models, downloads, model servers, and coding agents with their questions. Several computers can join one page.

- `server/`: a small server without packages. Two doors: a plain one that only this computer reaches, and a locked one for the home network that stays shut until somebody registered. It never opens itself to the internet.
- `shared/`: rules that the page, the server and the desktop app all use.
- `web/`: the page, made from the desktop app's own parts.
- `design/`: its screens.
- `test/`: the tests, a made-up computer to try with, and `show.mjs`, which starts everything on your own computer.
- `Dockerfile`: the desktop app builds this image where it is hosted. No image is published anywhere.

The desktop app's half is in `desktop/src/remote/`.

## How it is kept safe

- The first person registers a username and a password, or the owner is typed into the app before hosting. After that registering is closed for good. The server keeps a scrypt form of the password.
- Every request needs the right address, the right origin, a cookie and a second secret that only the page knows. Another website, or another program on another port, gets nothing.
- Computers call the page, never the other way round, and prove who they are with a key of their own. No port is opened on them.
- Each computer decides for itself whether it can be looked at or controlled. Coding agents ask before each step. Switching that asking off is only possible in the app itself, and this page can always stop them.
- The container has a read-only disk, no rights, no folder of the computer, no token and no way to Docker.
- On the home network the page uses a certificate it made itself, so a browser warns once. Its maker is limited to home addresses.

Try it: `npm ci`, `node node_modules/vite/bin/vite.js build -c remote/web/vite.config.ts`, `node remote/test/show.mjs`.
