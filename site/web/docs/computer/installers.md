---
title: Installer builder
title_yue: 安裝程式製作
---
Makes a proper Windows setup for a folder with a program in it. It is in the app: **Tools**, then **Installer builder**.

**One project, seven results**

Setup.exe, Inno Setup, NSIS, MSI, Squirrel, MSIX and a portable zip.

**Steps**

1. Choose the folder, give it a name and a version.
2. Choose what else it does: a Start menu entry, the search path, kinds of file it opens, a Windows service, or steps of your own.
3. Look at the pages of the setup. Press one to leave it out or put it back.
4. Build. The files are saved beside the folder and replace nothing.

**Good to know**

- Without a certificate of your own the setup is not signed, and Windows may warn whoever runs it.
- The free compilers for Inno Setup, NSIS and MSI are fetched the first time and checked before use.
- On Linux a machine of GitHub builds the Windows kinds. That way was tried with a stand-in for the account only.

The app is on the [Downloads](#/downloads) page.
