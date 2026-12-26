# Minecraft servers

![Two servers in a list, one on the computer and one in Docker, and what the computer has for them](../pictures/minecraft.webp)

Make a Java edition server with Vanilla, Paper or Fabric, under **Tools**. It runs on this computer, in Docker, which keeps it apart from your other files, or in the Docker of another computer that you reach over SSH. You read and accept the licence of the game yourself before the first start; the app never does it for you.

- **Console, players and settings** work while the server runs.
- **Worlds** can be made, kept, changed and brought in. Backups are made by hand or on a schedule.
- **Whitelist**: a player who is not on the list proves their account to Mojang and gets a code in the message that turns them away. Typed on your approval page, that code puts exactly that account on the list. The page and its door run in the app, or in a container of their own when the server is in Docker.

In Docker, visitors can look as if they all come from one address. Then there is no limit for each address, only the one for everybody together: 200 tries in ten minutes.

Servers on other computers are not built yet.

## On another computer

Under **Runs**, add the other computer as name@address. Your own SSH keys are used, and the app never asks for a password. At each start the files of the server travel there, players connect to that computer, and when the server stops the files come back. If the connection is lost in between, or you close the app, the newest files stay there: press **Bring the files back**, which saves, stops the server there and fetches them.
