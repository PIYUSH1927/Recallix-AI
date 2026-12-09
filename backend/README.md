# Recallix AWS backend

This SAM stack creates a Cognito user pool and public mobile client, an authenticated HTTP API, a Node.js Lambda, a per-account DynamoDB table, and a private S3 attachments bucket.

## Deploy

Install the AWS CLI and AWS SAM CLI and authenticate into the intended AWS account. Review the resources and expected AWS charges before deploying. From `backend/` run:

```sh
npm ci
sam validate
sam build
sam deploy --guided
```

Copy the stack outputs `Region`, `UserPoolClientId`, and `ApiBaseUrl` into `../aws-config.json` under `region`, `userPoolClientId`, and `apiBaseUrl`. Rebuild or reload the app with this configuration. The app client uses email as the username, enables self-registration, auto-verifies email, and uses verified email for password recovery. It has no client secret. If using an existing client, enable `ALLOW_USER_PASSWORD_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH` and match the template's settings. This client currently treats Cognito interactive challenges such as MFA as unsupported, so keep optional login challenges disabled until that UI is wired.

Run the local backend tests with `node --test handler.test.mjs`.

## Boundaries

The API authorizer checks the Cognito token, and the Lambda requires an access token. Only the verified `sub` claim determines the owner partition and S3 prefix. Requests cannot supply another owner's identity. Attachment download URLs are short-lived and are issued only after a lookup in that owner's partition. Keep the bucket private.

The previous offline library stays on each device and is not migrated. Before release, test two distinct accounts against the deployed stack and verify that neither can read, change, or download the other's data. Also verify verification email, reset email, file upload and preview, and token refresh on each platform with the deployed configuration. Uncommitted uploads can leave unreferenced S3 objects and require a cleanup policy before production. A confirmed account-deletion workflow is still separate.
