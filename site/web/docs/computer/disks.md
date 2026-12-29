---
title: Virtual disks on Windows
title_yue: Windows 虛擬磁碟
---
A web page cannot reach the disks of a computer, so this tool is in the app: **Tools**, then **Virtual disks**. It needs Windows.

**What it does**

- Shows the VHD, VHDX, VHD Set and ISO files in a folder. Looking changes nothing.
- Makes a new disk, attaches it and ejects it. It can be mounted each time you sign in.
- Prepares an empty disk with one partition, a file system and a letter. A disk with something on it is refused.
- Makes a disk larger or smaller, changes it to another kind, and gives unused room back to the computer.
- Keeps disks that build on another disk, and joins such a chain into one whole disk.
- Keeps points to go back to, for a VHD Set.

**Good to know**

- Windows asks for permission before it attaches or changes a disk. Answer its prompt, then wait.
- A VHD holds at most 2040 GB. Choose VHDX for more.
- Changing the kind of a disk makes a second file and leaves the first alone, so keep room for both.

The app is on the [Downloads](#/downloads) page.
