# The web app builder

![The web app builder: elements to drag, the page itself and the settings of the chosen heading](../pictures/web-builder.webp)

Open **Tools**, then **Web app builder**. Put a site together by dragging, then run it.

1. Start with a page about something, a page that asks a model, instructions or an empty page. You can also bring in an HTML page.
2. Drag elements from the left onto the page, or press one to add it after the chosen element. Double-click words to write on the page.
3. Choose an element to set what it says and how it looks. **Tablet** and **Phone** hold only what differs there.
4. **Try it** shows the page as a visitor sees it.
5. **Host it** runs the site in Docker on this computer, puts it in a Hugging Face Space, or gives you the files.

A site is a readable project with its own `Dockerfile` and Compose file. It does not need this app to run.

## Running it in Docker

The new version is started where nobody sees it first. It takes over only when it answers. If it does not, the one before keeps running.

Only this computer can open the site unless you let the network in. A page that asks a model can use your account. The container then holds your token, so think about who can open it.

What people send through a form is kept in a Docker volume and shown under **Host it**.

## On another computer

Under **Where it runs**, add a computer that has Docker as `name@address`. It is reached over SSH with your own keys, and the app never asks for a password. Connect to it once in a terminal first, so that you can compare its fingerprint.

The site is built there. Without **Others on this network can open it**, only that computer itself can. If you let the site use your account, your token goes to that computer, and the app asks first.

## Versions

**Keep this version** needs Git on this computer. **Versions** shows any two side by side, with a list of what differs, and can bring an older one back. Bringing one back is a new step that you can undo.

## Not there yet

Hosting on Amazon or as a system image of its own; pages with a sign-in; and dragging a frame around several elements.

## Pages only for some people

Turn on **Only for people who sign in** in the settings of a page. Whoever opens it is sent to a page to sign in. The builder makes that page, or uses yours when an open page has the **Sign in** element. When the site runs, add people under **Who may sign in** with a name and a password. The site keeps a sum of each password and never the password. A visit lasts 12 hours, and ends at once when you take the person off the list. Pictures on a closed page can still be opened by anyone who knows their address.

On a host where nothing can be kept in a file, such as a free Space, put the line that `node people.mjs hash NAME` prints into a secret called `PEOPLE`.
