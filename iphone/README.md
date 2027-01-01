# iPhone app

An iPhone app for the web control of Material Hugging Face. The page itself comes from your own computer, so there is one interface to look after. The app adds what a page in Safari can't do:

- It compares the code of your computer's certificate with you once, remembers it, and refuses any other.
- It keeps your sign-in in the iPhone's Keychain and can ask for Face ID before it opens.
- It remembers more than one computer and says plainly when one can't be reached.
- It shows alerts for approvals and finished work while it is open, and now and then after you leave it.
- It has a plain mode, a search with patterns in every menu, English and Cantonese.

## Put the app on your iPhone from Windows, for free

**Not tried on a real iPhone yet.** The steps follow the makers' own guides as they stood on December 30, 2026.

You need a Windows computer, a USB cable, an iPhone with iOS 17.4 or newer and an Apple Account. No Mac and no payment.

AltStore Classic is not made by Apple. Its maker says that your Apple Account and password go only to Apple. That is the maker's word, and nobody here has checked it. If you would rather not type your usual password there, use a second Apple Account.

1. On Windows, install **iTunes** and open it once.
2. Download **AltServer for Windows** from [AltStore's own guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows), unpack it and run **Setup.exe**.
3. Connect the iPhone by cable, unlock it and tap **Trust** if it asks.
4. In iTunes, sign in with your Apple Account and turn on **Wi-Fi sync** for the iPhone.
5. Start **AltServer** as administrator. Click its icon beside the clock, then **Install AltStore**, then your iPhone. Type your Apple Account there. If Windows asks, allow private networks.
6. On the iPhone, open **Settings > General > VPN & Device Management**, tap your Apple Account and tap **Trust**.
7. On the iPhone, open **Settings > Privacy & Security > Developer Mode**, turn it on and restart. Apple warns that this makes the iPhone less protected. You can turn it off again when you no longer use such apps.
8. On the iPhone, open **AltStore**, go to **Sources**, tap **+** and paste this address:

   ```text
   https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/iphone-source/altstore.json
   ```

9. Open **HF Control** in that source and tap **Free**. AltServer has to be running on the computer, in the same Wi-Fi.
10. Open **HF Control** on your Home Screen and paste the link that the web control shows on your computer.

New versions then show up in AltStore under **My Apps**. Without the source, download the `.ipa` file from the newest "iPhone app" on the [releases page](https://github.com/Ding-Ding-Projects/material-hugging-face/releases) in Safari, tap it in **Files**, tap **Share** and choose **AltStore**.

### What a free Apple Account allows

These are [Apple's own limits](https://developer.apple.com/support/compare-memberships/):

- An app stops opening after 7 days until it is signed again. AltStore does that by itself while AltServer runs on a computer in the same Wi-Fi.
- Up to 3 such apps on an iPhone at once. AltStore is one of them.
- No alerts through Apple's push service. The app hears from your computer while it is open and for about half a minute after you leave it. After that iPhone lets it look only now and then, at times that iPhone picks. For an approval that can't wait, keep the app open.

## Signing with a paid membership, without a Mac

A membership costs 99 USD a year, or the price Apple shows for your country. It is not needed. With it, GitHub's Mac can sign the app and it stays valid for about a year instead of 7 days.

These steps have been tried with a certificate made for the test. A real one needs the membership, so Apple's own answers have not been seen here:

- making the private key and the request for Apple on Windows, with nothing to install: [`signing/make-key.ps1`](signing/make-key.ps1)
- signing and checking the app on GitHub's Mac: [`signing/sign.sh`](signing/sign.sh)
- replacing a certificate, noticing one that ends soon, and refusing one that has ended: [`signing/trial.sh`](signing/trial.sh)
- asking Apple for a new certificate and profile: [`signing/apple.mjs`](signing/apple.mjs), tried against a stand-in for Apple's service

It is not switched on, because it needs four repository secrets that only the owner can make. A signed file names the iPhones it is made for, so it must never go into a public release.

### How the keys change

| What | How long it lasts | Who changes it |
| --- | --- | --- |
| Certificate | about a year | the build asks Apple for a new one 30 days early, for the same private key |
| Profile | about a year | the build, 30 days early |
| Private key | no end | you, if it leaks |
| API key for Apple | no end | you, if it leaks |

The old certificate is not revoked, so an installed app keeps opening until its own day. A weekly look can warn when something ends within 30 days. The build has no right to write repository secrets.

If the private key leaks: revoke the certificate at developer.apple.com, run `make-key.ps1` again, replace the secret and start a new build. The installed app stops opening until the new one is on. If the API key leaks: revoke it in App Store Connect, make a new one and replace its secrets. Nothing on the iPhone changes.

### TestFlight

With a membership there is a shorter way that needs no profile and no certificate of your own: [`TESTFLIGHT.md`](TESTFLIGHT.md).

## The designs

[`design/`](design) holds every screen as a page of its own. Open any of them in a browser.
