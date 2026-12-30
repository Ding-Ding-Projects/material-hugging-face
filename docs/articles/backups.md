# Back up a model with a password

![The backups page with the models on this computer, a finished backup and the steps to bring one back](../pictures/backups.webp)

Open **Backups** under **Local**, or press the padlock beside a downloaded model. The app locks the whole model on this computer with a password you pick, and sends it to a public repository of yours at Docker Hub.

1. Press **Back up** beside a model and give the repository a name. A plain name gives less away.
2. Sign in to Docker Hub in the small window that opens. Use an access token instead of your password if you can. It is kept by the safe storage of your system, never in a file as plain text.
3. Pick a password, or let the app make a strong one. **Write it down somewhere safe. Nobody can bring a forgotten password back, and without it the backup is lost.**

You can use the rest of the app while it runs, pause it, or close the app. It goes on where it stopped.

## What others can see

The repository is public. Everyone can see your Docker Hub user name, the name of the repository, when the backup was made, about how large it is and how many parts it has. Nobody can see which model it is, its files or their names without the password.

## Bring a backup back

Go to **Bring a backup back** on the same page, also on another computer. Give the name of the repository, press **Look for backups**, open one with its password and press **Bring it back**. Each file is compared with what was backed up before it takes its place. No Docker Hub account is needed for this.

## Good to know

- A half downloaded model cannot be backed up. Finish its download first.
- Docker Hub gives no fixed size limit for public repositories, but it may slow down or charge accounts that use far more than others. Free accounts can fetch about 200 times in six hours, and 100 times without an account.
- The licence of the model still counts. Some do not allow it to be passed on, not even locked.
- If your Docker Hub account makes new repositories private, the app says so after the backup. You can change that in the settings of the repository there.
- To remove a backup, delete its tag at Docker Hub.
