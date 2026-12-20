# Recallix AWS backend

The backend uses Node.js 22 on AWS Lambda. SAM creates the infrastructure defined in `template.yaml`.

| File | Purpose |
| --- | --- |
| `handler.mjs` | Authenticated memory API, attachment links and Ask |
| `ingestion.mjs` | DynamoDB stream dispatcher, queue worker, OCR and transcription |
| `rag.mjs` | Text chunking, Titan embeddings, S3 vector retrieval and Bedrock answers |
| `template.yaml` | Cognito, API Gateway, Lambda, DynamoDB, S3, SQS, vector storage and IAM |

## 1. Install and sign in

Create an [AWS account](https://aws.amazon.com/free/) or select an existing project in [AWS Settings](https://settings.aws.com/). Use the account's assigned region. This walkthrough uses Sydney (`ap-southeast-2`) and the `recallix-new` CLI profile.

Install [Node.js 22](https://nodejs.org/en/download), [AWS CLI v2 for Windows](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html). Reopen PowerShell after installing.

```
node --version
aws --version
sam --version
aws login --profile recallix-new --region ap-southeast-2
aws sts get-caller-identity --profile recallix-new --region ap-southeast-2
aws cloudformation list-stacks --profile recallix-new --region ap-southeast-2 --query 'length(StackSummaries)' --no-cli-pager
```

Select the correct AWS project in the browser. A number from CloudFormation, including 0, confirms access. Check the account ID before deploying. Run `aws login` again if the session expires.

## 2. Build and deploy

From the `backend/` directory:

```powershell
npm.cmd ci
node --test ai.test.mjs
sam validate --profile recallix-new --region ap-southeast-2
sam build
sam deploy --guided --profile recallix-new --region ap-southeast-2 --stack-name recallix-dev-v2
```

For a fresh environment choose a unique stack name. For updates keep the same stack name as the running environment.

Enter the following guided deployment values:

- Stack name: `recallix-dev-v2`.
- Region: `ap-southeast-2`.
- GenerationModelArn and GenerationFoundationModelArn: leave blank for the initial accounts and storage deployment.
- Confirm changes before deploy: `y`.
- Allow SAM CLI IAM role creation: `y`.
- Disable rollback: `n`.
- Save arguments to configuration file: `y`. Accept `samconfig.toml` and the default environment.

Approve the reviewed changeset and wait for `CREATE_COMPLETE` in [CloudFormation](https://ap-southeast-2.console.aws.amazon.com/cloudformation/home?region=ap-southeast-2#/stacks). SAM creates the Cognito user pool and public mobile client, authenticated API Gateway, memory table, private attachment bucket, S3 vector bucket and index, SQS queues, Lambda handlers and IAM roles.

## 3. Connect the mobile app

Open the stack's **Outputs** tab or run:

```powershell
aws cloudformation describe-stacks --stack-name recallix-dev-v2 --profile recallix-new --region ap-southeast-2 --query 'Stacks[0].Outputs' --no-cli-pager
```

Copy `Region`, `UserPoolClientId` and `ApiBaseUrl` into the root `aws-config.json` as `region`, `userPoolClientId` and `apiBaseUrl`.

```json
{
  "region": "ap-southeast-2",
  "userPoolClientId": "YOUR_USER_POOL_CLIENT_ID",
  "apiBaseUrl": "YOUR_API_BASE_URL"
}
```

These values are client configuration. AWS administrative credentials belong outside the mobile source. Reload the app with Metro. Register using an email, verify it, sign in, test forgot password and sign out. Save a note and attachment, then sign back in to check persistence. A second account must have a separate library.

The backend uses the verified Cognito subject as the owner key in DynamoDB and in S3 paths under `users/<owner>/memories/<id>/`. API Gateway validates the access token, then Lambda checks the owner before reading a memory or issuing a short-lived attachment URL.

## 4. Enable Bedrock and RAG

Open [Bedrock Sydney](https://ap-southeast-2.console.aws.amazon.com/bedrock/home?region=ap-southeast-2) > Model catalog > Nova Lite > Open in workbench. Verify the model replies to a simple prompt. Check Titan Text Embeddings V2 by running:

```powershell
'{"inputText":"Recallix test memory","dimensions":256,"normalize":true}' | Set-Content "$env:TEMP\recallix-test.json" -Encoding ascii
aws bedrock-runtime invoke-model --model-id amazon.titan-embed-text-v2:0 --body "fileb://$env:TEMP\recallix-test.json" --content-type application/json --profile recallix-new --region ap-southeast-2 "$env:TEMP\recallix-result.json"
(Get-Content -Raw "$env:TEMP\recallix-result.json" | ConvertFrom-Json).embedding.Count
```

Expected result: 256. Both models must be authorized for the deployment account. See [Bedrock model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html).

Update the existing stack from `backend/`:

```powershell
sam build
sam deploy --guided --profile recallix-new --region ap-southeast-2 --stack-name recallix-dev-v2
```

Set `GenerationModelArn` to `arn:aws:bedrock:ap-southeast-2::foundation-model/amazon.nova-lite-v1:0`. Leave `GenerationFoundationModelArn` blank for in-region Nova Lite. Accept the remaining settings from the initial deployment and approve the reviewed changeset. Wait for `UPDATE_COMPLETE`. This sets the API Lambda's generation model and corresponding IAM permissions. Keep the generation ARN configured in later deployments.

For an approved cross-region inference profile, use that profile ARN and grant the required destination foundation model ARN or narrow ARN pattern through `GenerationFoundationModelArn`. Choose a model and region supported by your account.

## 5. AI processing flow

1. Saving or editing a memory writes a revision to DynamoDB. DynamoDB Streams invokes IndexDispatch, which queues a job in SQS.
2. IndexWorker reads notes and supported text attachments directly. Textract extracts visible text from JPEG, PNG, TIFF and PDF. Transcribe converts supported audio to text. Long-running extraction jobs are polled through delayed queue messages. Saved URLs contribute the URL, title and notes.
3. Titan Embeddings V2 converts up to 24 overlapping passages per memory into 256-dimensional vectors. S3 Vectors stores the passages with the owner, memory ID and revision.
4. Ask embeds the current question and recent user questions. S3 Vectors retrieves matching passages filtered by the caller's owner ID. The API checks current memory revisions before sending evidence to Nova Lite through Bedrock Converse.
5. The model generates a grounded response with citations. Recallix validates the returned citations and displays the referenced memories. The Ask conversation is held in the app session. Previous user questions provide follow-up context.

Unsupported attachments are indexed from their saved title and notes. Partial extraction can show a limited indexing status. The current link pipeline indexes saved text and URL; it does not download the linked webpage.

## 6. Verify and update

- Save a note, screenshot, PDF and voice recording. Wait for each indexing status to become ready. Use **Index this memory** on failed or older memories when available.
- Ask questions about the saved text and speech, open cited memories and test follow-ups. Test a question without matching evidence.
- Edit or delete a cited memory and verify the old revision stops appearing. Repeat the query in a separate account to test isolation.
- Test Cognito login, reset and logout, file uploads and downloads, and reminder notifications in the app.

After backend code changes, rerun `sam build` and the same guided deploy command with the model ARN and correct stack/profile/region. Review the change set. Refresh `aws-config.json` if stack outputs change.

For debugging check CloudFormation Events, then the MemoryApi, IndexDispatch and IndexWorker Lambda logs in CloudWatch. Check the SQS failed-job queue for exhausted indexing jobs. Monitor AWS billing and stored data. The template retains the attachment bucket, DynamoDB table and vector bucket/index on stack deletion, so inspect these separately before removing resources.
