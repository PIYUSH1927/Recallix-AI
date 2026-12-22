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

The Android release enables R8 code optimization and resource shrinking. All four configured CPU architectures remain in the universal APK. Hermes is enabled on Android and is the default engine for the iOS React Native target. Gradle automatically bundles JavaScript for release. No manual index.android.bundle is needed.

Before generating a signed Android release, create a release keystore and supply the following properties in your local user Gradle properties file (or environment variables):

- `RECALLIX_RELEASE_STORE_FILE` (absolute keystore path)
- `RECALLIX_RELEASE_STORE_PASSWORD`
- `RECALLIX_RELEASE_KEY_ALIAS`
- `RECALLIX_RELEASE_KEY_PASSWORD`

Keep the keystore and passwords out of source control. Without these values, the release APK is unsigned. On macOS, select your Apple development team in Xcode for the `com.recallix` target and register that bundle identifier with Apple. The archive uses release size optimization and dead-code stripping. App Store distribution applies device-specific app thinning. Increment Android versionCode and iOS CURRENT_PROJECT_VERSION for each subsequent store release. Test the optimized signed builds before distribution.

## Use the app

- Sign in with email, create an account, verify your email, or reset a password through **Forgot password?** on the Sign in screen.
- Home, Memories, Ask, and Timeline use the signed-in account's cloud library. The previous offline library is not read or uploaded automatically.
- Save a note, URL, receipt, photo, document, or voice recording. Files go to private S3 and memory details go to DynamoDB. Saving a new memory returns to Home and shows a brief confirmation.
- On Android, share text, images, PDF documents, or audio to Recallix and review the draft before saving.
- Ask displays questions immediately, clears the input on send and shows a loading message while retrieving evidence. Bedrock generates concise answers grounded in saved memories, with source titles, excerpts and citations. Follow-ups use recent user questions. Chat stays in memory while the app runs.
- Ask “Show me the image I uploaded” to retrieve the most recent saved image directly from the account library, even before OCR or vector indexing finishes. Image sources display previews using authenticated, temporary attachment URLs.
- Pick a reminder date and time. Time defaults to 00:00. The bell counts unread due reminders even when phone notifications are disabled. Phone alerts are scheduled locally when permitted.
- Profile shows the signed-in identity, memory and reminder counts, and Settings. Settings manages notification permissions. Sign out removes the saved session and clears the account's view from the app.

### Searchable content

| Content | Search and retrieval |
| --- | --- |
| Notes, TXT, CSV, JSON, Markdown | Saved and extracted text are indexed by Titan Embeddings. |
| Images and screenshots | Retrieve the original image directly. Textract OCR indexes visible words when authorized. |
| PDFs and scanned receipts | Textract extracts visible text when authorized. |
| Voice recordings | Transcribe converts speech into searchable text when authorized. |
| Word files and other unsupported formats | The original attachment, title, filename and saved notes are available. File content extraction is not implemented. |
| Links | Saved URL, title and notes are indexed. External webpages are not fetched. |

If extraction is unavailable, the worker indexes the saved metadata and reports limited indexing. Open the memory to view its status or retry indexing when access is restored. In the current AWS project-based account, Bedrock is available on the Free plan with account authorization. Textract and Transcribe require the Paid plan. [AWS supported services](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html)

Recallix uses account-filtered DynamoDB and S3 Vectors queries and verifies ownership before issuing temporary attachment URLs. Cloud account deletion is a separate integration.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm test -- --runInBand
```
