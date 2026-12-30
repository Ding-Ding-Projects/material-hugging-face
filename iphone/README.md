# iPhone app

An iPhone app for the web control of Material Hugging Face. It is being built. What exists today is a very small test app, to find out for free whether an app from here gets onto your own iPhone.

## Put the test app on your iPhone from Windows, for free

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
8. On the iPhone, open the [releases page](https://github.com/Ding-Ding-Projects/material-hugging-face/releases) in Safari and download **iPhone-trial.ipa** from the newest "iPhone trial".
9. Open the **Files** app, tap the file, tap **Share** and choose **AltStore**. AltServer has to be running on the computer.
10. Open **Web Control** on your Home Screen. It says "It works".

### What a free Apple Account allows

These are [Apple's own limits](https://developer.apple.com/support/compare-memberships/):

- An app stops opening after 7 days until it is signed again. AltStore does that by itself while AltServer runs on a computer in the same Wi-Fi.
- Up to 3 such apps on an iPhone at once. AltStore is one of them.
- No alerts through Apple's push service.

## Signing with a paid membership, without a Mac

A membership costs 99 USD a year, or the price Apple shows for your country. Then GitHub's Mac signs the app, and it stays valid for much longer than 7 days. These steps have been tried with a certificate made for the test, because a real one needs the membership:

- making the private key and the request for Apple on Windows, with nothing to install: [`signing/make-key.ps1`](signing/make-key.ps1)
- signing and checking the app on GitHub's Mac: [`signing/sign.sh`](signing/sign.sh)
- replacing a certificate, noticing one that ends soon, and refusing one that has ended: [`signing/trial.sh`](signing/trial.sh)
