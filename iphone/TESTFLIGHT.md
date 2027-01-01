# TestFlight instead of AltStore

TestFlight is Apple's own app for trying out apps. It needs a paid membership in the Apple Developer Program. Nothing of Apple's is in this repository: the owner puts four values into GitHub, once. Without them everything else here keeps working.

| | AltStore | TestFlight |
| --- | --- | --- |
| Costs | nothing | Apple's membership, 99 USD a year |
| Opens for | 7 days, then AltStore signs it again while AltServer runs on a computer in the same Wi-Fi | 90 days for each build, then a newer build is needed |
| Needs a Windows computer | yes, with iTunes and AltServer | no |
| Needs Developer Mode on the iPhone | yes | no |
| Who sees the Apple Account | AltStore asks for it. Its maker says it goes only to Apple | only Apple |
| New versions | tap Update in AltStore | TestFlight, by itself if you let it |
| Alerts with the app closed | now and then | the same. A membership would allow Apple's push service, but that is not built |

Both can be on one iPhone at the same time, because AltStore gives the app an ID of its own. They do not share anything, so the link, the code and the sign-in are done once more in the second one.

## 1. Register the app at Apple

1. Open [Identifiers](https://developer.apple.com/account/resources/identifiers/list), press **+**, choose **App IDs**, then **App**.
2. Description: `HF Control`. Bundle ID: **Explicit**, `io.github.ding-ding-projects.webcontrol`. Leave the capabilities as they are. **Continue**, **Register**.
3. Open [Apps](https://appstoreconnect.apple.com/apps), press **+**, **New App**. Platform **iOS**, a name that nobody else has in the App Store, the main language, the bundle ID from step 2, and the SKU `hf-control`. **Create**. The name under the icon stays HF Control, whatever you choose here.

## 2. Give GitHub the key

A team key from App Store Connect works for every app of the team. If you already made one with the role **Admin** for another repository, use the same four values. Otherwise make one under [Users and Access, Integrations](https://appstoreconnect.apple.com/access/integrations/api), **Team Keys**. Apple gives out the `.p8` file once.

In this repository open **Settings**, **Environments**, **New environment**, and name it `app-store`. Under **Deployment branches and tags** allow only `main`. Then **Add environment secret**, four times:

| Name | What goes in |
| --- | --- |
| `APPLE_KEY_P8` | The whole text of the `.p8` file, with its first and last line |
| `APPLE_KEY_ID` | The key ID, next to the key in the list |
| `APPLE_ISSUER_ID` | The issuer ID, above the list |
| `APPLE_TEAM_ID` | The team ID, under **Membership details** in the [developer account](https://developer.apple.com/account) |

## 3. Send it

**Actions**, **iPhone app**, **Run workflow**, tick **Send this build to TestFlight**. It goes out only after all tests have passed. Apple then works on it for some minutes.

## 4. Put it on the iPhone

1. In App Store Connect open the app, then **TestFlight**. Apple asks about encryption. Only the owner can answer that. What the app does: it talks over https, and it seals one file with AES. Both use the encryption that is part of iOS, and it brings none of its own.
2. Make a group under **Internal Testing** and add yourself. Switch on automatic distribution, so later builds arrive without another press.
3. Install **TestFlight** from the App Store on the iPhone, sign in with the same Apple Account and install the app.

## What is known and what is not

**Tried:** GitHub puts the app together for Apple, unsigned. Another app of the same owner went to TestFlight the same way on December 31, 2026, and Apple took it.

**Not tried:** signing and sending this app, and Apple's answer to it.

From April 2027 Apple wants apps built with the iOS 27 SDK, going by what it told that other app. The workflow then has to choose Xcode 27.
