# Recallix

Recallix is a bare React Native app for Android and iOS. Sign in to open the memory library. Amazon Cognito handles email accounts and API Gateway, Lambda, DynamoDB, and private S3 handle each account's library and attachments.

## Connect AWS

See [AWS setup](backend/README.md). After deployment, copy the region, user pool client ID, and API URL into `aws-config.json`. These are public configuration values. Keep AWS credentials out of the app. The checked-in config is blank so it does not accidentally connect to a different account. With all three values blank, debug builds accept any valid email address and nonempty password for a temporary test session. Test memories are discarded on sign-out or app restart. Production builds and builds with AWS configuration use Cognito.

## Run on Windows

Install Node.js 22.11 or newer, JDK 17, and the Android SDK required by `android/build.gradle`. Start the Android emulator, then use two terminals from the project folder.

```powershell
npm.cmd ci
npm.cmd start -- --port 8082
```

```powershell
npm.cmd run android -- --port 8082
```

On macOS, install pods after installing dependencies and build with Xcode or the React Native CLI.

```sh
bundle install
cd ios
bundle exec pod install
cd ..
npm run ios
```

## Use the app

- Sign in with email, create an account, verify your email, or reset a password through **Forgot password?** on the Sign in screen.
- Home, Memories, Ask, and Timeline use the signed-in account's cloud library. The previous offline library is not read or uploaded automatically.
- Save a note, URL, receipt, photo, document, or voice recording. Files go to private S3. Small text, Markdown, CSV, and JSON documents get searchable text when imported. Add context manually to media.
- On Android, share text, images, PDF documents, or audio to Recallix and review the draft before saving.
- Ask retrieves matching excerpts and related sources from the signed-in library. The conversation stays in memory while the app runs.
- Pick a reminder date and time. Time defaults to 00:00. The bell counts unread due reminders even when phone notifications are disabled. Phone alerts are scheduled locally when permitted.
- Profile shows the signed-in identity. Settings shows reminder permissions and the cloud memory count. Sign out removes the saved session and clears the account's view from the app.

Ask uses text retrieval on the library loaded from AWS. Bedrock, semantic embeddings, OCR, transcription, and cloud account deletion are separate integrations.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm test -- --runInBand
```
