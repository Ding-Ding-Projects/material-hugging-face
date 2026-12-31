# Use the app from a browser or a phone

![Web control before the one press: a username and a password for the page, where it runs, the four steps, and the way to join another one](../pictures/web-control.webp)

**Web control** is under Local. One press puts up a page of your own in Docker. Any browser then sees and steers this app: chats with your models, downloads, model servers, your AI plan, and coding agents with their questions.

## Put it up

1. Open **Local**, then **Web control**.
2. Type a username and a password for the page, or leave them empty. Left empty, the first person who opens the page on this computer registers.
3. Press **Host it**. Docker is fetched if it is missing, the page is built from files of this app, started, and asked whether it answers. Docker's own terms are yours to accept in its window.

The page then shows its link, to copy or to open. Hosting on another computer works too, if this one reaches it over SSH with your own keys and Docker is on it. The owner is then chosen here first.

## At home and on a phone

At first only the computer that hosts the page reaches it. **Reachable at home** opens it to your home network, once an owner exists. It is never opened to the internet.

A browser warns once that the connection is not private, because no company vouches for an address at home. It is locked all the same. Computers and phone apps that join show a short code. Compare it with the one under **Home network**.

On an iPhone the page can go on the Home Screen: open it in Safari, press Share, then **Add to Home Screen**. It gets its own icon and asks you to sign in once more. If it says that it cannot connect there, the iPhone has to be told to trust the maker of the page's certificate. The page explains that step under Settings, and what it means.

## More computers

Open the same place in the app on the other computer, press **Join with a link**, paste the link for the home network, compare the code, and sign in. The password is used once and not kept. The computer keeps a key of its own and calls the page; no port is opened on it. The page lists every computer by name, and either side can end it.

## What the page may do

Each computer decides for itself: nothing, looking only, or control. **Watch** plays a coding job as [a film](coding-film.md), live or again, and its questions can be answered in it. Coding agents still ask before each step, and the page can answer, add up to 25 yes credits at a time, or stop them. Full yolo is only switched on in the app. The page can always stop it.

The page never sees your tokens, your disk or Docker. Closing the window keeps the app beside the clock while **Keep running when the window is closed** is on. Quit it there.

## If something goes wrong

| What you see | What helps |
| --- | --- |
| The password is forgotten | **Reset the account** in the app that hosts the page. The computers stay |
| A computer shows as away | Its app is closed, or it sleeps |
| A port is in use | Choose others under **Ports** before you press **Host it** |
| Everything should go | **Remove** takes away the page, its account and its list, and nothing else |
