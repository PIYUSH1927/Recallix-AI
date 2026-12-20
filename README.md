# Recallix

Recallix is a bare React Native app for Android and iOS. Sign in to open the memory library. Amazon Cognito handles email accounts and API Gateway, Lambda, DynamoDB, and private S3 handle each account's library and attachments.

## Connect AWS

Follow the [complete AWS setup](backend/README.md) for account creation, AWS CLI and SAM installation, Cognito registration/login, backend deployment, storage, and Bedrock RAG configuration.

1. Sign in to the intended AWS account using an AWS CLI profile and verify CloudFormation access.
2. Build and deploy the Node.js backend from `backend/` using SAM. The AWS template creates the authentication service, API, memory storage, indexing queue, vector index and Lambda functions.
3. Copy the stack outputs `Region`, `UserPoolClientId` and `ApiBaseUrl` into `aws-config.json` and reload Recallix. Verify registration, email verification, login, password reset and account isolation.
4. Verify Titan embeddings and Nova Lite in Bedrock, then configure `GenerationModelArn` on the existing stack as described in the backend guide. Test indexing with notes, images/PDFs and voice recordings, then ask a question and open its citations.

Use the public AWS region, Cognito client ID and API URL for the intended environment. Keep AWS administrative credentials out of the app.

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

## Release configuration

The Android release enables R8 code optimization and resource shrinking. All four configured CPU architectures remain in the universal APK. Hermes is enabled on Android and is the default engine for the iOS React Native target.

Before generating a signed Android release, create a release keystore and supply the following properties in your local user Gradle properties file (or environment variables):

- `RECALLIX_RELEASE_STORE_FILE` (absolute keystore path)
- `RECALLIX_RELEASE_STORE_PASSWORD`
- `RECALLIX_RELEASE_KEY_ALIAS`
- `RECALLIX_RELEASE_KEY_PASSWORD`

Keep the keystore and passwords out of source control. Without these values, the release APK is unsigned. On macOS, select your Apple development team in Xcode for the `com.recallix` target and register that bundle identifier with Apple. The archive uses release size optimization and dead-code stripping. App Store distribution applies device-specific app thinning. Increment Android versionCode and iOS CURRENT_PROJECT_VERSION for each subsequent store release. Test the optimized signed builds before distribution.

## Use the app

- Sign in with email, create an account, verify your email, or reset a password through **Forgot password?** on the Sign in screen.
- Home, Memories, Ask, and Timeline use the signed-in account's cloud library. The previous offline library is not read or uploaded automatically.
- Save a note, URL, receipt, photo, document, or voice recording. Files go to private S3. Small text, Markdown, CSV, and JSON documents get searchable text when imported. Add context manually to media.
- On Android, share text, images, PDF documents, or audio to Recallix and review the draft before saving.
- Ask uses the authenticated backend to retrieve indexed memory passages and generate cited answers with Bedrock. Follow-up questions use recent user questions as context. The conversation stays in memory while the app runs.
- Pick a reminder date and time. Time defaults to 00:00. The bell counts unread due reminders even when phone notifications are disabled. Phone alerts are scheduled locally when permitted.
- Profile shows the signed-in identity. Settings shows reminder permissions and the cloud memory count. Sign out removes the saved session and clears the account's view from the app.

Saved memories trigger background indexing. Supported images and PDFs are processed by Textract, audio by Transcribe, and text passages by Titan embeddings and S3 Vectors. Open a memory to check its indexing status or index an older memory. Cloud account deletion is a separate integration.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm test -- --runInBand
```
