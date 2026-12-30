# Features shared by all of our apps

96 done, 6 partly, 0 missing, 5 not needed here, of 107. Each of them names the place in the code that holds it in [features-proof.json](features-proof.json), and a test checks that. "Done" means it is in the app and its automatic tests pass. The published app is also installed, opened and pressed through on Windows by GitHub Actions after each release; what only a person's own account or computer can show says so.

| Feature | State | Note |
| --- | --- | --- |
| Job Experience Document default product wording | Not needed here | It is for apps about job applications, and this one has none |
| Language modes | Done |  |
| Funny-level sliders and the dialog emoji switch | Done |  |
| Local personal-vocabulary JSON upload | Done |  |
| Drop a personal-vocabulary JSON onto the application | Done |  |
| Universal School mode | Done |  |
| Spoken narrator and voice pickers | Done |  |
| Polished action sounds with a Settings switch | Done |  |
| Scheduled and external settings sources | Done |  |
| Renaming the application | Done |  |
| ADHD modes | Done |  |
| Dim sum surprise | Done |  |
| Public dim-sum photo source | Done |  |
| Material Design 3 conformance | Done |  |
| Workflow navigation and window chrome | Done |  |
| Material Design 3 motion with a complete reduced-motion path | Done |  |
| Shiny highlight on every important button | Done |  |
| Live charts in the Liveline style | Done | Training curves, download speed and the time Hugging Face takes to answer |
| "Did you clean the mess yet?" every 3 hours | Done |  |
| "Update coming soon" with detailed progress | Done |  |
| Per-element appearance editor | Done |  |
| Infinite colour picker and translator | Done |  |
| Application logo customization | Done |  |
| Overlays and panels | Done |  |
| Collapsible filters and statistics | Done |  |
| Accessibility, sizing, and layout without layout clipping defect | Done |  |
| Functional UI and truthful empty states | Done |  |
| Greyed-out controls explain why and how to ungrey them | Done |  |
| Practical in-app onboarding | Done |  |
| Application extension support | Done |  |
| Browser-style tabbed navigation | Done |  |
| Regex builder on every search surface | Done |  |
| Ctrl+Shift+F command palette | Done |  |
| A context menu on every element | Done |  |
| Context menus show working shortcuts | Done |  |
| Rich controls wherever a value is shown | Done | Settings in the search, who sees a repository, copies of an endpoint, schedules, history and more change where they stand; a card that is one whole link shows its values only, since a control cannot sit inside a link |
| Guided forms | Done |  |
| Per-control info icon buttons | Done |  |
| Settings that explain themselves | Done |  |
| Quick add beside every Settings pointer | Done | Account, offline mode and code editor; a test finds any message without its button |
| Choose the profile folder and save folder; the profile folder is a repository | Done |  |
| A drop helper beside every folder and file path box | Done |  |
| Presets for blank-slate editors | Done |  |
| Confusion: what the application is doing right now | Done |  |
| Two-key super confirmation | Done |  |
| Toy locks on every element | Done |  |
| Support Tickets recovery desk | Done |  |
| The unlock ladder | Done |  |
| Built-in authenticator | Done |  |
| QR pairing for OTP registration | Done |  |
| Free by default, honest when paid, never nagging | Done |  |
| The first account created becomes the owner | Not needed here | There is no shared host to own |
| Private bug or failure log repository | Partly | Built; not run against a real repository |
| Local version history | Done |  |
| Export everything, in every format | Done |  |
| Bulk actions everywhere | Done |  |
| Changelog viewer | Done |  |
| Offline documentation browser in every application | Done |  |
| Provider-authored text is rendered | Done |  |
| Non-blocking notifications and their centre | Done |  |
| Workspaces use dockview | Done |  |
| Every rich text box uses TinyMCE | Done | Version 6.8.6, the last one under the MIT licence, chosen by the owner; this is an exception to the rule of the newest version. Its 5 known holes were mended only in version 7 and later, so it runs in a closed frame and all text is cleaned before, inside and after it. See docs/articles/formatted-text.md |
| Universal local file converter | Done | 7z, RAR, HEIC, TIFF and more video kinds use programs already on the computer, and the list says when one is missing |
| Full local Base64 toolkit | Done |  |
| Universal quicktype type generator and GUI JSON editor | Done |  |
| Full Microsoft Windows virtual disk manager | Done | Making, attaching, growing, shrinking, converting, compacting, preparing with a file system and a letter, chains and merging, disk sets with points to go back to, new identifiers and attaching at sign-in all ran for real on Windows in GitHub Actions |
| Quick pack on a public GitHub Actions runner | Partly | The half that runs on the runner is tried on a real one; the whole way with an account, a temporary repository and its deletion was only run against a stand-in |
| Universal throwaway Windows 11 test virtual machine creator and manager | Partly | Only run against stand-ins |
| Universal visual installer builder | Partly | Setup.exe, Inno Setup, NSIS, MSI, Squirrel, MSIX and a portable zip from one project, with the search path, variables, kinds of file, registry values, Windows services, own steps after installing and before removing, and its pages drawn and switched on or off; optional signing; an MSI, package, zip or NSIS setup opened as a project; each is built, installed, updated and removed on Windows in GitHub Actions. It can look first whether Windows 11, .NET Framework, Visual C++ or WebView2 is there. Without Windows, or when chosen, a GitHub runner builds them; the whole way with an account was only run against a stand-in |
| Universal Docker-hosted web app builder studio | Partly | Dragging, every element and setting, versions, HTML import, pages only for people who sign in, and real hosting in Docker on this computer or on another one over SSH; a site also goes into the person's own Amazon account, in one stack that is named before it is made and removed together, tried with Amazon's real program against a stand-in; neither that nor a Space is tried with a real account |
| Full Minecraft server creator and manager | Done | On this computer, in its Docker, or in the Docker of another computer over SSH. A real server ran on throwaway computers of GitHub Actions in all three ways: started, built in, saved, backed up while it ran, stopped, started again with everything still there, and brought back from its backup. Each player accepts the licence of the game with their own press |
| Minecraft whitelist-player Docker-hosted web app | Done | The approval page and its door run in the app or in a container of their own; the container is tried on GitHub Actions, and a whole visit with a stand-in player and stand-in Mojang |
| Minecraft world generator in every server tab | Done | Reads the choices from Mojang's real server files; a real server made a world to order on GitHub Actions and opened it |
| Universal local Ollama suite manager | Done | Fetches, checks, starts and removes a real Ollama, and a model was downloaded and answered on Windows and Linux in GitHub Actions; the whole library with every tag, its size and an estimate of whether it runs on this computer, which opens without a connection too; GGUF models on Hugging Face by search; several downloads in line; a model of your own; coding agents and programs of your own start with a model, shown word for word first; settings Ollama cannot start with are taken back. Talks with history and files are in the chat page |
| API running machine with Postman parity | Done |  |
| External editor and VS Code hand-off | Done | VSCodium is found, and opens a folder, a file with Chinese letters and an export on Windows in GitHub Actions |
| Browser-extension download hand-off surfaces | Done | The windows are tested in the running app, and the extension in a real Chromium with the real Hugging Face, in GitHub Actions |
| Publishing to a forge | Done | Several accounts, the owner, and a copy by way of this computer when Hugging Face cannot copy |
| Progress where it started, recovery where it broke | Done | Everything that takes longer than a moment is in the bar at the foot and on the Right now page, with its progress; what broke says why there and can be tried again |
| Queue it instead of making the user wait | Done | Downloads, chats, uploads, jobs and model tests run beside each other; uploads to one repository wait in a line |
| Drawing and annotation with Drawesome | Done | The same seven pens, eraser, shape-changing toolbar and exports, built natively; any picture in the app can be drawn on from its right-click menu |
| Per-surface completeness inventory and parity | Done | This list for the features and [design-parity.json](design-parity.json) for the screens, each checked by a test |
| Front-screen version and updated-at provenance | Done | On the first page, the welcome steps and Updates, from facts written when the build is made |
| Real screenshots wherever a surface is described | Done | The README and every article have pictures of the running app, the search and the lists over a page among them; tools that need Windows have none, since the pictures are taken on Linux |
| Committed screen recording | Done | `docs/pictures/tour.webp` |
| Checked-in design-reference parity | Done | Each of the 109 boards in design/ is tied to its screen in [design-parity.json](design-parity.json), with what differs; GitHub Actions keeps a page with every pair side by side |
| Layout clipping defect matrix for every built surface | Done | GitHub Actions opens every page at 1500, 960 and 560 pixels in English, Cantonese and the plain look, and fails on anything cut off or overlapping |
| Complete, scripted font vendoring | Done |  |
| Private vocabulary only after authentication | Done | The app and its files use ordinary words; your own words come only from a file you open |
| Status Hub registration and status surface | Partly | A status list of the project’s own checks is under Updates; the app is not registered on a hub |
| Discord status bridge | Not needed here | It belongs to the status hub, which is another app |
| Verified panic dispatch | Not needed here | It belongs to the status hub, which is another app |
| Tidbyt status frames | Not needed here | It belongs to the status hub, which is another app |
| One-command setup with an interactive TUI for every value | Done |  |
| Every application bundles its dependencies and prerequisites | Done | Fetched from their makers by the app when they are first needed: Java, Ollama, llama.cpp, uv, GitHub CLI, Git, Node.js, FFmpeg, 7-Zip, cloudflared, VSCodium, coding agents and Docker Desktop, whose terms a person accepts in its own window. VMware needs a sign-in at its maker, so a person gets that one |
| Genuine Squirrel.Windows installers | Done |  |
| Installing puts the application's command on PATH | Done | Installed for real on Windows by GitHub Actions |
| Chrome-style automatic updates | Done | An installed older version updated itself on Windows, checked by GitHub Actions |
| Original logo and packaged icon | Done |  |
| Dim sum release code names | Done | Chosen for each build, once each, shown in the notes and in the app |
| Drumroll, then reveal, when GitHub Actions is disabled | Done | Every answer that passes through the app is checked for it |
| Plain look: one switch to a generic look that keeps every feature | Done |  |
| A tiny online installer beside the full one | Done | About 0.1 MB, one click; each release is installed with it on Windows by GitHub Actions |
| Exports for the curious under running work | Done | What a piece of work did, with times, as a page, text, table or data |
| Questions people ask, in the app and on the site | Done | One file holds them for the app, the site, the README and the guide |
| The next step can start while another one runs | Done | Downloads, answers, uploads, backups, training and installs go on in the background, and what needs them waits in line |
| Codex reset meter with an estimate and updates in colour | Done | The numbers come from codex-reset.com and name it; a person's own times stay on the computer |
